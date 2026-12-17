// Proves that gated lessons (every level except A1 and A2) don't reach a visitor without a session.
// Run after npm run build: it starts its own fresh `next start` on a free port (stopping the one a
// previous run left, if any) and stops it at the end. Set BASE_URL to test a running site instead
// (the production URL after a deploy); then no server is started.
//
// Diagnosable (Prompt 100): each run writes test-output/gating/<time>/ (git-ignored): server.log (its
// own server's output) and, on failure, failures.md with each failing check's request, status, time
// and a response excerpt. The path is printed at the end.
//
// For each gated lesson it takes a marker sentence (from the En résumé, else the first teaching
// paragraph) and one accepted answer, then fetches the page with no cookie as HTML, as an RSC
// payload and as each prefetch variant, and fails if either appears. It also scans .next/static
// and the prerendered files under .next/server/app/lessons/ for the markers, checks that a sample
// of A1 and A2 lessons still return their full content, and checks the auth callback's redirects.
import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import {
  callProgressAction,
  callReviewAction,
  cardTextActionId,
  PROGRESS_CALLS,
  refusedSignedOut,
  REVIEW_CALLS,
  reviewActionId,
  reviewRefusedSignedOut,
  SAMPLE_FREE_CARD,
  SAMPLE_PAID_CARD,
} from "./progress-action-http.mjs";
import { isSampleLesson } from "../lib/free-levels.ts";
import { parseTcf, TCF_HUB, TCF_LAUNCHED, tcfPaths } from "../lib/tcf.ts";
import { LOCKED_CLASS, previewSource, splitLessonBody, upcomingSectionHeadings } from "../lib/lesson-preview.ts";
import { freePort, killTree, OUTPUT_DIR, pidsOnPort, runDir, startNext } from "./server-control.mjs";

const RUN_DIR = runDir("gating");
// A server a previous run couldn't stop (the run was killed) is stopped before this one starts.
const PID_FILE = path.join(OUTPUT_DIR, "gating", "server.pid");
let ownServer = null;
if (!process.env.BASE_URL) {
  if (fs.existsSync(PID_FILE)) {
    // Only if that process still listens on its port: a PID can be reused by another program.
    const left = JSON.parse(fs.readFileSync(PID_FILE, "utf8"));
    if (pidsOnPort(left.port).includes(left.pid)) {
      killTree(left.pid);
      console.log(`Stopped the server a previous run left (pid ${left.pid}, port ${left.port}).`);
    }
    fs.rmSync(PID_FILE, { force: true });
  }
  const port = await freePort();
  ownServer = await startNext({ port, logFile: path.join(RUN_DIR, "server.log") });
  fs.writeFileSync(PID_FILE, JSON.stringify({ pid: ownServer.pid, port }));
  process.on("exit", () => {
    killTree(ownServer.pid);
    fs.rmSync(PID_FILE, { force: true });
  });
  console.log(`Started next start on port ${port} (ready in ${ownServer.readyMs} ms).`);
}
const BASE_URL = (process.env.BASE_URL || ownServer.url).replace(/\/$/, "");
const ROOT = process.cwd();
const CONTENT = path.join(ROOT, "content", "lessons");
const NEXT_DIR = path.join(ROOT, ".next");
const FREE = new Set(["a1", "a2"]);
const PANEL_TEXT = "Sign in with Google to read this lesson";
const SAFE = /^[^'"&<>*_`[\]{}|\\]+$/;

// ---------- Markers from the MDX source ----------

/** Plain-text runs of a paragraph that render contiguously (no markup inside). */
function plainRuns(line) {
  return line
    .replace(/<[^>]+>/g, "\u0000")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "\u0000")
    .split(/\u0000|\*+|`|_{2,}/)
    .map((s) => s.trim());
}

/** A window of at least 50 characters with no character that HTML or JSON would escape. */
function safeWindow(text) {
  const m = text.match(/[^'"&<>*_`[\]{}|\\]{50,}/);
  return m ? m[0].trim().slice(0, 70).trim() : null;
}

