// Paid dialogue lines, questions and vocab never reach client JavaScript or a public file: the
// build-output half of the proof, like scripts/reading-bundle.test.ts.
// Run: npm run test:reading   (after npm run build)
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, test } from "node:test";
import { parseDialogue, PREVIEW_LINES, readDialogueSources, type Dialogue } from "../lib/dialogues.ts";
import { findLeaks, isShortEntry, type Needle } from "./leak-scan.ts";

const root = process.cwd();
const FIXTURE = path.join(root, "scripts", "fixtures", "dialogues");

/** Free review card text is public, so a vocab entry found there isn't a leak. */
function freeVocab(): string[] {
  const file = path.join(root, "lib", "generated", "review-cards-free.json");
  return (JSON.parse(fs.readFileSync(file, "utf8")) as { cards: { fr: string }[] }).cards.map((c) => c.fr.toLowerCase());
}

/** The private text of every paid dialogue in `dir`: lines after the preview, prompts and vocab. */
function premiumNeedles(dir?: string): Needle[] {
  const all = readDialogueSources(dir).map((s) => parseDialogue(s).dialogue).filter((d): d is Dialogue => !!d);
  const long = (s: string) => s.split(/\s+/).length >= 5;
  const publicText = new Set(all.flatMap((d) => (d.meta.access === "free" ? d.lines : d.lines.slice(0, PREVIEW_LINES)).map((l) => l.fr)));
  const vocab = freeVocab();
  return all
    .filter((d) => d.meta.access === "premium")
    .flatMap((d) => [
      ...d.lines.slice(PREVIEW_LINES).filter((l) => long(l.fr) && !publicText.has(l.fr)).map((l, i) => ({ id: `${d.meta.id} line ${i + 1}`, fr: l.fr, en: null })),
      ...d.questions.filter((q) => long(q.prompt)).map((q) => ({ id: q.id, fr: q.prompt, en: null })),
      ...d.vocab.filter((v) => !vocab.some((x) => x.includes(v.fr.toLowerCase()))).map((v) => ({ id: v.id, fr: v.fr, en: v.en, ...(isShortEntry(v.fr) ? { list: d.meta.id } : {}) })),
    ]);
}

/** Prerendered pages and their payloads under .next/server (not server code). */
function prerenderedDirs(): string[] {
  const out: string[] = [];
  const walk = (d: string) => {
    if (!fs.existsSync(d)) return;
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.(html|rsc|body|meta|segment)$/.test(e.name) || p.includes(`${path.sep}__next.`)) out.push(path.dirname(p));
    }
  };
  walk(path.join(root, ".next", "server", "app"));
  return [...new Set(out)];
}

describe("paid dialogue text in the build", () => {
  const fixtureNeedles = premiumNeedles(FIXTURE);

  test("the needles come from the paid fixture only, and the detector finds a planted line", () => {
    assert.ok(fixtureNeedles.length >= 25, `${fixtureNeedles.length} needles`);
    assert.ok(!fixtureNeedles.some((n) => n.fr?.includes("castor")), "the free dialogue is public by design");
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dialogue-bundle-"));
    const line = fixtureNeedles[0];
    fs.writeFileSync(path.join(dir, "chunk.js"), `e.jsx("p",{children:${JSON.stringify(line.fr)}})`);
    assert.equal(findLeaks([dir], fixtureNeedles).length, 1);
  });

  test("no paid dialogue text in .next/static, public/ or any prerendered page", () => {
    const site = premiumNeedles();
    const staticDir = path.join(root, ".next", "static");
    if (!fs.existsSync(staticDir)) {
      assert.equal(site.length, 0, "paid dialogues exist: run npm run build first");
      return;
    }
    const leaks = findLeaks([staticDir, path.join(root, "public"), ...prerenderedDirs()], [...site, ...fixtureNeedles]);
    assert.deepEqual(leaks.slice(0, 20), [], `${leaks.length} paid dialogue string(s) found`);
    console.log(`  scanned for ${site.length} site needles and ${fixtureNeedles.length} fixture needles`);
  });
});
