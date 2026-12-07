// The reading section, step 1 (docs/plans/reading.md): the format and validation, the progress
// index and the progress action, and the gate. Uses the two fixtures in scripts/fixtures/reading
// (one free, one premium), never site content. Run: npm run test:reading
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, test } from "node:test";
import { validateSyncPayload, type ProgressIndexData } from "../lib/progress-validate.ts";
import { expectedAccess, frenchPhoneNumbers, isFictionPhoneNumber, listReadings, loadReadingFull, TEXTS_PER_LEVEL, wordRange, type ReadingAccess } from "../lib/reading.ts";
import { decideReadingAccess, grantFreeReading, type ReadingGateDeps } from "../lib/reading-gate.ts";
import { progressIndexText } from "./build-progress-index.ts";
import { publishedReadingIdsText } from "./build-reading-ids.ts";
import { bannedWordsIn, validateReadings, type ReadingValidationOptions } from "./validate-reading.ts";

const fixture = path.join(process.cwd(), "scripts", "fixtures", "reading");
const published = path.join(fixture, "published-ids.json");
const FREE_ID = "reading-a1-un-message-de-lea";
const PREMIUM_ID = "reading-a1-la-piscine-du-quartier";
const FREE_FILE = path.join("a1", "un-message-de-lea.mdx");
const PREMIUM_FILE = path.join("a1", "la-piscine-du-quartier.mdx");
const all = { publishedFile: published, expectedTotals: { readings: 2, questions: 12 } } satisfies ReadingValidationOptions;

/** A throwaway copy of the fixtures, with `edit` applied to one file's text. */
function changed(file: string, edit: (text: string) => string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "reading-"));
  fs.cpSync(fixture, dir, { recursive: true });
  const target = path.join(dir, file);
  const before = fs.readFileSync(target, "utf8");
  const after = edit(before);
  assert.notEqual(after, before, "the edit must change the fixture");
  fs.writeFileSync(target, after);
  return dir;
}
const errorsFor = (dir: string, options: ReadingValidationOptions = {}) => validateReadings(dir, { publishedFile: path.join(dir, "published-ids.json"), ...options }).errors;
const expectError = (dir: string, re: RegExp, options?: ReadingValidationOptions) => {
  const errors = errorsFor(dir, options);
  assert.ok(errors.some((e) => re.test(e)), `expected an error matching ${re}, got:\n${errors.join("\n")}`);
};