function markerFrom(body) {
  const lines = body.split(/\r?\n/);
  const resume = lines.findIndex((l) => /^## En résumé/.test(l));
  const candidates = [];
  if (resume >= 0) {
    for (let i = resume + 1; i < lines.length && !/^## /.test(lines[i]); i++) candidates.push(lines[i]);
  }
  for (const l of lines) {
    if (!l.trim() || /^\s*([#<|>-]|\d+\.)/.test(l)) continue; // headings, components, tables, lists
    candidates.push(l);
  }
  for (const line of candidates) {
    for (const run of plainRuns(line)) {
      const w = safeWindow(run);
      if (w && w.length >= 50 && !PUBLIC_TEXT.includes(w) && !PREVIEW_TEXT.includes(w)) return w;
    }
  }
  return null;
}

// Titles, descriptions and unit names are public on purpose (page shell, metadata, level pages),
// so a marker or answer that also appears there would prove nothing. Skip those.
let PUBLIC_TEXT = "";
// Every paid lesson's preview is public too (Prompt 132): a locked marker or answer that also appears in
// any preview (an answer such as "voudrais" often does) would prove nothing, so those are skipped.
let PREVIEW_TEXT = "";

function answerFrom(exercises = []) {
  // 12+ characters where the lesson has one: shorter answers ("Quel que") can also occur in public client data.
  for (const min of [12, 8]) {
    for (const e of exercises) {
      const a = (e.answers || []).find((x) => x.length >= min && SAFE.test(x) && !PUBLIC_TEXT.includes(x) && !PREVIEW_TEXT.includes(x));
      if (a) return a;
    }
  }
  return null;
}

/**
 * The first safe window of at least `min` characters in a run of MDX lines (paragraphs, list items,
 * table cells and <Example> sentences), not in `exclude`, or null. Tries 50 characters, then 35 (or custom `mins`).
 */
function firstWindow(lines, exclude = "", mins = [50, 35]) {
  for (const min of mins) {
    for (const l of lines) {
      const runs = /^\s*<Example\b/.test(l)
        ? [...l.matchAll(/(?:fr|en)="([^"]*)"/g)].map((m) => m[1])
        : /^\s*(#|<)/.test(l)
          ? []
          : plainRuns(l.replace(/^\s*(-|\d+\.)\s+/, "")).flatMap((r) => r.split("|"));
      for (const run of runs) {
        const m = run.match(new RegExp(`[^'"&<>*_\`[\\]{}|\\\\]{${min},}`));
        const w = m ? m[0].trim().slice(0, 70).trim() : null;
        if (w && w.length >= min && !PUBLIC_TEXT.includes(w) && !exclude.includes(w)) return w;
      }
    }
  }
  return null;
}

/** The last section of a piece of MDX (the preview's first teaching section). */
function lastSection(text) {
  const lines = text.split(/\r?\n/);
  const start = lines.findLastIndex((l) => /^## /.test(l));
  return lines.slice(start + 1);
}

/** A vocab respelling (`pron`): only vocab tables render it, so it proves a table is on the page. */
function vocabFrom(vocab = []) {
  const v = vocab.find((x) => typeof x.pron === "string" && x.pron.length >= 8 && x.pron.includes("-") && SAFE.test(x.pron) && !PUBLIC_TEXT.includes(x.pron));
  return v ? v.pron : null;
}

function readLessons() {
  const sources = [];
  const previews = [];
  for (const folder of fs.readdirSync(CONTENT)) {
    const dir = path.join(CONTENT, folder);
    if (!fs.statSync(dir).isDirectory()) continue;
    for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".mdx"))) {
      const { data, content } = matter(fs.readFileSync(path.join(dir, file), "utf8"));
      sources.push([data.title, data.description, data.unit].join(" | "));
      if (!FREE.has(folder)) previews.push(previewSource(content));
    }
  }
  PUBLIC_TEXT = sources.join(" | ");
  const readingRoot = path.join(ROOT, "content", "reading");
  if (fs.existsSync(readingRoot)) {
    for (const folder of fs.readdirSync(readingRoot)) {
      const dir = path.join(readingRoot, folder);
      if (!fs.statSync(dir).isDirectory()) continue;
      for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".mdx"))) {
        const { data, content } = matter(fs.readFileSync(path.join(dir, file), "utf8"));
        const paras = content.replace(/\r\n/g, "\n").split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
        previews.push(paras.slice(0, 2).join(" "), ...(data.glossary || []).map((g) => `${g.fr} ${g.en}`));
      }
    }
  }
  PREVIEW_TEXT = previews.join(" | ");
  const out = [];
  for (const folder of fs.readdirSync(CONTENT)) {
    const dir = path.join(CONTENT, folder);
    if (!fs.statSync(dir).isDirectory()) continue;
    for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".mdx"))) {
      const { data, content } = matter(fs.readFileSync(path.join(dir, file), "utf8"));
      const slug = file.replace(/\.mdx$/, "");
      // Paid lessons (Prompt 132): the preview (intro and first teaching section) is public, so the
      // locked markers come from what follows it: the En résumé or the first paragraph after the
      // preview (marker), and the first text after the preview, from the second section on (section).
      const { rest } = splitLessonBody(content);
      const preview = previewSource(content);
      const restLines = rest.split("\n").map((l) => l.replace(/\r$/, ""));
      out.push({
        id: data.id,
        title: data.title,
        folder,
        slug,
        type: data.type,
        path: `/lessons/${folder}/${slug}`,
        marker: markerFrom(FREE.has(folder) ? content : rest),
        section: firstWindow(restLines, PREVIEW_TEXT),
        preview: firstWindow(lastSection(preview), "", [50, 35, 20]),
        covers: upcomingSectionHeadings(content).join("; "),
        vocab: vocabFrom(data.vocab),
        answer: answerFrom(data.exercises),
      });
    }
  }
  return out;
}

/** A paid lesson's JSON-LD marks it not free, with hasPart naming the locked part, and that part is in the page. */
function paywallMarkup(text) {
  return (
    /"isAccessibleForFree":false,"hasPart":\{"@type":"WebPageElement","isAccessibleForFree":false,"cssSelector":"\.([a-z-]+)"\}/.exec(text)?.[1] === LOCKED_CLASS &&
    text.includes(`class="${LOCKED_CLASS}"`)
  );
}

// ---------- Fetching ----------

/** Undo the escaping that HTML and RSC payloads may apply, so plain markers match either way. */
function normalize(text) {
  return text
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\"/g, '"');
}

/** The last response fetched: a failing check with no response of its own reports this one. */
let lastResponse = null;
const networkErrors = [];

/**
 * One GET. A network error isn't a pass and isn't retried (a retry hid the ECONNRESET of Prompt 100):
 * it's reported as status 0 with no body, so the check judging it fails, and failures.md lists it.
 */
async function get(url, headers = {}) {
  const started = Date.now();
  try {
    let res = await fetch(url, { headers, redirect: "manual" });
    // RSC requests need a matching _rsc cache-busting query; Next answers 307 with the right one.
    // Follow it (same origin only) with the same headers, so the real payload is checked.
    for (let hop = 0; hop < 3 && res.status >= 300 && res.status < 400; hop++) {
      const loc = res.headers.get("location") || "";
      const target = new URL(loc, url);
      if (target.origin !== new URL(url).origin || !target.searchParams.has("_rsc")) break;
      res = await fetch(target, { headers, redirect: "manual" });
    }
    return (lastResponse = { url, headers, status: res.status, location: res.headers.get("location"), text: normalize(await res.text()), ms: Date.now() - started });
  } catch (err) {
    const code = String(err?.cause?.code ?? err);
    networkErrors.push(`${url} ${JSON.stringify(headers)}: ${code}`);
    return (lastResponse = { url, headers, status: 0, location: null, text: "", error: code, ms: Date.now() - started });
  }
}

function segmentKeys(lesson) {
  const dir = path.join(NEXT_DIR, "server", "app", "lessons", lesson.folder, `${lesson.slug}.segments`);
  const keys = new Set(["/_tree", "/_full", "/_index"]);
  if (fs.existsSync(dir)) {
    const walk = (d) => {
      for (const f of fs.readdirSync(d)) {
        const p = path.join(d, f);
        if (fs.statSync(p).isDirectory()) walk(p);
        else if (f.endsWith(".segment.rsc")) keys.add("/" + path.relative(dir, p).split(path.sep).join("/").replace(/\.segment\.rsc$/, ""));
      }
    };
    walk(dir);
  }
  return [...keys];
}

function variants(lesson) {
  const v = [
    { name: "html", headers: {} },
    { name: "rsc", headers: { RSC: "1" } },
    { name: "prefetch", headers: { RSC: "1", "Next-Router-Prefetch": "1" } },
  ];
  for (const key of segmentKeys(lesson)) {
    v.push({ name: `segment ${key}`, headers: { RSC: "1", "Next-Router-Prefetch": "1", "Next-Router-Segment-Prefetch": key } });
  }
  return v;
}

// ---------- File scans ----------

function filesUnder(dir) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  const walk = (d) => {
    for (const f of fs.readdirSync(d)) {
      const p = path.join(d, f);
      if (fs.statSync(p).isDirectory()) walk(p);
      else out.push(p);
    }
  };
  walk(dir);
  return out;
}

// ---------- Run ----------

const rows = [];
const failures = [];
const evidence = [];
/** `res`: the response the check judged (by default the last one fetched), kept for failures.md. */
const record = (check, ok, detail = "", res = lastResponse) => {
  let row = rows.find((r) => r.check === check);
  if (!row) rows.push((row = { check, pass: 0, fail: 0 }));
  if (ok) row.pass++;
  else {
    row.fail++;
    failures.push(`${check}: ${detail}`);
    evidence.push({ check, detail, res, at: new Date().toISOString() });
  }
};

