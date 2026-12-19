// The launched state of the TCF section (test:gating covers the hidden, default state). It builds the
// site with TCF_LAUNCH_TEST=1 (lib/tcf.ts), starts its own server, checks the /tcf pages and runs the
// bundle leak scans against that build, then puts lib/generated/known-paths.json back and builds the
// default state again, so .next is left as npm run build leaves it. Takes two builds.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { parseTcf, tcfPaths, TCF_PREVIEW } from "../lib/tcf.ts";
import { freePort, killTree, runDir, startNext } from "./server-control.mjs";

const ROOT = process.cwd();
const RUN_DIR = runDir("tcf-gating");
const KNOWN = path.join(ROOT, "lib", "generated", "known-paths.json");
const FLAGS = ["--experimental-strip-types", "--disable-warning=ExperimentalWarning", "--disable-warning=MODULE_TYPELESS_PACKAGE_JSON"];
const DEFAULT_ENV = { ...process.env };
delete DEFAULT_ENV.TCF_LAUNCH_TEST;
const LAUNCHED_ENV = { ...DEFAULT_ENV, TCF_LAUNCH_TEST: "1" };

/** Runs node with `args`, output to a log in the run folder; throws if it fails. */
function node(name, args, env) {
  const log = path.join(RUN_DIR, `${name}.log`);
  const fd = fs.openSync(log, "a");
  const { status } = spawnSync(process.execPath, args, { env, stdio: ["ignore", fd, fd] });
  fs.closeSync(fd);
  if (status !== 0) throw new Error(`${name} failed (exit ${status}); see ${path.relative(ROOT, log)}`);
}
const knownPaths = (env) => node("known-paths", [...FLAGS, "scripts/build-known-paths.ts"], env);
const build = (name, env) => node(name, [path.join("node_modules", "next", "dist", "bin", "next"), "build"], env);

const normalize = (text) =>
  text
    .replace(/<!-- -->/g, "")
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&");

const failures = [];
let passed = 0;
const check = (name, ok, detail = "") => {
  if (ok) passed++;
  else failures.push(`${name}: ${detail}`);
};

