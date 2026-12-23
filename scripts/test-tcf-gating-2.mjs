// The hidden state against the previous commit (Prompt 185, split out of test:tcf-gating). Builds the working
// tree with TCF_LAUNCHED set to false (the switch is true by default since the launch on 23 December 2026) and
// a copy of git HEAD, also set to false, starts both, and compares 21 pages:
//   1. the visible text after the page has fully loaded (load event, then until the text stops changing), read in
//      Chromium with Playwright (document.body.innerText, whitespace collapsed, founder countdown masked);
//   2. the RSC data, with build ids, dpl, nowMs, asset and OG hashes, module ids and the countdown masked.
// Raw HTML isn't compared: streaming placeholders (template P:, hidden S: blocks) vary with timing. The privacy
// page's "Last updated" date is masked (it changed at launch). At the end (and on Ctrl+C) lib/tcf-launch.ts is
// true again and lib/generated/known-paths.json is as it was, and the working tree is built again, so that .next
// is left as npm run build leaves it. Stops and reports if Playwright's browser isn't available.
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { freePort, killTree, runDir, startNext } from "./server-control.mjs";

const ROOT = process.cwd();
const RUN_DIR = runDir("tcf-gating-2");
const LAUNCH_FILE = path.join(ROOT, "lib", "tcf-launch.ts");
const KNOWN = path.join(ROOT, "lib", "generated", "known-paths.json");
const FLAGS = ["--experimental-strip-types", "--disable-warning=ExperimentalWarning", "--disable-warning=MODULE_TYPELESS_PACKAGE_JSON"];
const HIDDEN_LINE = "export const TCF_LAUNCHED = false;\n";
const ENV = { ...process.env };
delete ENV.TCF_LAUNCH_TEST;
const PAGES = ["/", "/pricing", "/privacy", "/lessons", "/lessons/a1", "/lessons/a2", "/lessons/b1", "/lessons/b2", "/lessons/c1", "/lessons/c2", "/lessons/c1/exam-oral-presentation", "/lessons/c1/exam-written-tasks", "/reading", "/conjugation", "/practice", "/review", "/progress", "/tenses", "/mistakes", "/placement", "/terms"];
const NEXT = path.join("node_modules", "next", "dist", "bin", "next");

let playwright;
try {
  playwright = await import("playwright");
  const exe = playwright.chromium.executablePath();
  if (!fs.existsSync(exe)) throw new Error(`browser not installed at ${exe}`);
} catch (error) {
  console.error(`Playwright isn't available: ${error.message}`);
  process.exit(1);
}

function runIn(cwd, name, command, args) {
  const log = path.join(RUN_DIR, `${name}.log`);
  const fd = fs.openSync(log, "a");
  const { status } = spawnSync(command, args, { cwd, env: ENV, stdio: ["ignore", fd, fd] });
  fs.closeSync(fd);
  if (status !== 0) throw new Error(`${name} failed (exit ${status}); see ${path.relative(ROOT, log)}`);
}