/** failures.md: every failing check with the request it judged, the status, the time and an excerpt. */
function writeFailures() {
  const NL = "\n";
  const excerpt = (text) => (text.length > 4000 ? `${text.slice(0, 2000)}${NL}…${NL}${text.slice(-2000)}` : text);
  const parts = evidence.map(({ check, detail, res, at }, i) =>
    [
      `## ${i + 1}. ${check}`,
      `- Detail: ${detail}`,
      `- At: ${at}`,
      res
        ? [
            `- Request: GET ${res.url}`,
            `- Headers: ${JSON.stringify(res.headers ?? {})}`,
            `- Status: ${res.status}${res.error ? ` (${res.error})` : ""}${res.location ? `, location ${res.location}` : ""}`,
            `- Time: ${res.ms ?? "?"} ms`,
            "",
            "```",
            excerpt(res.text ?? ""),
            "```",
          ].join(NL)
        : "- No response recorded (a file or manifest check).",
    ].join(NL),
  );
  if (networkErrors.length) parts.push(`## Network errors${NL}${networkErrors.map((r) => `- ${r}`).join(NL)}`);
  fs.writeFileSync(path.join(RUN_DIR, "failures.md"), `# test:gating failures against ${BASE_URL}${NL}${NL}${parts.join(NL + NL)}${NL}`);
}

const lessons = readLessons();
// Paid lessons, locked apart from their preview; the sample lessons (one each at B1 to C2) are free in full.
const gated = lessons.filter((l) => !FREE.has(l.folder) && !isSampleLesson(l.id));
const free = lessons.filter((l) => FREE.has(l.folder));
const samples = lessons.filter((l) => isSampleLesson(l.id));
/** What a visitor without access must never get: the locked part's markers, an exercise answer, a vocab respelling. */
const lockedNeedles = (l) => [l.marker, l.section, l.answer, l.vocab].filter(Boolean);

// Build output: client chunks and prerendered lesson files. Scanned before the first request (Prompt
// 100): these seconds of disk work, in the middle of the requests, left the test's keep-alive connection
// idle past the server's 5-second keep-alive, so the next request met a closed socket (ECONNRESET).
const staticFiles = filesUnder(path.join(NEXT_DIR, "static")).filter((f) => /\.(js|css|json|html|rsc|txt)$/.test(f));
const staticText = staticFiles.map((f) => fs.readFileSync(f, "utf8")).join("\n");
const prerenderedByLevel = new Map();
for (const l of gated) {
  if (!prerenderedByLevel.has(l.folder)) prerenderedByLevel.set(l.folder, filesUnder(path.join(NEXT_DIR, "server", "app", "lessons", l.folder)));
  for (const m of lockedNeedles(l)) record("no marker in .next/static", !staticText.includes(m), `${l.path}: ${m}`, null);
  const prerendered = prerenderedByLevel.get(l.folder).filter((f) => {
    const base = path.basename(f);
    return base.startsWith(l.slug + ".") || f.includes(`${path.sep}${l.slug}.segments${path.sep}`);
  });
  const leaked = prerendered.filter((f) => {
    const t = normalize(fs.readFileSync(f, "utf8"));
    return lockedNeedles(l).some((m) => t.includes(m));
  });
  record("no content in prerendered files", leaked.length === 0, `${l.path}: ${leaked.map((f) => path.relative(ROOT, f)).join(", ")}`, null);
}

// The hidden TCF section's half of the build scan (its requests are checked further down). Here with
// the other disk work, before the first request.
if (!TCF_LAUNCHED) {
  // Every longer French or English string of the content (a short one can be ordinary French).
  const strings = [];
  const collect = (v) => {
    if (typeof v === "string") strings.push(v.replace(/\*\*/g, ""));
    else if (v && typeof v === "object") Object.values(v).forEach(collect);
  };
  collect(parseTcf(path.join(ROOT, "content", "tcf")).content);
  const needles = [...new Set(strings.filter((t) => t.split(/\s+/).length >= 6))];
  const output = [
    ...staticFiles,
    ...filesUnder(path.join(ROOT, "public")).filter((f) => /\.(js|css|json|html|txt|xml)$/.test(f)),
    ...filesUnder(path.join(NEXT_DIR, "server", "app")).filter((f) => /\.(html|rsc|body|meta)$/.test(f)),
  ];
  const hits = output.filter((f) => {
    const t = normalize(fs.readFileSync(f, "utf8"));
    return /\bTCF\b/.test(t) || needles.some((n) => t.includes(n));
  });
  record("TCF hidden: no TCF text in the build output", needles.length > 40 && hits.length === 0, `${needles.length} strings; found in: ${hits.slice(0, 5).map((f) => path.relative(ROOT, f)).join(", ")}`, null);
}

try {
  await fetch(BASE_URL, { redirect: "manual" });
} catch {
  console.error(`No server at ${BASE_URL}.`);
  process.exit(1);
}

for (const l of gated) {
  record("gated lesson has a marker and an answer", !!l.marker && !!l.answer, `${l.path} (marker ${!!l.marker}, answer ${!!l.answer})`, null);
  record("gated lesson has second-section, vocab and preview markers", !!l.section && !!l.vocab && !!l.preview, `${l.path} (section ${!!l.section}, vocab ${!!l.vocab}, preview ${!!l.preview})`, null);
  for (const v of variants(l)) {
    const r = await get(BASE_URL + l.path, v.headers);
    const leaked = lockedNeedles(l).filter((m) => r.text.includes(m));
    record(`no content in ${v.name.startsWith("segment") ? "segment prefetch" : v.name}`, r.status !== 0 && leaked.length === 0, `${l.path} [${v.name}] leaks: ${leaked.join(" | ")}`);
    if (v.name === "html") {
      const htmlText = r.text.replace(/<!-- -->/g, "");
      record("sign-in panel in html", r.status === 200 && htmlText.includes(PANEL_TEXT) && htmlText.includes(`The rest of this lesson covers: ${l.covers}`), `${l.path} status ${r.status}`);
      // The preview is in the server HTML, before the panel.
      // React may stream part of the article after the panel and swap it in place, so only presence is checked.
      record("preview in html", r.status === 200 && !!l.preview && r.text.includes(l.preview) && r.text.includes('data-testid="lesson-preview"') && !r.text.includes("You've finished the free levels. Bravo!"), `${l.path} status ${r.status}`);
      record("no exercises section in html", !r.text.includes('id="practice-heading"'), `${l.path}`);
      record("paywall markup: not free, locked part named and present", paywallMarkup(r.text), `${l.path}`);
    }
  }
}

