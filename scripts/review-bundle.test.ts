// Paid review card text (B1 to C2) must never be in client JavaScript or a public static file
// (docs/plans/review.md, section 4). Walks the client build output (.next/static) and public/, and
// fails if any paid card's French or English appears in it.
// Run: npm run test:review   (after npm run build)
//
// A string is "in" a file when it's a whole string literal there (minified code keeps card text as
// literals, JSON inside a literal included) or, in a non-code file, a whole-word match in its text.
// A card leaks when its French is in a file and is two or more words, when its English is and is
// three or more words, or when both its French and its (different) English are. Shorter strings
// alone aren't evidence: "online", "or", "if", "large" and "an account" are everyday code, CSS and
// English. Text that is also a free card's text is skipped: it's public by
// design (A1 and A2 vocab is on their pages). public/conjugation is skipped (public verb tables, owner's
// decision in docs/plans/conjugation.md) and held to the verb-table format instead.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, test } from "node:test";
import type { ReviewCard } from "../lib/review-catalogue.ts";
import { conjugationFormatErrors } from "./conjugation-format.ts";
import { findLeaks, isPhrase, isScanExempt, SCAN_EXEMPT_DIRS, type Needle } from "./leak-scan.ts";
import { SAMPLE_LESSONS } from "../lib/free-levels.ts";

const root = process.cwd();
const read = (f: string) => JSON.parse(fs.readFileSync(path.join(root, "lib", "generated", f), "utf8")) as { cards: ReviewCard[] };

export type { Needle } from "./leak-scan.ts";
export { findLeaks, stringLiterals } from "./leak-scan.ts";

/** A card with an entry from a free sample lesson (Prompt 132): its text is on that lesson's public page. */
export const fromSampleLesson = (c: ReviewCard) => c.vocabIds.some((v) => SAMPLE_LESSONS.some((id) => v.startsWith(`${id}-v`)));

/**
 * Each paid card's French and English, with null for text that is also free card text or the text of
 * a card from a sample lesson (public by design, like A1 and A2 vocab). Every other paid card is checked.
 */
export function paidNeedles(paid: ReviewCard[], free: ReviewCard[]): Needle[] {
  const publicText = new Set([...free, ...paid.filter(fromSampleLesson)].flatMap((c) => [c.fr, c.en]));
  return paid.map((c) => ({ id: c.id, fr: publicText.has(c.fr) ? null : c.fr, en: publicText.has(c.en) ? null : c.en }));
}

describe("paid review card text in the client build", () => {
  const paid = read("review-cards-paid.json").cards;
  const free = read("review-cards-free.json").cards;
  const needles = paidNeedles(paid, free);

  test("the detector finds a planted leak and ignores free text", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "review-bundle-"));
    // Two paid phrases with accents, and a paid card whose two sides are single words.
    const [a, b] = needles.filter((n) => n.fr && isPhrase(n.fr) && /[^\x00-\x7f]/.test(n.fr) && n.en && !isPhrase(n.en));
    const w = needles.find((n) => n.fr && n.en && !isPhrase(n.fr) && !isPhrase(n.en) && n.fr !== n.en)!;
    const asciiEscaped = (s: string) => JSON.stringify(s).replace(/[^\x00-\x7f]/g, (ch) => `\\u${ch.charCodeAt(0).toString(16).padStart(4, "0")}`);
    fs.writeFileSync(path.join(dir, "chunk-1.js"), `var x=JSON.parse(${JSON.stringify(JSON.stringify({ fr: a.fr }))});`);
    fs.writeFileSync(path.join(dir, "chunk-2.js"), `e.jsx("p",{children:${asciiEscaped(b.fr!)}})`);
    fs.writeFileSync(path.join(dir, "chunk-3.js"), `e.jsx("p",{children:${JSON.stringify(free[0].fr)}}),f=${JSON.stringify(w.fr)}`);
    fs.writeFileSync(path.join(dir, "chunk-4.js"), `var c={a:${JSON.stringify(w.fr)},b:'${w.en!.replace(/'/g, "\\'")}'}`);
    fs.writeFileSync(path.join(dir, "note.txt"), `Words: ${b.fr}.`);
    const leaks = findLeaks([dir], needles).map((l) => l.replace(/^.*[\\/]/, ""));
    assert.deepEqual(
      leaks.sort(),
      [`chunk-1.js: ${a.id} fr`, `chunk-2.js: ${b.id} fr`, `chunk-4.js: ${w.id} fr+en`, `note.txt: ${b.id} fr`].sort(),
      "a phrase alone is a leak, a single word only with its other side, and free text never",
    );
  });

  test("sample lesson cards are public; every other paid card is still checked", () => {
    const sample = paid.filter(fromSampleLesson);
    assert.deepEqual([...new Set(sample.map((c) => c.level))].sort(), ["B1", "B2", "C1", "C2"], "cards from all four sample lessons");
    const byId = new Map(needles.map((n) => [n.id, n]));
    for (const c of sample) assert.deepEqual([byId.get(c.id)!.fr, byId.get(c.id)!.en], [null, null], c.id);
    const others = paid.filter((c) => !fromSampleLesson(c));
    const checked = others.filter((c) => byId.get(c.id)!.fr || byId.get(c.id)!.en).length;
    assert.ok(checked > 0.95 * others.length, `checking ${checked} of ${others.length} other paid cards`);
  });

  test("the scan skips only public/conjugation, and that folder holds only conjugation tables", () => {
    assert.deepEqual(SCAN_EXEMPT_DIRS, [path.join(root, "public", "conjugation")]);
    assert.ok(isScanExempt(path.join(root, "public", "conjugation", "verbs", "aller.json")));
    for (const p of ["public/conjugation-extra/a.json", "public/a.json", ".next/static/conjugation/a.js"]) assert.ok(!isScanExempt(path.join(root, p)), p);
    assert.deepEqual(conjugationFormatErrors(), []);
  });

  test("no paid card's French or English is in .next/static or public/", () => {
    const staticDir = path.join(root, ".next", "static");
    assert.ok(fs.existsSync(staticDir), "no client build output: run npm run build first");
    const checked = needles.filter((n) => n.fr || n.en).length;
    assert.ok(checked > 0.95 * paid.length, `checking ${checked} of ${paid.length} paid cards`);
    const leaks = findLeaks([staticDir, path.join(root, "public")], needles);
    assert.deepEqual(leaks.slice(0, 20), [], `${leaks.length} paid card(s) found in client or public files`);
  });
});