async function checks(base) {
  const get = async (p, headers = {}) => {
    const res = await fetch(base + p, { headers });
    return { status: res.status, text: normalize(await res.text()) };
  };
  const { content, errors } = parseTcf(path.join(ROOT, "content", "tcf"));
  check("content parses", errors.length === 0, errors.join(" / "));
  const paths = tcfPaths();
  const free = (list, task = 2) => list.filter((x) => x.access === "free" && x.task === task);
  const T3 = "/tcf/speaking/tache-3";
  const TEMPLATES = "/tcf/speaking/tache-2/templates";
  const paidTemplates = content.template.filter((t) => t.task === 2 && t.access === "premium");
  const paidDialogues = content.dialogue.filter((d) => d.task === 2 && d.access === "premium");
  const dialoguePath = (d) => `/tcf/speaking/tache-2/dialogues/${d.slug}`;
  const SIMULATOR = "/tcf/speaking/tache-2/simulator";
  const paidScenarios = content.scenario.filter((x) => x.access === "premium");
  const LOCKED = ["/tcf/speaking/tache-2/phrasebook", TEMPLATES, SIMULATOR, ...paidDialogues.map(dialoguePath)];
  const markers = {
    "/tcf/speaking": ["Prepare for the TCF speaking test", "isn't affiliated with or endorsed by France Éducation international", 'href="/pricing"', `href="${T3}"`, `href="${T3}/simulator"`, 'href="/tcf/speaking/tache-2/simulator"'],
    [T3]: ["Tâche 3: giving your opinion", `href="${T3}/phrasebook"`, `href="${T3}/simulator"`],
    [`${T3}/phrasebook`]: free(content.phrase, 3).flatMap((p) => [p.fr, p.en]),
    [`${T3}/templates`]: free(content.template, 3).flatMap((t) => [t.title, ...t.frames.flatMap((f) => f.options.flat())]),
    [`${T3}/simulator`]: [...free(content.prompt, 3).map((p) => p.prompt.fr), "stays on this device"],
    [`${T3}/dialogues`]: free(content.dialogue, 3).map((d) => `href="${T3}/dialogues/${d.slug}"`),
    ...Object.fromEntries(free(content.dialogue, 3).map((d) => [`${T3}/dialogues/${d.slug}`, d.lines.map((l) => l.en)])),
    "/tcf/speaking/tache-2": ["Tâche 2: asking for information", 'href="/tcf/speaking/tache-2/phrasebook"', 'href="/tcf/speaking/tache-2/simulator"'],
    "/tcf/speaking/tache-2/simulator": [...free(content.scenario).flatMap((s) => [s.situation.fr, s.opening.fr, ...s.points.map((x) => x.fr)]), ...free(content.checklist).map((c) => c.text), "stays on this device", "More scenarios", ...paidScenarios.map((x) => x.title), "Sign in with Google to continue your TCF preparation"],
    "/tcf/speaking/tache-2/phrasebook": free(content.phrase).flatMap((p) => [p.fr, p.en]),
    [TEMPLATES]: [...free(content.template).flatMap((t) => [t.title, ...t.frames.flatMap((f) => f.options.flat())]), "More sentence frames", "Sign in with Google to continue your TCF preparation"],
    "/tcf/speaking/tache-2/dialogues": [...content.dialogue.filter((d) => d.task === 2).flatMap((d) => [`href="${dialoguePath(d)}"`, d.title])],
    ...Object.fromEntries(free(content.dialogue).map((d) => [dialoguePath(d), d.lines.map((l) => l.en)])),
    // A paid dialogue shows its title, its setting, its first lines (faded) and the sign-in panel.
    ...Object.fromEntries(paidDialogues.map((d) => [dialoguePath(d), [d.title, ...d.lines.slice(0, TCF_PREVIEW.dialogueLines).map((l) => l.en), "Sign in with Google to continue your TCF preparation"]])),
  };
  for (const p of paths) {
    const r = await get(p);
    check("page answers 200", r.status === 200, `${p} ${r.status}`);
    const missing = (markers[p] ?? [`no markers listed for ${p}`]).filter((m) => !r.text.includes(m));
    check("page shows its free content", missing.length === 0, `${p} missing: ${missing.slice(0, 3).join(" | ")}`);
    check("title names both tests", /<title>[^<]*TCF Canada and TCF tout public[^<]*<\/title>/.test(r.text), p);
    // The paid phrasebook, templates and dialogues are marked not free, with their locked part named (checked below).
    if (!LOCKED.includes(p)) check("JSON-LD marks it free", /"isAccessibleForFree":true/.test(r.text), p);
    check("indexable", !/<meta name="robots" content="noindex/.test(r.text), p);
    check("RSC answers 200", (await get(p, { RSC: "1" })).status === 200, p);
  }
  // The paid Tâche 2 phrasebook (Prompt 165): a signed-out visitor sees the free entries, the first
  // TCF_PREVIEW.phrases paid ones and the sign-in panel; no other paid entry is in the HTML, the RSC
  // payload, the prefetch or any segment prefetch.
  {
    const PHRASEBOOK = "/tcf/speaking/tache-2/phrasebook";
    const paid = content.phrase.filter((p) => p.task === 2 && p.access === "premium");
    const shown = paid.slice(0, TCF_PREVIEW.phrases);
    const hidden = paid.slice(TCF_PREVIEW.phrases);
    check("there are paid Tâche 2 phrases to protect", paid.length >= 110 && hidden.length > 0, `${paid.length}`);
    const variants = [
      ["html", {}],
      ["rsc", { RSC: "1" }],
      ["prefetch", { RSC: "1", "Next-Router-Prefetch": "1" }],
      ...["/_tree", "/_full", "/_index", "/_head", PHRASEBOOK].map((k) => [`segment ${k}`, { RSC: "1", "Next-Router-Prefetch": "1", "Next-Router-Segment-Prefetch": k }]),
    ];
    for (const [name, headers] of variants) {
      const r = await get(PHRASEBOOK, headers);
      const leaked = hidden.flatMap((p) => [p.fr, p.en, p.example?.fr, p.example?.en, p.note].filter((x) => x && r.text.includes(x)));
      check(`no paid phrase beyond the preview in ${name}`, leaked.length === 0, leaked.slice(0, 3).join(" | "));
    }
    const page = await get(PHRASEBOOK);
    const lacking = shown.flatMap((p) => [p.fr, p.en]).filter((x) => !page.text.includes(x));
    check("the preview shows the first paid phrases", lacking.length === 0, lacking.slice(0, 3).join(" | "));
    check("the preview is faded", page.text.includes('data-testid="tcf-phrase-preview"') && page.text.includes("from-background via-background/70"), "fade");
    check("the signed-out panel is the TCF sign-in", page.text.includes("Sign in with Google to continue your TCF preparation") && page.text.includes("Sign in to continue") && !page.text.includes("Unlock the full TCF preparation"), "panel");
    check("the panel follows the preview", page.text.indexOf("tcf-phrase-preview") < page.text.indexOf("Sign in with Google to continue your TCF preparation"), "order");
    check("the free entries come first", page.text.indexOf(free(content.phrase)[0].fr) < page.text.indexOf("tcf-phrase-preview"), "order");
    check("the paid part is marked not free", /"cssSelector":"\.lesson-locked"/.test(page.text), "hasPart");
    check("the page is marked not free, with the locked part named", /"isAccessibleForFree":false,"hasPart":\{"@type":"WebPageElement","isAccessibleForFree":false,"cssSelector":"\.lesson-locked"\}/.test(page.text) && !/"isAccessibleForFree":true/.test(page.text), "JSON-LD");
  }
  // The paid Tâche 2 templates and model dialogues (Prompt 169): same proof. No paid frame, option or
  // line beyond the preview in the HTML, the RSC payload, the prefetch or any segment prefetch.
  {
    const variantsOf = (p) => [
      ["html", {}],
      ["rsc", { RSC: "1" }],
      ["prefetch", { RSC: "1", "Next-Router-Prefetch": "1" }],
      ...["/_tree", "/_full", "/_index", "/_head", p].map((k) => [`segment ${k}`, { RSC: "1", "Next-Router-Prefetch": "1", "Next-Router-Segment-Prefetch": k }]),
    ];
    const notFree = /"isAccessibleForFree":false,"hasPart":\{"@type":"WebPageElement","isAccessibleForFree":false,"cssSelector":"\.lesson-locked"\}/;
    check("there are 14 paid templates and 5 paid dialogues to protect", paidTemplates.length >= 14 && paidDialogues.length >= 5, `${paidTemplates.length} / ${paidDialogues.length}`);
    // Template needles: whole frames, titles and every option that isn't also in a free template.
    const open = new Set(free(content.template).flatMap((t) => t.frames.flatMap((f) => f.options.flat())));
    const templateNeedles = paidTemplates.flatMap((t) => [t.title, ...t.frames.flatMap((f) => [f.text, f.en, ...f.options.flat().filter((o) => o.length >= 12 && !open.has(o))])]);
    for (const [name, headers] of variantsOf(TEMPLATES)) {
      const r = await get(TEMPLATES, headers);
      const leaked = templateNeedles.filter((x) => r.text.includes(x));
      check(`no paid template in ${name}`, leaked.length === 0, leaked.slice(0, 3).join(" | "));
    }
    const templates = await get(TEMPLATES);
    check("the templates page shows the panel after the free template", templates.text.indexOf(free(content.template)[0].title) < templates.text.indexOf("Sign in with Google to continue your TCF preparation") && !templates.text.includes("Unlock the full TCF preparation"), "order");
    check("the templates page is marked not free, with the locked part named", notFree.test(templates.text) && !/"isAccessibleForFree":true/.test(templates.text), "JSON-LD");
    for (const d of paidDialogues) {
      const p = dialoguePath(d);
      // Lines after the preview: the English, and the longest unbold piece of the French.
      const longest = (fr) => fr.split("**").reduce((a, b) => (b.length > a.length ? b : a), "");
      const hidden = d.lines.slice(TCF_PREVIEW.dialogueLines).flatMap((l) => [l.en, longest(l.fr)]).filter((x) => x.length >= 15);
      for (const [name, headers] of variantsOf(p)) {
        const r = await get(p, headers);
        const leaked = hidden.filter((x) => r.text.includes(x));
        check(`no paid line beyond the preview in ${d.slug} (${name})`, leaked.length === 0, leaked.slice(0, 3).join(" | "));
      }
      const page = await get(p);
      check(`${d.slug}: the preview is faded and followed by the sign-in panel`, page.text.includes('data-testid="tcf-dialogue-preview"') && page.text.includes("from-background via-background/70") && page.text.indexOf("tcf-dialogue-preview") < page.text.indexOf("Sign in with Google to continue your TCF preparation"), "preview");
      check(`${d.slug}: shows four lines`, (page.text.match(/data-testid="model-dialogue"/g) ?? []).length === 1 && page.text.split('<li class="flex items-start gap-3').length - 1 === TCF_PREVIEW.dialogueLines, "lines");
      check(`${d.slug} is marked not free, with the locked part named`, notFree.test(page.text) && !/"isAccessibleForFree":true/.test(page.text), "JSON-LD");
    }
  }
  // The paid Tâche 2 scenarios (Prompt 171): the free run, the English titles marked locked and the
  // sign-in panel are public; nothing else of a scenario or warm-up is in the HTML, the RSC payload,
  // the prefetch or any segment prefetch.
  {
    const variants = [
      ["html", {}],
      ["rsc", { RSC: "1" }],
      ["prefetch", { RSC: "1", "Next-Router-Prefetch": "1" }],
      ...["/_tree", "/_full", "/_index", "/_head", SIMULATOR].map((k) => [`segment ${k}`, { RSC: "1", "Next-Router-Prefetch": "1", "Next-Router-Segment-Prefetch": k }]),
    ];
    const long = (list) => list.filter((x) => typeof x === "string" && x.length >= 12);
    const needles = paidScenarios.flatMap((x) => [
      x.titleFr, x.role, x.situation.fr, x.situation.en, x.opening.fr, x.opening.en, ...x.points.flatMap((p) => [p.fr, p.en]),
      ...content.warmup.filter((w) => w.ref === x.id).flatMap((w) => [w.exercise.prompt, w.exercise.explanation, ...w.exercise.answers]),
    ]);
    check("there are 35 paid scenarios with warm-ups to protect", paidScenarios.length === 35 && content.warmup.filter((w) => w.access === "premium").length >= 160, String(paidScenarios.length));
    for (const [name, headers] of variants) {
      const r = await get(SIMULATOR, headers);
      const leaked = long(needles).filter((x) => r.text.includes(x));
      check(`no paid scenario text in ${name}`, leaked.length === 0, leaked.slice(0, 3).join(" | "));
      const titlesMissing = paidScenarios.filter((x) => !r.text.includes(x.title));
      if (name === "html") check("every paid title is listed", titlesMissing.length === 0, titlesMissing.map((x) => x.title).slice(0, 3).join(" | "));
    }
    const page = await get(SIMULATOR);
    const free0 = free(content.scenario)[0];
    check("the simulator shows the free run first, then the locked titles, then the panel", page.text.indexOf(free0.situation.fr) > 0 && page.text.indexOf(free0.situation.fr) < page.text.indexOf("tcf-locked-scenarios") && page.text.indexOf("tcf-locked-scenarios") < page.text.indexOf("Sign in with Google to continue your TCF preparation"), "order");
    check("each paid title is marked locked", (page.text.match(/>Locked</g) ?? []).length === paidScenarios.length, String((page.text.match(/>Locked</g) ?? []).length));
    check("no picker and no Random button", !page.text.includes("tcf-scenario-picker") && !page.text.includes("Random scenario"), "picker");
    check("the simulator page is marked not free, with the locked part named", /"isAccessibleForFree":false,"hasPart":\{"@type":"WebPageElement","isAccessibleForFree":false,"cssSelector":"\.lesson-locked"\}/.test(page.text) && !/"isAccessibleForFree":true/.test(page.text), "JSON-LD");
    check("the signed-out panel is the TCF sign-in", page.text.includes("Sign in to continue") && !page.text.includes("Unlock the full TCF preparation"), "panel");
  }
  for (const p of ["/tcf/nope", "/tcf/tache-2", "/tcf/speaking/tache-3/dialogues/nope", "/tcf/speaking/tache-2/dialogues/nope", "/tcf/speaking/tache-2/dialogues/__none__"]) {
    const r = await get(p);
    check("unknown path is a 404", r.status === 404, `${p} ${r.status}`);
  }
  const hub = await fetch(base + "/tcf", { redirect: "manual" });
  check("/tcf is a temporary redirect to /tcf/speaking", hub.status === 307 && hub.headers.get("location") === "/tcf/speaking", `${hub.status} ${hub.headers.get("location")}`);
  const sitemap = await get("/sitemap.xml");
  check("sitemap leaves the redirect out", !sitemap.text.includes("/tcf</loc>"), "/tcf");
  const unlisted = paths.filter((p) => !sitemap.text.includes(`${p}</loc>`));
  check("sitemap lists every page", unlisted.length === 0, unlisted.join(", "));
  // The header and home links come in batch 9.
  check("nothing links to /tcf yet", !/href="\/tcf/.test((await get("/")).text), "/");
}

const original = fs.readFileSync(KNOWN);
const restoreFile = () => fs.writeFileSync(KNOWN, original);
process.on("SIGINT", () => {
  restoreFile();
  process.exit(1);
});

let server = null;
let built = false;
try {
  knownPaths(LAUNCHED_ENV);
  built = true;
  console.log("Building the launched state…");
  build("build-launched", LAUNCHED_ENV);
  const port = await freePort();
  server = await startNext({ port, logFile: path.join(RUN_DIR, "server.log"), env: LAUNCHED_ENV });
  await checks(server.url);
  console.log("Scanning the launched build for paid text…");
  node("bundle-scans", [...FLAGS, "--test", "scripts/tcf-bundle.test.ts", "scripts/reading-bundle.test.ts", "scripts/dialogue-bundle.test.ts", "scripts/review-bundle.test.ts"], LAUNCHED_ENV);
  passed++;
} catch (error) {
  failures.push(error.message);
} finally {
  if (server) killTree(server.pid);
  restoreFile();
  if (built) {
    console.log("Building the default (hidden) state again…");
    try {
      build("build-default", DEFAULT_ENV);
    } catch (error) {
      failures.push(`${error.message}. .next still holds the launched build: run npm run build.`);
    }
  }
}

console.log(`\nTCF launched state: ${passed} passed, ${failures.length} failed.`);
for (const f of failures) console.log(`  ${f}`);
process.exit(failures.length ? 1 : 0);