describe("reading format and validation", () => {
  test("the two fixtures (one free, one premium) pass every check, with no warning", () => {
    const r = validateReadings(fixture, all);
    assert.deepEqual(r.errors, []);
    assert.deepEqual(r.warnings, []);
    assert.deepEqual(r.totals, { readings: 2, questions: 12 });
    assert.deepEqual(r.readings.map((x) => [x.meta.id, x.meta.access, x.meta.words, x.paragraphs.length]), [
      [PREMIUM_ID, "premium", 146, 6],
      [FREE_ID, "free", 142, 6],
    ]);
  });

  test("word count: the frontmatter must equal the count, within ±15% of the level's target", () => {
    expectError(changed(FREE_FILE, (t) => t.replace("words: 142", "words: 150")), /"words" is 150, but the text has 142 words/);
    assert.deepEqual(wordRange("A1"), { min: 128, max: 172 });
    assert.deepEqual(wordRange("C2"), { min: 723, max: 977 });
    const short = changed(FREE_FILE, (t) => t.replace("words: 142", "words: 120").replace(/\nSamedi après-midi[^\n]*\n/, "\n"));
    expectError(short, /\d+ words; A1 text 1 needs 128 to 172/);
    // The free texts added after the first ones (A1 and A2 texts 5 to 9, B1 and B2 texts 3 to 7) target 250 words; the others keep the level's target.
    assert.deepEqual(wordRange("A1", 1), { min: 128, max: 172 });
    assert.deepEqual(wordRange("A1", 5), { min: 213, max: 287 });
    assert.deepEqual(wordRange("A1", 9), { min: 213, max: 287 });
    assert.deepEqual(wordRange("A1", 10), { min: 128, max: 172 });
    assert.deepEqual(wordRange("A2", 7), { min: 213, max: 287 });
    assert.deepEqual(wordRange("B1", 2), { min: 340, max: 459 });
    assert.deepEqual(wordRange("B1", 3), { min: 213, max: 287 });
    assert.deepEqual(wordRange("B2", 7), { min: 213, max: 287 });
    assert.deepEqual(wordRange("B2", 8), { min: 468, max: 632 });
    expectError(changed(FREE_FILE, (t) => t.replace("order: 1\n", "order: 5\n")), /142 words; A1 text 5 needs 213 to 287/);
  });

  test("exactly 6 questions, with ids <id>-ex001 to -ex006 in order", () => {
    const five = changed(FREE_FILE, (t) => t.replace(/  - id: "reading-a1-un-message-de-lea-ex006"[\s\S]*?(?=glossary:)/, ""));
    expectError(five, /5 questions; every text has exactly 6/);
    expectError(changed(FREE_FILE, (t) => t.replace('"reading-a1-un-message-de-lea-ex002"', '"reading-a1-un-message-de-lea-ex009"')), /question 2 has id "reading-a1-un-message-de-lea-ex009", expected "reading-a1-un-message-de-lea-ex002"/);
  });

  test("questions and explanations are in French, with the paragraph named", () => {
    expectError(changed(FREE_FILE, (t) => t.replace("Choisissez la bonne réponse. Où va Léa ?", "Choose the right answer. Où va Léa ?")), /must start with a French instruction/);
    expectError(changed(FREE_FILE, (t) => t.replace("Où va Léa ?", "Where is the train going ?")), /the prompt has the English word "is"/);
    expectError(changed(FREE_FILE, (t) => t.replace('explanation: "§1 : « Je suis dans le train pour Lyon. »"', 'explanation: "She says it in the first part."')), /must name the paragraph/);
    expectError(changed(FREE_FILE, (t) => t.replace('options: ["À Paris", "À Lyon", "À Marseille"]', 'options: ["À Paris", "À Lyon", "The sea"]')), /the option has the English word "the"/i);
  });

  test("every answer's evidence is in the text word for word, in its paragraph", () => {
    expectError(changed(FREE_FILE, (t) => t.replace('evidence: "Elle est infirmière."', 'evidence: "Elle est médecin."')), /the evidence isn't in paragraph 4 word for word/);
    expectError(changed(FREE_FILE, (t) => t.replace(/paragraph: 4\n    evidence: "Elle est infirmière\."/, 'paragraph: 2\n    evidence: "Elle est infirmière."')), /isn't in paragraph 2 word for word \(it's in another paragraph\)/);
    expectError(changed(FREE_FILE, (t) => t.replace(/    paragraph: 5\n    evidence: "Dimanche[^\n]*\n/, "")), /needs "evidence".*and "paragraph"/);
    expectError(changed(FREE_FILE, (t) => t.replace('answers: ["On ne sait pas"]\n    explanation', 'answers: ["On ne sait pas"]\n    evidence: "Salut Tom"\n    explanation')), /an "On ne sait pas" answer has no evidence/);
  });

  test("Vrai / Faux / On ne sait pas: the options exactly as fixed; the mix of question kinds", () => {
    expectError(changed(FREE_FILE, (t) => t.replace('options: ["Vrai", "Faux", "On ne sait pas"]\n    answers: ["Vrai"]', 'options: ["Faux", "Vrai", "On ne sait pas"]\n    answers: ["Vrai"]')), /options exactly \["Vrai","Faux","On ne sait pas"\]/);
    const noFill = changed(FREE_FILE, (t) =>
      t.replace(/  - id: "reading-a1-un-message-de-lea-ex005"[\s\S]*?(?=  - id: "reading-a1-un-message-de-lea-ex006")/, `  - id: "reading-a1-un-message-de-lea-ex005"
    type: "multiple-choice"
    prompt: "Choisissez la bonne réponse. Quel est le métier de Clara ?"
    options: ["infirmière", "professeur", "cuisinière"]
    answers: ["infirmière"]
    paragraph: 4
    evidence: "Elle est infirmière."
    explanation: "§4 : « Elle est infirmière. »"
`).replace(/  - id: "reading-a1-un-message-de-lea-ex006"[\s\S]*?(?=glossary:)/, `  - id: "reading-a1-un-message-de-lea-ex006"
    type: "multiple-choice"
    prompt: "Choisissez la bonne réponse. Quel jour Léa rentre-t-elle à Paris ?"
    options: ["samedi", "dimanche", "lundi"]
    answers: ["dimanche"]
    paragraph: 5
    evidence: "Dimanche, je prends le train de six heures pour rentrer à Paris."
    explanation: "§5 : « Dimanche, je prends le train de six heures pour rentrer à Paris. »"
`),
    );
    expectError(noFill, /at least one Vrai \/ Faux \/ On ne sait pas, one other multiple-choice and one fill-in \(has 3, 3, 0\)/);
    expectError(changed(FREE_FILE, (t) => t.replace('type: "fill-in"\n    prompt: "Relevez', 'type: "translate"\n    prompt: "Relevez')), /type "translate"; reading questions are multiple-choice or fill-in/);
  });

  test("glossary: at most 8 words, ids in order", () => {
    const nine = Array.from({ length: 9 }, (_, i) => `  - id: "reading-a1-un-message-de-lea-g00${i + 1}"\n    fr: "une infirmière"\n    en: "a nurse"\n`).join("");
    expectError(changed(FREE_FILE, (t) => t.replace(/glossary:\n[\s\S]*?---/, `glossary:\n${nine}---`)), /9 glossary words; at most 8/);
    expectError(changed(FREE_FILE, (t) => t.replace('"reading-a1-un-message-de-lea-g001"', '"reading-a1-un-message-de-lea-g004"')), /glossary 1 has id/);
  });

  test("ids: unique, never a lesson's, and published ids can't disappear", () => {
    const options = { lessonIds: new Set([FREE_ID]), itemIds: new Set([`${PREMIUM_ID}-ex003`]) };
    const errors = errorsFor(fixture, { ...options, publishedFile: published });
    assert.ok(errors.some((e) => /id "reading-a1-un-message-de-lea" is already a lesson id/.test(e)));
    assert.ok(errors.some((e) => /"reading-a1-la-piscine-du-quartier-ex003" is already a lesson exercise or vocab id/.test(e)));
    const renamed = changed(PREMIUM_FILE, (t) => t.replaceAll("reading-a1-la-piscine-du-quartier", "reading-a1-la-piscine-municipale"));
    expectError(renamed, /1 published reading readings id\(s\) no longer exist \(ids are permanent\): reading-a1-la-piscine-du-quartier/);
    expectError(renamed, /reading readings id\(s\) aren't published yet: reading-a1-la-piscine-municipale\. Run: npm run build:reading-ids/);
    expectError(changed(FREE_FILE, (t) => t.replace('id: "reading-a1-un-message-de-lea"', 'id: "a1-un-message-de-lea"')), /"id" must start with "reading-a1-"/);
    // The builder only ever adds ids.
    const merged = JSON.parse(publishedReadingIdsText(renamed, published));
    assert.ok(merged.readings.includes(PREMIUM_ID) && merged.readings.includes("reading-a1-la-piscine-municipale"));
  });

  test("access by order: A1 1–9, A2 1–9, B1 1–7, B2 1–7 free; the rest (A1 and A2 10 to 20, B1 and B2 8 to 20, all of C1 and C2) premium", () => {
    assert.deepEqual(
      (["A1", "A2", "B1", "B2", "C1", "C2"] as const).map((l) =>
        Array.from({ length: TEXTS_PER_LEVEL[l] }, (_, i) => (expectedAccess(l, i + 1) === "free" ? "F" : "P")).join(""),
      ),
      ["FFFFFFFFFPPPPPPPPPPP", "FFFFFFFFFPPPPPPPPPPP", "FFFFFFFPPPPPPPPPPPPP", "FFFFFFFPPPPPPPPPPPPP", "PPPPPPPPPPPPPPP", "PPPPPPPPPPPPPPP"],
    );
    expectError(changed(PREMIUM_FILE, (t) => t.replace('access: "premium"', 'access: "free"')), /access is "free", but text 10 of A1 must be "premium"/);
    expectError(changed(FREE_FILE, (t) => t.replace('access: "free"', 'access: "premium"')), /access is "premium", but text 1 of A1 must be "free"/);
  });

  test("in between rollout steps: fewer texts is fine, unless the level is listed as complete (A1 to B2 20, C1 and C2 15)", () => {
    assert.deepEqual(errorsFor(fixture), []);
    expectError(fixture, /reading a1\/: 2 texts, but A1 is complete: it needs exactly 20/, { completeLevels: ["A1"] });
    expectError(fixture, /reading b2\/: 0 texts, but B2 is complete: it needs exactly 20/, { completeLevels: ["B2"] });
    expectError(changed(PREMIUM_FILE, (t) => t.replace("order: 10", "order: 1")), /order 1 is already used in A1/);
    assert.deepEqual(errorsFor(changed(PREMIUM_FILE, (t) => t.replace("order: 10", "order: 20"))), [], "A1 has texts 1 to 20");
    expectError(changed(PREMIUM_FILE, (t) => t.replace("order: 10", "order: 21")), /"order" must be a whole number from 1 to 20/);
    const totals = validateReadings(fixture, { expectedTotals: { readings: 15, questions: 90 } }).errors;
    assert.ok(totals.some((e) => /reading totals are 2 texts and 12 questions, expected 15 and 90/.test(e)));
  });

  test("topics: from the allowed list, and no banned-topic word anywhere", () => {
    expectError(changed(FREE_FILE, (t) => t.replace('topic: "daily-life"', 'topic: "elections"')), /"topic" must be one of/);
    expectError(changed(FREE_FILE, (t) => t.replace("Il fait beau samedi !", "Il y a une élection samedi !")), /§4 has a banned-topic word \(élection\*\)/);
    assert.deepEqual(bannedWordsIn("Le gouvernement et l'Église"), ["gouvernement*", "église*"]);
    assert.deepEqual(bannedWordsIn("une soirée warm et une administration"), [], "word starts only: warm isn't war, administration isn't ministre");
    assert.deepEqual(bannedWordsIn("La guerre des boutons"), ["guerre*"], "harmless in context, still refused: rephrase");
  });

  test("phone numbers: only the ranges Arcep keeps for fiction (01 99 00, 02 61 91, 03 53 01, 04 65 71, 05 36 49, 06 39 98)", () => {
    expectError(
      changed(FREE_FILE, (t) => t.replace("06 39 98 56 78", "06 12 34 56 78")),
      /§\d+ has the phone number "06 12 34 56 78"; use one Arcep keeps for fiction/,
    );
    expectError(changed(PREMIUM_FILE, (t) => t.replace("04 65 71 20 30", "04.72.10.20.30")), /has the phone number "04\.72\.10\.20\.30"/);
    for (const ok of ["01 99 00 12 34", "02 61 91 00 00", "03 53 01 99 99", "04.65.71.20.30", "0536491234", "06-39-98-56-78", "+33 6 39 98 56 78", "+33 (0)1 99 00 12 34", "0033 5 36 49 12 34"]) {
      assert.deepEqual(frenchPhoneNumbers(`Appelez le ${ok} !`), [ok], ok);
      assert.ok(isFictionPhoneNumber(ok), ok);
    }
    for (const bad of ["01 43 22 65 90", "06 39 99 12 34", "07 39 98 12 34", "+33 1 43 22 65 90", "0800 12 34 56", "09 99 00 12 34"]) {
      assert.deepEqual(frenchPhoneNumbers(`Appelez le ${bad} !`), [bad], bad);
      assert.ok(!isFictionPhoneNumber(bad), bad);
    }
    assert.deepEqual(frenchPhoneNumbers("le train de 7 h 42, du 3 au 14 mars, 2 000 euros, 14 rue des Lilas"), [], "times, dates and prices aren't numbers");
  });

  test("the body is paragraphs only", () => {
    expectError(changed(FREE_FILE, (t) => t.replace("Salut Tom !", "# Salut Tom !")), /only paragraphs of text are allowed/);
    expectError(changed(FREE_FILE, (t) => t.replace("Salut Tom !", "Salut [Tom](https://example.com) !")), /links aren't allowed/);
  });
});

describe("reading progress (the progress index and the progress action)", () => {
  const lessons = path.join(process.cwd(), "scripts", "fixtures", "progress-index", "lessons");
  const index = JSON.parse(progressIndexText(lessons, fixture)) as ProgressIndexData;
  const NOW = Date.parse("2026-12-01T12:00:00Z");
  const at = new Date(NOW - 60_000).toISOString();

  test("readings join the index after the lessons, with kind: reading, counted apart", () => {
    assert.deepEqual(index.totals, { lessons: 3, exercises: 4, writingTasks: 1 }, "lesson totals unchanged");
    assert.deepEqual(index.readingTotals, { readings: 2, questions: 12 });
    assert.deepEqual(Object.keys(index.lessons).slice(-2), [FREE_ID, PREMIUM_ID], "by level and order");
    assert.deepEqual(index.lessons[FREE_ID], {
      slug: "un-message-de-lea",
      level: "A1",
      unit: "reading",
      exercises: [1, 2, 3, 4, 5, 6].map((n) => `${FREE_ID}-ex00${n}`),
      kind: "reading",
    });
    assert.equal(progressIndexText(lessons, fixture), progressIndexText(lessons, fixture), "deterministic");
  });

  test("the progress action accepts a reading's run, and acknowledges an old tab's answer, like a lesson's", () => {
    const r = validateSyncPayload(
      {
        expectedUserId: "user-1",
        items: [
          { key: `r:${PREMIUM_ID}:1`, kind: "run", lessonId: PREMIUM_ID, score: 5, total: 6, runAt: at },
          { key: `e:${PREMIUM_ID}-ex003`, kind: "attempt", lessonId: PREMIUM_ID, exerciseId: `${PREMIUM_ID}-ex003`, result: "correct", attemptedAt: at, addAttempts: 1, addCorrect: 1 },
        ],
      },
      index,
      NOW,
    );
    assert.ok(r.ok, JSON.stringify(r));
    if (r.ok) {
      assert.equal(r.valid.length, 1);
      assert.deepEqual(r.ignored, [`e:${PREMIUM_ID}-ex003`]);
      assert.deepEqual(r.rejected, []);
    }
  });

  test("an unknown reading is rejected", () => {
    const r = validateSyncPayload(
      {
        expectedUserId: "user-1",
        items: [
          { key: "r:reading-a1-nope:1", kind: "run", lessonId: "reading-a1-nope", score: 1, total: 6, runAt: at },
          { key: `e:${FREE_ID}-ex003`, kind: "attempt", lessonId: PREMIUM_ID, exerciseId: `${FREE_ID}-ex003`, result: "correct", attemptedAt: at, addAttempts: 1, addCorrect: 1 },
        ],
      },
      index,
      NOW,
    );
    assert.ok(r.ok);
    if (r.ok) assert.deepEqual(r.rejected.map((x) => x.code), ["unknown_id"]);
  });
});

describe("the gate (per text; the proof only from lib/reading-gate.ts)", () => {
  const calls: string[] = [];
  const deps = (user: { id: string } | null, state: "yes" | "no" | "unknown" | "throws"): ReadingGateDeps => ({
    currentUser: async () => (calls.push("user"), user),
    entitlement: async () => {
      calls.push("entitlement");
      if (state === "throws") throw new Error("down");
      return state;
    },
  });
  const premium = { id: PREMIUM_ID, access: "premium" as const };
  const free = { id: FREE_ID, access: "free" as const };

  test("a free text is granted without reading the session", async () => {
    calls.length = 0;
    const r = await decideReadingAccess(free, deps(null, "no"));
    assert.equal(r.status, "granted");
    assert.deepEqual(calls, [], "no session or access check for a free text");
  });

  test("a premium text: signed out, no access, unknown (also a failed check), and yes", async () => {
    calls.length = 0;
    assert.deepEqual(await decideReadingAccess(premium, deps(null, "yes")), { status: "signed-out" });
    assert.deepEqual(calls, ["user"], "signed out: no access check");
    assert.deepEqual(await decideReadingAccess(premium, deps({ id: "u" }, "no")), { status: "unpaid" });
    assert.deepEqual(await decideReadingAccess(premium, deps({ id: "u" }, "unknown")), { status: "unknown" }, "unknown is never the paywall");
    assert.deepEqual(await decideReadingAccess(premium, deps({ id: "u" }, "throws")), { status: "unknown" });
    const yes = await decideReadingAccess(premium, deps({ id: "u" }, "yes"));
    assert.equal(yes.status, "granted");
    assert.deepEqual(await decideReadingAccess({ id: "x", access: "secret" as never }, deps({ id: "u" }, "yes")), { status: "unknown" }, "a malformed access value never grants");
  });

  test("a premium text can't be granted as free; the full text needs the proof", async () => {
    assert.throws(() => grantFreeReading(premium), /is not a free text/);
    assert.throws(() => loadReadingFull({} as ReadingAccess, fixture), /needs a ReadingAccess/);
    const yes = await decideReadingAccess(premium, deps({ id: "u" }, "yes"));
    assert.ok(yes.status === "granted");
    if (yes.status !== "granted") return;
    const full = loadReadingFull(yes.access, fixture);
    assert.equal(full.meta.id, PREMIUM_ID);
    assert.equal(full.questions.length, 6);
    assert.deepEqual(full.glossary.map((g) => g.fr), ["le bonnet de bain", "la natation"]);
    assert.equal(full.paragraphs.length, 6);
  });

  test("the site has every level (A1, A2 and B1 20 texts since Prompt 128, B2 20 and C1 and C2 15 since Prompt 129), in order, free by order", () => {
    const all = listReadings();
    assert.equal(all.length, 110);
    for (const level of ["A1", "A2", "B1", "B2", "C1", "C2"] as const) {
      const inLevel = all.filter((r) => r.level === level);
      assert.deepEqual(inLevel.map((r) => r.order), Array.from({ length: TEXTS_PER_LEVEL[level] }, (_, i) => i + 1));
      for (const r of inLevel) assert.equal(r.access, expectedAccess(level, r.order));
    }
  });
});
