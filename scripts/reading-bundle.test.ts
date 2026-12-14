// Premium reading text, questions and glossary never reach client JavaScript or a public file
// (docs/plans/reading.md, section 3): the build-output half of the proof.
// Run: npm run test:reading   (after npm run build)
//
// Scans .next/static (client JavaScript and CSS), public/, and every prerendered page in .next/server
// (HTML, RSC payloads and their metadata) for each premium text's sentences, question prompts and
// glossary words, using the same detector as paid review card text (scripts/leak-scan.ts).
// The needles come from content/reading (every level since rollout step 3) and from the premium fixture,
// which must never be built into the site either. public/conjugation is skipped (public verb tables,
// docs/plans/conjugation.md) and held to the verb-table format by scripts/conjugation-format.ts.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, test } from "node:test";
import { INSTRUCTIONS, parseReading, READING_DIR, readReadingSources, type Reading } from "../lib/reading.ts";
import { conjugationFormatErrors } from "./conjugation-format.ts";
import { findLeaks, isShortEntry, SCAN_EXEMPT_DIRS, type Needle } from "./leak-scan.ts";

const root = process.cwd();
const FIXTURE = path.join(root, "scripts", "fixtures", "reading");

/** Free review card text (A1 and A2 vocab, on their public pages): a glossary word found there is public. */
function freeVocab(): string[] {
  const file = path.join(root, "lib", "generated", "review-cards-free.json");
  const cards = (JSON.parse(fs.readFileSync(file, "utf8")) as { cards: { fr: string; en: string }[] }).cards;
  return cards.flatMap((c) => [c.fr.toLowerCase(), c.en.toLowerCase()]);
}

/**
 * The private text of every premium reading in `dir`: sentences of 5+ words, prompts, and glossary
 * words that aren't already public (a glossary word that's also free lesson vocab, such as
 * "la natation" inside "faire de la natation", or a word of a free text or of /tenses, such as "le trajet", is
 * ordinary vocabulary, not the premium text).
 */