// Sample lessons: the whole lesson with no session, exercises and vocab included, marked free.
for (const l of samples) {
  const r = await get(BASE_URL + l.path);
  const missing = [l.marker, l.section, l.answer, l.vocab].filter((m) => !m || !r.text.includes(m));
  record("sample lesson returns full content", r.status === 200 && missing.length === 0 && !r.text.includes(PANEL_TEXT), `${l.path} status ${r.status}, missing: ${missing.join(" | ")}`);
  record("sample lesson is marked free", /"isAccessibleForFree":true/.test(r.text) && !r.text.includes('"cssSelector"'), l.path);
}
record("four sample lessons, one each at B1, B2, C1 and C2", samples.map((l) => l.folder).sort().join(",") === "b1,b2,c1,c2", samples.map((l) => l.path).join(", "), null);

// Level pages: the sample's badge in the list and the link at the top.
for (const l of samples) {
  const r = await get(`${BASE_URL}/lessons/${l.folder}`);
  const text = r.text.replace(/<!-- -->/g, "");
  record("level page links its free sample lesson", r.status === 200 && text.includes(`Try a free sample lesson: ${l.title} →`) && text.includes(`href="${l.path}"`), `/lessons/${l.folder}`);
  record("level page shows one Free sample badge", (text.match(/>Free sample</g) ?? []).length === 1, `/lessons/${l.folder}`);
}

// Free levels: a sample still returns the full lesson with no session.
const step = Math.max(1, Math.floor(free.length / 8));
for (const l of free.filter((_, i) => i % step === 0).slice(0, 8)) {
  const r = await get(BASE_URL + l.path);
  const missing = [l.marker, l.answer].filter((m) => m && !r.text.includes(m));
  record("free lesson returns full content", r.status === 200 && missing.length === 0 && !r.text.includes(PANEL_TEXT), `${l.path} status ${r.status}, missing: ${missing.join(" | ")}`);
}

// Reading texts (docs/plans/reading.md, section 3): a premium text's locked paragraphs (§3+) and
// questions never reach a visitor without a session, in any response form; §1-2 render as a preview
// above .lesson-locked. A free text returns in full.
const READING_DIR = path.join(ROOT, "content", "reading");
const readings = fs.existsSync(READING_DIR)
  ? fs.readdirSync(READING_DIR).flatMap((folder) =>
      fs.readdirSync(path.join(READING_DIR, folder)).filter((f) => f.endsWith(".mdx")).map((f) => {
        const { data, content } = matter(fs.readFileSync(path.join(READING_DIR, folder, f), "utf8"));
        const paragraphs = content.replace(/\r\n/g, "\n").split(/\n\s*\n/).map((p) => p.replace(/\*+/g, "").replace(/\s+/g, " ").trim()).filter(Boolean);
        const markers = [safeWindow(paragraphs[2] ?? ""), safeWindow(data.exercises?.at(-1)?.prompt ?? "")].filter(Boolean);
        const preview = safeWindow(paragraphs[0] ?? "") ?? safeWindow(paragraphs[1] ?? "") ?? firstWindow(paragraphs.slice(0, 2), "", [50, 35, 20]);
        const freeMarkers = [safeWindow(paragraphs[1] ?? paragraphs[0] ?? ""), safeWindow(data.exercises?.at(-1)?.prompt ?? "")].filter(Boolean);
        return { path: `/reading/${folder}/${f.replace(/\.mdx$/, "")}`, folder, slug: f.replace(/\.mdx$/, ""), access: data.access, preview, markers: data.access === "free" ? freeMarkers : markers };
      }),
    )
  : [];
const premiumReadings = readings.filter((r) => r.access === "premium");
for (const r of premiumReadings) {
  record("premium reading has markers", r.markers.length > 0 && !!r.preview, r.path);
  // segmentKeys reads the reading page's own .segments folder under .next/server/app/reading.
  for (const v of variants({ folder: `../reading/${r.folder}`, slug: r.slug })) {
    const res = await get(BASE_URL + r.path, v.headers);
    const leaked = r.markers.filter((m) => res.text.includes(m));
    record(`no reading text in ${v.name.startsWith("segment") ? "segment prefetch" : v.name}`, res.status !== 0 && leaked.length === 0, `${r.path} [${v.name}] leaks: ${leaked.join(" | ")}`);
    if (v.name === "html") {
      record("reading sign-in panel in html", res.status === 200 && res.text.includes(PANEL_TEXT), `${r.path} status ${res.status}`);
      record("reading preview in html", res.status === 200 && !!r.preview && res.text.includes(r.preview) && res.text.includes('data-testid="reading-preview"'), `${r.path} status ${res.status}`);
      record("reading paywall markup: not free, locked part named and present", paywallMarkup(res.text), r.path);
    }
  }
}
for (const r of readings.filter((x) => x.access === "free")) {
  const res = await get(BASE_URL + r.path);
  const missing = r.markers.filter((m) => !res.text.includes(m));
  record("free reading returns full text", res.status === 200 && missing.length === 0, `${r.path} status ${res.status}, missing: ${missing.join(" | ")}`);
}
{
  const res = await get(BASE_URL + "/reading");
  record("public page returns 200", res.status === 200, `/reading status ${res.status}`);
  const leaked = premiumReadings.flatMap((r) => r.markers.filter((m) => res.text.includes(m)).map(() => r.path));
  record("no premium reading text on /reading", leaked.length === 0, `leaked: ${leaked.join(" | ")}`);
}

