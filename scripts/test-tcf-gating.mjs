// The launched state of the TCF section (test:gating covers the hidden, default state). It builds the
// site with TCF_LAUNCH_TEST=1 (lib/tcf.ts), starts its own server, checks the /tcf pages and runs the
// bundle leak scans against that build, then puts lib/generated/known-paths.json back and builds the
// default state again, so .next is left as npm run build leaves it. Takes two builds.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { parseTcf, tcfPaths } from "../lib/tcf.ts";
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
  const markers = {
    "/tcf/speaking": ["Prepare for the TCF speaking test", "isn't affiliated with or endorsed by France Éducation international", 'href="/pricing"', `href="${T3}"`, `href="${T3}/simulator"`, 'href="/tcf/speaking/tache-2/simulator"'],
    [T3]: ["Tâche 3: giving your opinion", `href="${T3}/phrasebook"`, `href="${T3}/simulator"`],
    [`${T3}/phrasebook`]: free(content.phrase, 3).flatMap((p) => [p.fr, p.en]),
    [`${T3}/templates`]: free(content.template, 3).flatMap((t) => [t.title, ...t.frames.flatMap((f) => f.options.flat())]),
    [`${T3}/simulator`]: [...free(content.prompt, 3).map((p) => p.prompt.fr), "stays on this device"],
    [`${T3}/dialogues`]: free(content.dialogue, 3).map((d) => `href="${T3}/dialogues/${d.slug}"`),
    ...Object.fromEntries(free(content.dialogue, 3).map((d) => [`${T3}/dialogues/${d.slug}`, d.lines.map((l) => l.en)])),
    "/tcf/speaking/tache-2": ["Tâche 2: asking for information", 'href="/tcf/speaking/tache-2/phrasebook"', 'href="/tcf/speaking/tache-2/simulator"'],
    "/tcf/speaking/tache-2/simulator": [...free(content.scenario).flatMap((s) => [s.situation.fr, s.opening.fr, ...s.points.map((x) => x.fr)]), ...free(content.checklist).map((c) => c.text), "stays on this device"],
    "/tcf/speaking/tache-2/phrasebook": free(content.phrase).flatMap((p) => [p.fr, p.en]),
    "/tcf/speaking/tache-2/templates": free(content.template).flatMap((t) => [t.title, ...t.frames.flatMap((f) => f.options.flat())]),
    "/tcf/speaking/tache-2/dialogues": free(content.dialogue).map((d) => `href="/tcf/speaking/tache-2/dialogues/${d.slug}"`),
    ...Object.fromEntries(free(content.dialogue).map((d) => [`/tcf/speaking/tache-2/dialogues/${d.slug}`, d.lines.map((l) => l.en)])),
  };
  for (const p of paths) {
    const r = await get(p);
    check("page answers 200", r.status === 200, `${p} ${r.status}`);
    const missing = (markers[p] ?? [`no markers listed for ${p}`]).filter((m) => !r.text.includes(m));
    check("page shows its free content", missing.length === 0, `${p} missing: ${missing.slice(0, 3).join(" | ")}`);
    check("title names both tests", /<title>[^<]*TCF Canada and TCF tout public[^<]*<\/title>/.test(r.text), p);
    check("JSON-LD marks it free", /"isAccessibleForFree":true/.test(r.text), p);
    check("indexable", !/<meta name="robots" content="noindex/.test(r.text), p);
    check("RSC answers 200", (await get(p, { RSC: "1" })).status === 200, p);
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