/** Masks what moves between two builds of the same source. */
const maskRsc = (t) =>
  t
    .replace(/\bI\[\d+,/g, "I[N,")
    .replace(/\/_next\/static\/[^"'\s\\)]*/g, "/_next/static/X")
    .replace(/"b":"[^"]*"/g, '"b":"X"')
    .replace(/\\?"buildId\\?":\\?"[^"\\]*\\?"/g, "BID")
    .replace(/dpl=[^"&\s]*/g, "")
    .replace(/(data-testid="founder-time-left">)[^<]*/g, "$1T")
    .replace(/Last updated: \d{1,2} [A-Z][a-z]+ \d{4}/g, "Last updated: D")
    .replace(/opengraph-image\?[0-9a-f]+/g, "opengraph-image?H")
    .replace(/"nowMs\\?":\d+/g, '"nowMs":0')
    .replace(/\b1[67]\d{11}\b/g, "TS");

/** The visible text of each page and its RSC data, from the server at `base`. */
async function snapshot(base) {
  const out = {};
  const browser = await playwright.chromium.launch();
  try {
    const context = await browser.newContext();
    for (const p of PAGES) {
      const rsc = await fetch(base + p, { headers: { RSC: "1" }, redirect: "manual" });
      out[`${p} [rsc]`] = `${rsc.status}\n${maskRsc(await rsc.text())}`;
      const page = await context.newPage();
      // "Fully loaded": the load event, then the text read again every 400 ms until it stops changing (streamed
      // parts and hydration have landed). Not networkidle: one request on most pages stays open for 30 s.
      const res = await page.goto(base + p, { waitUntil: "load", timeout: 60_000 });
      const read = () =>
        page.evaluate(() => {
          for (const el of document.querySelectorAll('[data-testid="founder-time-left"]')) el.textContent = "T";
          return document.body.innerText.replace(/\s+/g, " ").replace(/Last updated: \d{1,2} [A-Z][a-z]+ \d{4}/g, "Last updated: D").trim();
        });
      let text = await read();
      for (let i = 0, same = 0; i < 40 && same < 3; i++) {
        await page.waitForTimeout(400);
        const next = await read();
        same = next === text ? same + 1 : 0;
        text = next;
      }
      out[`${p} [text]`] = `${res?.status()}\n${text}`;
      await page.close();
    }
    const sm = await fetch(base + "/sitemap.xml");
    out.sitemapLocs = [...(await sm.text()).matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => m[1]).join("\n");
  } finally {
    await browser.close();
  }
  return out;
}

/** Removes the baseline folder, taking the node_modules junction out first so that nothing can follow it. */
function removeBaseline(dir) {
  const link = path.join(dir, "node_modules");
  try {
    if (fs.lstatSync(link).isSymbolicLink()) fs.rmdirSync(link);
    else return;
  } catch (error) {
    if (error.code !== "ENOENT") return;
  }
  fs.rmSync(dir, { recursive: true, force: true });
}

const failures = [];
let passed = 0;
const check = (name, ok, detail = "") => {
  if (ok) passed++;
  else failures.push(`${name}: ${detail}`);
};

const launchNow = fs.readFileSync(LAUNCH_FILE, "utf8");
if (!/^export const TCF_LAUNCHED = true;\s*$/.test(launchNow)) {
  console.error("lib/tcf-launch.ts must be the one line `export const TCF_LAUNCHED = true;` before this test runs (it sets it to false and puts it back).");
  process.exit(1);
}
const knownNow = fs.readFileSync(KNOWN);
/** Puts the switch back to true and known-paths.json back as it was. */
const restoreFile = () => {
  fs.writeFileSync(KNOWN, knownNow);
  fs.writeFileSync(LAUNCH_FILE, launchNow);
};
process.on("SIGINT", () => {
  restoreFile();
  process.exit(1);
});
process.on("exit", restoreFile);

const head = spawnSync("git", ["rev-parse", "--short", "HEAD"], { cwd: ROOT, encoding: "utf8" }).stdout.trim();
const dir = path.join(ROOT, "test-output", `tcf-baseline-${head}`);
let current = null;
let baseline = null;
try {
  console.log("Building the working tree (switch false)…");
  fs.writeFileSync(LAUNCH_FILE, HIDDEN_LINE);
  runIn(ROOT, "known-paths-current", process.execPath, [...FLAGS, "scripts/build-known-paths.ts"]);
  runIn(ROOT, "build-current", process.execPath, [NEXT, "build"]);
  console.log(`Building the baseline (git ${head})…`);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const tar = path.join(path.dirname(dir), `tcf-baseline-${head}.tar`);
  runIn(ROOT, "baseline-archive", "git", ["archive", "--format=tar", "-o", tar, "HEAD"]);
  // A relative name: GNU tar reads "C:" in an absolute Windows path as a remote host.
  runIn(dir, "baseline-extract", "tar", ["-xf", `../${path.basename(tar)}`]);
  fs.rmSync(tar, { force: true });
  fs.symlinkSync(path.join(ROOT, "node_modules"), path.join(dir, "node_modules"), "junction");
  for (const f of fs.readdirSync(ROOT)) if (f.startsWith(".env")) fs.copyFileSync(path.join(ROOT, f), path.join(dir, f));
  // The baseline is the hidden state too, whatever HEAD's switch says.
  fs.writeFileSync(path.join(dir, "lib", "tcf-launch.ts"), HIDDEN_LINE);
  runIn(dir, "baseline-known-paths", process.execPath, [...FLAGS, "scripts/build-known-paths.ts"]);
  runIn(dir, "baseline-build", process.execPath, [NEXT, "build"]);

  // Baseline first, on its own server, then the working tree.
  const port = await freePort();
  const log = fs.openSync(path.join(RUN_DIR, "server-baseline.log"), "a");
  const child = spawn(process.execPath, [NEXT, "start", "-p", String(port)], { cwd: dir, env: ENV, stdio: ["ignore", log, log] });
  child.unref();
  try {
    const base = `http://localhost:${port}`;
    for (let i = 0; i < 300; i++) {
      try {
        const r = await fetch(base + "/");
        await r.arrayBuffer();
        if (r.status === 200) break;
      } catch {}
      await new Promise((r) => setTimeout(r, 200));
    }
    baseline = await snapshot(base);
  } finally {
    killTree(child.pid);
    await new Promise((r) => setTimeout(r, 500));
  }
  current = await startNext({ port: await freePort(), logFile: path.join(RUN_DIR, "server-current.log"), env: ENV });
  const now = await snapshot(current.url);
  for (const p of PAGES) {
    for (const v of ["text", "rsc"]) {
      const a = now[`${p} [${v}]`];
      const b = baseline[`${p} [${v}]`];
      let i = 0;
      while (i < a.length && a[i] === b[i]) i++;
      check(`${p} [${v}] is the same as the previous commit's build`, a === b, `first difference at ${i}: now "${a.slice(Math.max(0, i - 40), i + 60)}" / was "${b.slice(Math.max(0, i - 40), i + 60)}"`);
    }
  }
  check("the sitemap lists the same URLs as the previous commit's build", now.sitemapLocs === baseline.sitemapLocs, "sitemap");
} catch (error) {
  failures.push(error.message);
} finally {
  if (current) killTree(current.pid);
  removeBaseline(dir);
  restoreFile();
  console.log("Building the working tree again (switch true)…");
  try {
    runIn(ROOT, "build-default", process.execPath, [NEXT, "build"]);
  } catch (error) {
    failures.push(`${error.message}. .next may still hold the hidden build: run npm run build.`);
  }
}

console.log(`\nTCF hidden state against the previous commit (${head}): ${passed} passed, ${failures.length} failed.`);
for (const f of failures) console.log(`  ${f}`);
process.exit(failures.length ? 1 : 0);