// Common mistakes and Dialogues (docs/plans/mistakes-and-dialogues.md): every mistake page and free
// dialogue returns in full; a paid dialogue shows its first 4 lines above .lesson-locked and nothing
// else of it, in any response form.
const mdxIn = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith(".mdx")).map((f) => ({ slug: f.replace(/\.mdx$/, ""), ...matter(fs.readFileSync(path.join(dir, f), "utf8")).data })) : []);
const mistakePages = mdxIn(path.join(ROOT, "content", "mistakes"));
const dialogueLevels = ["a1", "a2", "b1", "b2", "c1", "c2"];
const dialogues = dialogueLevels.flatMap((folder) =>
  mdxIn(path.join(ROOT, "content", "dialogues", folder)).map((d) => {
    // Dialogue lines are short, so whole lines are the markers (very short ones are skipped).
    const hidden = d.lines.slice(4).map((l) => l.fr).filter((t) => t.length >= 20);
    const shown = d.lines.slice(0, 4).map((l) => l.fr);
    const markers = [...hidden.slice(-3), d.exercises.at(-1).prompt].filter((m) => !shown.includes(m));
    return { path: `/dialogues/${folder}/${d.slug}`, folder, slug: d.slug, access: d.access, shown, markers };
  }),
);
const premiumDialogues = dialogues.filter((d) => d.access === "premium");
// Until one dialogue exists the section is hidden: no menu link, no pricing bullets, /dialogues a 404.
const HAS_DIALOGUES = dialogues.length > 0;
for (const d of premiumDialogues) {
  record("paid dialogue has markers", d.markers.length > 0 && d.shown.length > 0, d.path);
  for (const v of variants({ folder: `../dialogues/${d.folder}`, slug: d.slug })) {
    const res = await get(BASE_URL + d.path, v.headers);
    const leaked = d.markers.filter((m) => res.text.includes(m));
    record(`no dialogue text in ${v.name.startsWith("segment") ? "segment prefetch" : v.name}`, res.status !== 0 && leaked.length === 0, `${d.path} [${v.name}] leaks: ${leaked.join(" | ")}`);
    if (v.name === "html") {
      record("dialogue sign-in panel in html", res.status === 200 && res.text.includes("Sign in with Google to listen to this dialogue"), `${d.path} status ${res.status}`);
      record("dialogue preview in html", res.text.includes('data-testid="dialogue-preview"') && d.shown.every((m) => res.text.includes(m)), `${d.path} status ${res.status}`);
      record("dialogue paywall markup: not free, locked part named and present", paywallMarkup(res.text), d.path);
    }
  }
}
for (const d of dialogues.filter((x) => x.access === "free")) {
  const res = await get(BASE_URL + d.path);
  record("free dialogue returns in full, marked free", res.status === 200 && [...d.shown, ...d.markers].every((m) => res.text.includes(m)) && /"isAccessibleForFree":true/.test(res.text), `${d.path} status ${res.status}`);
}
for (const m of mistakePages) {
  const res = await get(`${BASE_URL}/mistakes/${m.slug}`);
  record("mistake page returns in full, free and indexable", res.status === 200 && res.text.includes("Check yourself") && res.text.includes("Near misses") && /"isAccessibleForFree":true/.test(res.text) && !/<meta name="robots" content="noindex/.test(res.text), `/mistakes/${m.slug} status ${res.status}`);
}
{
  const index = await get(BASE_URL + "/mistakes");
  const missing = mistakePages.filter((m) => !index.text.includes(`href="/mistakes/${m.slug}"`));
  record("/mistakes links every mistake page", index.status === 200 && mistakePages.length > 0 && missing.length === 0, `status ${index.status}, missing: ${missing.map((m) => m.slug).join(", ")}`);
  const home = await get(BASE_URL + "/");
  record("header links Common mistakes", /href="\/mistakes"/.test(home.text), `status ${home.status}`);
  if (HAS_DIALOGUES) {
    record("header links Dialogues", /href="\/dialogues"/.test(home.text), `status ${home.status}`);
    for (const p of ["/dialogues", ...dialogueLevels.map((lv) => `/dialogues/${lv}`)]) {
      const r = await get(BASE_URL + p);
      record("public page returns 200", r.status === 200, `${p} status ${r.status}`);
    }
  } else {
    record("no dialogues: the header doesn't link to them", !/href="\/dialogues/.test(home.text), `status ${home.status}`);
    for (const p of ["/dialogues", ...dialogueLevels.map((lv) => `/dialogues/${lv}`)]) {
      const r = await get(BASE_URL + p);
      record("no dialogues: /dialogues is a 404", r.status === 404 && /This page could not be found/.test(r.text), `${p} status ${r.status}`);
    }
    record("no dialogues: none in the sitemap", !(await get(BASE_URL + "/sitemap.xml")).text.includes("/dialogues"), "");
  }
}

// The TCF section (docs/plans/tcf.md). Until it's launched (TCF_LAUNCHED, lib/tcf.ts) every /tcf URL
// is a 404, nothing links to it, the sitemap leaves it out and no TCF text is in the build output.
// The launched state has its own run: npm run test:tcf-gating.
{
  const paths = tcfPaths();
  if (TCF_LAUNCHED) {
    for (const p of paths) {
      const r = await get(BASE_URL + p);
      record("launched: TCF page returns 200", r.status === 200, `${p} status ${r.status}`);
    }
    const hub = await get(BASE_URL + TCF_HUB);
    record("launched: /tcf redirects temporarily to the speaking section", hub.status === 307 && hub.location === paths[0], `status ${hub.status}, location ${hub.location}`);
  } else {
    for (const p of [TCF_HUB, ...paths, "/tcf/speaking/tache-3", "/tcf/tache-2", "/tcf/nope"]) {
      for (const [name, headers] of [["html", {}], ["rsc", { RSC: "1" }], ["prefetch", { RSC: "1", "Next-Router-Prefetch": "1" }]]) {
        const r = await get(BASE_URL + p, headers);
        record("TCF hidden: /tcf URLs are 404s with no TCF text", r.status === 404 && !/\bTCF\b/.test(r.text), `${p} [${name}] status ${r.status}`, r);
      }
    }
    for (const p of ["/", "/sitemap.xml", "/pricing"]) {
      const r = await get(BASE_URL + p);
      record("TCF hidden: nothing links to it or names it", r.status === 200 && !/\bTCF\b|\/tcf\b/.test(r.text), `${p} status ${r.status}`);
    }
  }
}

// Public pages: /pricing, /terms, /refund and /progress must return 200 and leak zero gated lesson markers/answers.
for (const pagePath of ["/pricing", "/terms", "/refund", "/progress", "/practice"]) {
  const r = await get(BASE_URL + pagePath);
  record("public page returns 200", r.status === 200, `${pagePath} status ${r.status}`);
  const leaked = [];
  for (const l of gated) {
    for (const m of lockedNeedles(l)) if (r.text.includes(m)) leaked.push(`${l.path}: ${m}`);
  }
  record("no gated lesson content in public page", leaked.length === 0, `${pagePath} leaked: ${leaked.join(" | ")}`);
}

// Auth callback: hostile next values must stay on this origin.
for (const next of ["//evil.com", "https://evil.com", "/\\evil.com"]) {
  const r = await get(`${BASE_URL}/auth/callback?code=x&next=${encodeURIComponent(next)}`);
  let ok = r.status >= 300 && r.status < 400 && !!r.location;
  if (ok) {
    const target = new URL(r.location, BASE_URL);
    ok = target.origin === new URL(BASE_URL).origin;
  }
  record("callback redirect stays same-origin", ok, `next=${next} -> ${r.status} ${r.location}`);
}

// The header's Progress link is on every kind of page (one header markup for every screen size).
for (const pagePath of ["/", "/lessons", "/lessons/a1", free[0]?.path, gated[0]?.path, "/pricing", "/progress", "/privacy", "/reading"].filter(Boolean)) {
  const r = await get(BASE_URL + pagePath);
  record("header has the Progress link", r.status === 200 && /<a[^>]*href="\/progress"[^>]*>Progress<\/a>/.test(r.text), `${pagePath} status ${r.status}`);
}

// /practice: every review lesson listed, linking to its own page (#practice); paid ones lead to the
// usual sign-in or paywall there, and a signed-out visitor sees the lock on paid levels.
{
  const r = await get(BASE_URL + "/practice");
  const reviews = [...gated, ...free].filter((l) => l.type === "review");
  const missing = reviews.filter((l) => !r.text.includes(`href="${l.path}#practice"`)).map((l) => l.path);
  record("/practice links every review lesson to its own page", r.status === 200 && reviews.length > 0 && missing.length === 0, `status ${r.status}, missing: ${missing.join(", ")}`);
  record("/practice shows the lock on paid levels when signed out", (r.text.match(/Lifetime access/g) ?? []).length >= 4, `status ${r.status}`);
  record("/practice is indexable", r.status === 200 && !/<meta name="robots" content="noindex/.test(r.text), `status ${r.status}`);
}

// /conjugation (Prompt 99): the trainer and free verb pages are indexable, a premium verb's page isn't
// and holds no table, and the static data files win over the /conjugation/[slug] route.
{
  const page = await get(BASE_URL + "/conjugation");
  record("/conjugation is indexable", page.status === 200 && !/<meta name="robots" content="noindex/.test(page.text), `status ${page.status}`);
  record("/conjugation is linked from /practice", (await get(BASE_URL + "/practice")).text.includes('href="/conjugation"'), "");
  const free = await get(BASE_URL + "/conjugation/etre");
  record("a free verb page has its table and is indexable", free.status === 200 && free.text.includes("nous sommes") && !/<meta name="robots" content="noindex/.test(free.text), `status ${free.status}`);
  const paid = await get(BASE_URL + "/conjugation/envoyer");
  record("a premium verb page is noindex with no table", paid.status === 200 && /<meta name="robots" content="noindex/.test(paid.text) && !paid.text.includes("nous envoyons"), `status ${paid.status}`);
  const data = await get(BASE_URL + "/conjugation/index.json");
  record("/conjugation/index.json is the static file", data.status === 200 && data.text.trimStart().startsWith("{") && data.text.includes('"freeTenses"'), `status ${data.status}`);
}

// Unknown paths and locked pages (Prompt 101). proxy.ts answers any path under /lessons, /reading and
// /conjugation that doesn't exist with a real 404, the first time a server sees it (checked here on
// this run's fresh server). Every existing page still answers 200, the proxy's list matches the
// build's own routes, and no 404 or locked response holds gated content: any gated lesson's marker or
// answer, any premium text's markers, or a premium verb's forms.
{
  const gatedNeedles = [
    ...gated.flatMap((l) => lockedNeedles(l).map((t) => ({ t, from: l.path }))),
    ...premiumReadings.flatMap((r) => r.markers.map((t) => ({ t, from: r.path }))),
    ...premiumDialogues.flatMap((d) => d.markers.map((t) => ({ t, from: d.path }))),
  ];
  const leaksIn = (text) => gatedNeedles.filter((n) => text.includes(n.t)).map((n) => n.from);
  const known = JSON.parse(fs.readFileSync(path.join(ROOT, "lib", "generated", "known-paths.json"), "utf8"));

  // The proxy's list against the build: every prerendered page under these routes is in it, and
  // everything in it is a page the build made (so the proxy can't 404 a real page).
  const manifest = JSON.parse(fs.readFileSync(path.join(NEXT_DIR, "prerender-manifest.json"), "utf8"));
  const built = new Set(Object.keys(manifest.routes).filter((r) => /^\/(lessons\/[^/]+(\/[^/]+)?|reading\/[^/]+\/[^/]+|conjugation\/[^/]+|mistakes\/[^/]+|dialogues\/[^/]+(\/[^/]+)?)$/.test(r) && !r.endsWith("/__none__") && (HAS_DIALOGUES || !r.startsWith("/dialogues"))));
  const listed = new Set([
    ...known.levels.map((lv) => `/lessons/${lv}`),
    ...Object.entries(known.lessons).flatMap(([lv, slugs]) => slugs.map((s) => `/lessons/${lv}/${s}`)),
    ...Object.entries(known.readings).flatMap(([lv, slugs]) => slugs.map((s) => `/reading/${lv}/${s}`)),
    ...known.verbs.map((v) => `/conjugation/${v}`),
    ...known.mistakes.map((s) => `/mistakes/${s}`),
    ...(HAS_DIALOGUES ? dialogueLevels.map((lv) => `/dialogues/${lv}`) : []),
    ...Object.entries(known.dialogues).flatMap(([lv, slugs]) => slugs.map((s) => `/dialogues/${lv}/${s}`)),
  ]);
  const notListed = [...built].filter((r) => !listed.has(r));
  const notBuilt = [...listed].filter((r) => !built.has(r));
  record("the proxy's list of pages matches the build's routes", notListed.length === 0 && notBuilt.length === 0 && listed.size > 400, `built but not listed: ${notListed.slice(0, 5).join(", ")}; listed but not built: ${notBuilt.slice(0, 5).join(", ")}`, null);

  // Unknown paths: 404 as HTML and as an RSC request, the not-found page, nothing gated.
  const otherLevel = (lv) => (lv === "b1" ? "c1" : "b1");
  const misplaced = gated.find((l) => !(known.lessons[otherLevel(l.folder)] ?? []).includes(l.slug));
  const unknownPaths = [
    "/lessons/zz", "/lessons/A1", "/lessons/constructor", "/lessons/a1/not-a-lesson", "/lessons/b2/not-a-lesson", "/lessons/constructor/x",
    "/reading/a1/not-a-text", "/reading/c1/not-a-text", "/reading/zz/x", "/conjugation/not-a-verb", "/conjugation/Etre", "/conjugation/index",
    "/mistakes/not-a-page", "/dialogues/zz", "/dialogues/a1/not-a-dialogue", "/dialogues/a1/__none__",
    ...(misplaced ? [`/lessons/${otherLevel(misplaced.folder)}/${misplaced.slug}`] : []),
  ];
  for (const p of unknownPaths) {
    for (const [name, headers] of [["html", {}], ["rsc", { RSC: "1" }]]) {
      const r = await get(BASE_URL + p, headers);
      record("an unknown path is a 404 (first visit)", r.status === 404, `${p} [${name}] status ${r.status}`, r);
      if (name === "html") record("an unknown path shows the not-found page", /This page could not be found/.test(r.text), p, r);
      const leaked = leaksIn(r.text);
      record("no gated content in a 404", leaked.length === 0, `${p} [${name}] holds content of ${leaked.join(", ")}`, r);
    }
  }

  // Every existing page answers 200; the locked ones (gated lessons, premium texts and verbs, signed
  // out) hold no gated content at all, their own or any other.
  const premiumVerbs = JSON.parse(fs.readFileSync(path.join(ROOT, "public", "conjugation", "index.json"), "utf8")).verbs.filter((v) => !v.free).map((v) => v.slug);
  const lockedPaths = new Set([...gated.map((l) => l.path), ...premiumReadings.map((r) => r.path), ...premiumDialogues.map((d) => d.path), ...premiumVerbs.map((v) => `/conjugation/${v}`)]);
  for (const p of listed) {
    const r = await get(BASE_URL + p);
    record("every existing page answers 200", r.status === 200, `${p} status ${r.status}`, r);
    if (!lockedPaths.has(p)) continue;
    let leaked = leaksIn(r.text);
    if (p.startsWith("/conjugation/")) {
      const forms = Object.values(JSON.parse(fs.readFileSync(path.join(ROOT, "public", "conjugation", "verbs", `${p.split("/").pop()}.json`), "utf8")).tenses)
        .flat(2)
        .filter((f) => typeof f === "string" && f.includes(" "));
      leaked = leaked.concat(forms.filter((f) => r.text.includes(f)).map((f) => `the form "${f}"`));
    }
    record("no gated content in a locked page", leaked.length === 0, `${p} holds content of ${[...new Set(leaked)].slice(0, 5).join(", ")}`, r);
  }
}

// The shared (cached) price is part of the prerendered shell; only per-visitor slots stream.
// React streams a delayed part as <div hidden id="S:n">, so whatever comes before the first one was
// in the first pass with the rest of the page.
{
  const firstStreamed = (text) => {
    const i = text.indexOf('<div hidden id="S:');
    return i < 0 ? text.length : i;
  };
  const r = await get(BASE_URL + "/pricing");
  const priceAt = r.text.search(/one-time · lifetime access<\/span><\/div><p class="mt-2 text-sm text-muted">Founder price|<span class="font-serif text-4xl font-semibold">\$/);
  record("/pricing: the lifetime price is in the first pass, with the free card", r.status === 200 && priceAt >= 0 && priceAt < firstStreamed(r.text), `status ${r.status}, price at ${priceAt}, first streamed part at ${firstStreamed(r.text)}`);
  record("/pricing: the signed-out visitor's slot is the sign-in link", r.text.includes("Sign in with Google to unlock"), `status ${r.status}`);
  // The card bullets (Prompt 95; the Listen line, Prompt 96; "Every future lesson and update included" removed, Prompt 108): lib/plan-features.ts; validate:content checks their numbers against the content.
  const cardText = r.text.replace(/<!-- -->/g, "").replace(/&#x27;|&apos;|&#39;/g, "'").replace(/&amp;/g, "&");
  const bullets = [
    "Beginner lessons (A1 & A2)", "Plus one free sample lesson at B1, B2, C1 and C2", "Free reading texts from A1 to B2", ...(HAS_DIALOGUES ? ["Free dialogues at every level"] : []), "Exercises with instant feedback", "Everything in Introductory, plus:",
    "220+ lessons from B1 to C2, from everyday conversation to literary mastery", "All 110 reading texts with comprehension questions, A1 to C2", ...(HAS_DIALOGUES ? ["Listening dialogues at every level, A1 to C2"] : []),
    "Listen to the vocabulary, example sentences and every reading text", "Daily review to lock in the words you've learned", "Pay once, keep it forever (founding offer)",
  ];
  const at = bullets.map((b) => cardText.indexOf(b));
  if (!HAS_DIALOGUES) record("/pricing: no dialogue bullets while there are none", !/dialogues at every level/i.test(cardText), "");
  record("/pricing: the card bullets, in order", at.every((i, n) => i >= 0 && (n === 0 || i > at[n - 1])), bullets.filter((_, n) => at[n] < 0).join(" | "));
  const gone = ["Complete A1 & A2 levels", "Every vocab table and pronunciation guide", "Prerendered and fast", "Try all A1 & A2 lessons free", "One-time payment during the founding offer", "240+", "Every future lesson and update included"];
  record("/pricing: the old bullets are gone", gone.every((g) => !cardText.includes(g)), gone.filter((g) => cardText.includes(g)).join(" | "));
  const p = await get(BASE_URL + "/practice");
  const listAt = p.text.indexOf('id="a1-getting-started"');
  record("/practice: the list is in the first pass; only the paid-level locks stream", listAt >= 0 && listAt < firstStreamed(p.text), `list at ${listAt}, first streamed part at ${firstStreamed(p.text)}`);
  const lesson = gated[0];
  const panel = await get(BASE_URL + lesson.path);
  record("paid lesson, signed out: the sign-in panel shows the shared price", panel.status === 200 && /one-time payment \((<!-- -->)?\$\d+/.test(panel.text), `${lesson.path} status ${panel.status}`);
}

// The founding offer: the countdown on /pricing, the reminder banner on other pages, and (Prompt 77)
// pages static again: the banner reads no data on the server.
{
  const FOUNDER_ENDS_AT = "2026-12-31T16:59:00.000Z"; // lib/founder-constants.ts
  const live = Date.now() < Date.parse(FOUNDER_ENDS_AT);
  const pricing = await get(BASE_URL + "/pricing");
  const home = await get(BASE_URL + "/");
  const lesson = await get(BASE_URL + "/lessons/a1/greetings");
  const banner = "Founding offer: $8 for lifetime access until 31 December 2026. From 1 January: $12 per year.";
  const plain = (t) => t.replace(/<!-- -->/g, "");

  // Every prerendered route is static, with no revalidate, except /pricing (its price, 60 s, as before Prompt 76).
  const manifest = JSON.parse(fs.readFileSync(path.join(NEXT_DIR, "prerender-manifest.json"), "utf8"));
  const revalidating = Object.entries(manifest.routes).filter(([r, v]) => v.initialRevalidateSeconds !== false && r !== "/pricing").map(([r]) => r);
  record("pages are static again: no prerendered route revalidates except /pricing", revalidating.length === 0, revalidating.slice(0, 8).join(", "), null);
  const lessonRoutes = Object.keys(manifest.routes).filter((r) => r.startsWith("/lessons/"));
  record("every prerendered lesson route is static (no revalidate)", lessonRoutes.length > 200 && lessonRoutes.every((r) => manifest.routes[r].initialRevalidateSeconds === false), `${lessonRoutes.length} lesson routes`, null);
  // Reading texts, mistake pages and dialogues too: each one is prerendered, static and with no revalidate.
  const staticRoutes = (name, expected) => {
    const missing = expected.filter((r) => !manifest.routes[r]);
    const revalidates = expected.filter((r) => manifest.routes[r] && manifest.routes[r].initialRevalidateSeconds !== false);
    record(`every ${name} route is prerendered and static (no revalidate)`, expected.length > 0 && missing.length === 0 && revalidates.length === 0, `${expected.length} routes; missing: ${missing.slice(0, 5).join(", ")}; revalidating: ${revalidates.slice(0, 5).join(", ")}`, null);
  };
  staticRoutes("reading", readings.map((r) => r.path));
  staticRoutes("mistake page", mistakePages.map((m) => `/mistakes/${m.slug}`));
  if (HAS_DIALOGUES) staticRoutes("dialogue", dialogues.map((d) => d.path));

  // The banner's data: a small cached route the browser fetches, agreeing with the facts in the page.
  const apiStarted = Date.now();
  const apiRes = await fetch(BASE_URL + "/api/founder-offer");
  const apiText = await apiRes.text();
  let api = null;
  try {
    api = JSON.parse(apiText);
  } catch {
    /* not JSON: the checks below fail and failures.md shows the body */
  }
  const apiEvidence = { url: BASE_URL + "/api/founder-offer", headers: {}, status: apiRes.status, ms: Date.now() - apiStarted, text: `cache-control: ${apiRes.headers.get("cache-control")}, set-cookie: ${apiRes.headers.get("set-cookie")}\n\n${apiText}` };
  record("/api/founder-offer is cacheable for 60 s and sets no cookie", apiRes.status === 200 && /s-maxage=60/.test(apiRes.headers.get("cache-control") ?? "") && !apiRes.headers.get("set-cookie"), `${apiRes.status} ${apiRes.headers.get("cache-control")}`, apiEvidence);
  if (live) {
    record("/api/founder-offer agrees with the facts in the page (lib/founder-constants.ts)", api?.state === "founder" && api.founderCents === 800 && api.yearlyCents === 1200 && api.founderEndsAt === FOUNDER_ENDS_AT, JSON.stringify(api), apiEvidence);
    record("/pricing: the countdown and the static sentence for screen readers", /Founding offer ends in /.test(pricing.text) && plain(pricing.text).includes("The founding offer ends on 31 December 2026 at 11:59 a.m. ET."), `status ${pricing.status}`, pricing);
    record("/pricing: the ending date, rendered in US Eastern time", pricing.text.includes("Ends 31 Dec, 11:59 a.m. ET") && !/Bangkok/.test(pricing.text), "", pricing);
    record("/pricing: the honest comparison under the founder price", plain(pricing.text).includes("From 1 January: $12 per year."), "", pricing);
    for (const [name, r] of [["/", home], ["/lessons/a1/greetings", lesson]]) {
      record("the banner is in static pages, with its comparison line and the pre-paint script", /role="region" aria-label="Founding offer"/.test(r.text) && plain(r.text).includes(banner) && r.text.includes("data-founder-banner"), `${name} status ${r.status}`, r);
    }
    record("no banner on /pricing itself", !/aria-label="Founding offer"/.test(pricing.text), "", pricing);
    record("the banner's Dismiss is a real button", /<button type="button"[^>]*>Dismiss<\/button>/.test(home.text), "", home);
  } else {
    record("after the deadline: the ended state, and the API says ended", pricing.text.includes("New plan coming soon") && api?.state === "ended", "", pricing);
  }
}

// /progress: personal, so never indexed.
{
  const r = await get(BASE_URL + "/progress");
  record("/progress is noindex", r.status === 200 && /<meta name="robots" content="noindex/.test(r.text), `status ${r.status}`);
}

// Progress actions: a signed-out caller (no session cookie) is refused and gets no progress data.
for (const [name, args] of PROGRESS_CALLS) {
  const r = await callProgressAction(BASE_URL, name, args);
  record("progress action refuses a signed-out caller", refusedSignedOut(r), `${name} -> ${r.status} ${r.text.slice(-80)}`, { ...r, url: `server action ${name}` });
}

// Review actions (/review loads them): every one refuses a signed-out caller with no card data.
for (const [name, args] of REVIEW_CALLS) {
  const id = reviewActionId(name);
  if (!id) {
    record("review action refuses a signed-out caller", false, `${name} isn't in the build's manifest`, null);
    continue;
  }
  const r = await callReviewAction(BASE_URL, id, args, "/review");
  record("review action refuses a signed-out caller", reviewRefusedSignedOut(r), `${name} -> ${r.status} ${r.text.slice(-80)}`, { ...r, url: `server action ${name}` });
}
// The card-text read is the exception: free text for anyone, paid text never without access.
{
  const id = cardTextActionId();
  if (!id) record("card text: never returned without access", false, "getCardTextAction isn't in the manifest");
  else {
    // The daily review is part of lifetime access (Prompt 76): no card text without it, free cards included.
    const r = await callReviewAction(BASE_URL, id, [[SAMPLE_FREE_CARD.id, SAMPLE_PAID_CARD.id]], "/review");
    const leaks = [SAMPLE_FREE_CARD.fr, SAMPLE_FREE_CARD.en, SAMPLE_PAID_CARD.fr, SAMPLE_PAID_CARD.en].filter((t) => r.text.includes(JSON.stringify(t).slice(1, -1)));
    record("card text: a signed-out caller gets no card text, free or paid", r.status === 200 && leaks.length === 0 && /"cards":\{\}/.test(r.text) && /"access":false/.test(r.text), `${r.text.slice(-120)}`, { ...r, url: "server action getCardTextAction" });
    const many = await callReviewAction(BASE_URL, id, [Array.from({ length: 41 }, (_, i) => `a1-greetings-v${String(i + 1).padStart(3, "0")}`)], "/review");
    record("card text: more than 40 ids is refused", /"code":"too_many_ids"/.test(many.text), many.text.slice(-80), { ...many, url: "server action getCardTextAction (41 ids)" });
  }
}

// /review: prerendered, noindex, not in the sitemap, and no card text in the page itself.
{
  const r = await get(BASE_URL + "/review");
  record("/review is noindex", r.status === 200 && /<meta name="robots" content="noindex/.test(r.text), `status ${r.status}`);
  record("/review holds no card text", !r.text.includes(SAMPLE_FREE_CARD.en) && !r.text.includes(SAMPLE_PAID_CARD.fr), "");
  record("/review, signed out: the lifetime-access explanation and a link to /pricing", r.text.includes("Daily review is part of lifetime access: a few minutes a day to keep the words you've learned.") && /href="\/pricing"/.test(r.text), "");
  const sitemap = await get(BASE_URL + "/sitemap.xml");
  record("/review isn't in the sitemap", sitemap.status === 200 && !sitemap.text.includes("/review<"), "");
}

console.log(`\nGating test against ${BASE_URL}: ${gated.length} gated lessons, ${free.length} free lessons.\n`);
console.log("| Check | Pass | Fail |\n|---|---|---|");
for (const r of rows) console.log(`| ${r.check} | ${r.pass} | ${r.fail} |`);
const total = rows.reduce((n, r) => n + r.fail, 0);
const where = (f) => path.relative(process.cwd(), path.join(RUN_DIR, f));
if (total) writeFailures();
if (networkErrors.length) console.log(`\n${networkErrors.length} network error(s), listed in ${where("failures.md")}.`);
if (total) {
  console.log(`\n${total} failure(s). First 15:`);
  for (const f of failures.slice(0, 15)) console.log(`  ${f}`);
  console.log(`\nDetails (request, status, time, response excerpt): ${where("failures.md")}`);
  if (ownServer) console.log(`Server log: ${where("server.log")}`);
  process.exit(1);
}
console.log("\nAll gating checks passed.");
// Exit explicitly, so the exit handler stops this run's own server.
process.exit(0);