export function premiumNeedles(dir: string): Needle[] {
  const readings = readReadingSources(dir).map((s) => parseReading(s).reading).filter((r): r is Reading => !!r);
  const free = readings.filter((r) => r.meta.access === "free");
  const publicText = new Set(free.flatMap((r) => r.paragraphs.flatMap(sentences)));
  // The free tense reference at /tenses (Prompt 102) is public too: its examples use ordinary words such as "le poste".
  const tenses = fs.readFileSync(path.join(root, "content", "tenses", "tenses.json"), "utf8");
  const freeWords = [...free.map((r) => r.paragraphs.join(" ")), tenses].join("\n").toLowerCase();
  const vocab = freeVocab();
  // A glossary entry is public when it's free lesson vocab, or when its word (without the article) is in a free text.
  const bare = (s: string) => s.toLowerCase().replace(/^(?:(?:une|un|les|le|la|des|du|de)\s+|l')/, "");
  const isPublicWord = (s: string) => vocab.some((v) => v.includes(s.toLowerCase())) || freeWords.includes(bare(s));
  return readings
    .filter((r) => r.meta.access === "premium")
    .flatMap((r) => [
      ...r.paragraphs.flatMap(sentences).filter((s) => !publicText.has(s) && s.split(/\s+/).length >= 5).map((s, i) => ({ id: `${r.meta.id} §s${i + 1}`, fr: s, en: null })),
      ...r.questions.map((q) => ({ id: q.id, fr: stripInstruction(q.prompt), en: null })).filter((n) => n.fr.split(/\s+/).length >= 3),
      ...r.glossary.filter((g) => !isPublicWord(g.fr) && !isPublicWord(g.en)).map((g) => ({ id: g.id, fr: g.fr, en: g.en, ...(isShortEntry(g.fr) ? { list: r.meta.id } : {}) })),
    ]);
}

const sentences = (p: string) => p.split(/(?<=[.!?…])\s+/).map((s) => s.trim()).filter(Boolean);
const stripInstruction = (prompt: string) => {
  const ins = INSTRUCTIONS.find((i) => prompt.startsWith(i));
  return (ins ? prompt.slice(ins.length) : prompt).replace(/_{3}/g, "").trim();
};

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

describe("premium reading text in the build", () => {
  const fixtureNeedles = premiumNeedles(FIXTURE);

  test("the needles: the premium fixture's sentences, prompts and glossary; nothing from the free fixture", () => {
    assert.ok(fixtureNeedles.length >= 15, `${fixtureNeedles.length} needles`);
    assert.ok(fixtureNeedles.some((n) => n.fr === "Le bonnet de bain est obligatoire pour tout le monde."));
    assert.ok(fixtureNeedles.some((n) => n.fr === "le bonnet de bain" && n.en === "a swimming cap"));
    assert.ok(!fixtureNeedles.some((n) => /Léa|Clara/.test(n.fr ?? "")), "the free text is public by design");
  });

  test("the detector finds premium text planted in client code and in a prerendered page", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "reading-bundle-"));
    const sentence = fixtureNeedles.find((n) => n.fr === "Le bonnet de bain est obligatoire pour tout le monde.")!;
    const prompt = fixtureNeedles.find((n) => n.id === "reading-a1-la-piscine-du-quartier-ex004")!;
    fs.writeFileSync(path.join(dir, "chunk.js"), `e.jsx("p",{children:${JSON.stringify(sentence.fr)}})`);
    fs.writeFileSync(path.join(dir, "page.html"), `<p>${prompt.fr}</p>`);
    fs.writeFileSync(path.join(dir, "free.html"), "<p>Salut Tom ! C'est Léa. Je suis dans le train pour Lyon.</p>");
    const leaks = findLeaks([dir], fixtureNeedles).map((l) => l.replace(/^.*[\\/]/, ""));
    assert.deepEqual(leaks.sort(), [`chunk.js: ${sentence.id} fr`, `page.html: ${prompt.id} fr`].sort());
  });

  test("a short glossary entry alone isn't a leak; the glossary list, a long entry and a sentence are", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "reading-bundle-"));
    const short = (n: number, fr: string, en: string): Needle => ({ id: `t-g00${n}`, fr, en, list: "t" });
    const needles: Needle[] = [
      short(1, "la directrice", "the head teacher (a woman)"),
      short(2, "le couloir", "the lane"),
      short(3, "le plongeoir", "the diving board"),
      { id: "t-g004", fr: "le bonnet de bain", en: "a swimming cap" },
      { id: "t §s1", fr: "La directrice ferme la piscine à midi.", en: null },
    ];
    const scan = (text: string) => {
      fs.writeFileSync(path.join(dir, "page.html"), text);
      return findLeaks([dir], needles).map((l) => l.replace(/^.*page\.html: /, ""));
    };
    assert.ok(isShortEntry("l'eau") && isShortEntry("la salle d'attente") && !isShortEntry("le bonnet de bain"));
    assert.deepEqual(scan("<p>la directrice</p>"), []);
    assert.deepEqual(scan("<p>la directrice</p><p>the head teacher (a woman)</p><p>le couloir</p><p>the lane</p>"), []);
    const list = "<dl><dt>la directrice</dt><dd>the head teacher (a woman)</dd><dt>le couloir</dt><dd>the lane</dd><dt>le plongeoir</dt><dd>the diving board</dd></dl>";
    assert.deepEqual(scan(list), ["t-g001 fr+en (glossary list)", "t-g002 fr+en (glossary list)", "t-g003 fr+en (glossary list)"]);
    assert.deepEqual(scan("<p>le bonnet de bain</p>"), ["t-g004 fr"]);
    assert.deepEqual(scan("<p>La directrice ferme la piscine à midi.</p>"), ["t §s1 fr"]);
  });

  test("the scan skips only public/conjugation, and that folder holds only conjugation tables", () => {
    assert.deepEqual(SCAN_EXEMPT_DIRS, [path.join(root, "public", "conjugation")]);
    assert.deepEqual(conjugationFormatErrors(), []);
  });

  test("no premium reading text in .next/static, public/ or any prerendered page", () => {
    const site = premiumNeedles(READING_DIR);
    const staticDir = path.join(root, ".next", "static");
    if (!fs.existsSync(staticDir)) {
      // Without a build there is nothing to scan; with premium texts on the site, a build is required.
      assert.equal(site.length, 0, "premium texts exist: run npm run build first");
      return;
    }
    const leaks = findLeaks([staticDir, path.join(root, "public"), ...prerenderedDirs()], [...site, ...fixtureNeedles]);
    assert.deepEqual(leaks.slice(0, 20), [], `${leaks.length} premium reading string(s) found in client, public or prerendered files`);
    console.log(`  scanned for ${site.length} site needles (premium texts: ${new Set(site.map((n) => n.id.split(" ")[0].replace(/-(ex|g)\d+$/, ""))).size}) and ${fixtureNeedles.length} fixture needles`);
  });
});
