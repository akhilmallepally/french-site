// Answer checking for the conjugation trainer (lib/conjugation-check.ts) and its device-only scores
// (lib/conjugation-store.ts). Part of npm run test:conjugation. Uses the real verb files.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { checkAsked, checkRow, mixedQuestions, rowAnswer, type ConjResult } from "./conjugation-check.ts";
import type { TenseId, VerbFile } from "./conjugation.ts";
import { parseScores, withScore } from "./conjugation-store.ts";

const verb = (slug: string): VerbFile => JSON.parse(fs.readFileSync(path.join(process.cwd(), "public", "conjugation", "verbs", `${slug}.json`), "utf8"));

function expectRow(slug: string, tense: TenseId, row: number, typed: string, result: ConjResult, note?: RegExp) {
  const r = checkRow(verb(slug), tense, row, typed);
  assert.equal(r.result, result, `${slug} ${tense} row ${row} "${typed}": ${JSON.stringify(r)}`);
  if (note) assert.match(r.note ?? "", note, `${slug} "${typed}" note`);
  return r;
}

test("the whole form, or without the subject and que; capitals, spaces and final punctuation don't matter", () => {
  expectRow("aller", "present", 0, "je vais", "right");
  expectRow("aller", "present", 0, "vais", "right");
  expectRow("aller", "present", 0, "  Je  vais. ", "right");
  expectRow("aller", "present", 0, "je va", "wrong");
  expectRow("aller", "present", 0, "", "wrong");
  expectRow("etre", "subjonctif-present", 0, "que je sois", "right");
  expectRow("etre", "subjonctif-present", 0, "je sois", "right");
  expectRow("etre", "subjonctif-present", 0, "sois", "right");
  expectRow("aller", "subjonctif-present", 2, "qu'elle aille", "right");
  expectRow("aller", "present", 2, "on va", "right");
  // A subject from another row is wrong.
  expectRow("aller", "present", 0, "tu vas", "wrong");
});

test("elision: j'ai and ai are right, je ai is wrong with a note; apostrophe style doesn't matter", () => {
  expectRow("avoir", "present", 0, "j'ai", "right");
  expectRow("avoir", "present", 0, "j’ai", "right");
  expectRow("avoir", "present", 0, "j' ai", "right");
  expectRow("avoir", "present", 0, "ai", "right");
  const r = expectRow("avoir", "present", 0, "je ai", "wrong", /Elision/);
  assert.equal(r.correct, "j'ai");
  expectRow("aller", "subjonctif-present", 0, "que je aille", "wrong", /Elision/);
  expectRow("se-lever", "passe-compose", 2, "il se est levé", "wrong", /Elision/);
  expectRow("aller", "subjonctif-present", 2, "que il aille", "wrong", /Elision/);
});

test("accent-insensitive mistakes are marked wrong, with a note and the accented form", () => {
  const r = expectRow("etre", "present", 4, "vous etes", "wrong", /accents/);
  assert.equal(r.correct, "vous êtes");
  expectRow("etre", "imparfait", 0, "j'etais", "wrong", /accents/);
  expectRow("aller", "passe-compose", 2, "elle est allee", "wrong", /accents/);
  expectRow("se-lever", "present", 0, "je me leve", "wrong", /accents/);
});

test("agreement with être: elle and elles expect the feminine (masculine with a hint); je, tu, nous, vous take either; on takes all", () => {
  expectRow("aller", "passe-compose", 2, "il est allé", "right");
  expectRow("aller", "passe-compose", 2, "elle est allée", "right");
  const hint = expectRow("aller", "passe-compose", 2, "elle est allé", "hint", /agrees/);
  assert.equal(hint.correct, "elle est allée");
  expectRow("aller", "passe-compose", 2, "il est allée", "wrong");
  for (const f of ["on est allé", "on est allée", "on est allés", "on est allées"]) expectRow("aller", "passe-compose", 2, f, "right");
  expectRow("aller", "passe-compose", 2, "est allée", "right");
  expectRow("aller", "passe-compose", 0, "je suis allée", "right");
  expectRow("aller", "passe-compose", 0, "je suis allés", "wrong");
  expectRow("aller", "passe-compose", 3, "nous sommes allées", "right");
  expectRow("aller", "passe-compose", 3, "nous sommes allé", "wrong");
  expectRow("aller", "passe-compose", 4, "vous êtes allée", "right");
  expectRow("aller", "passe-compose", 5, "elles sont allées", "right");
  expectRow("aller", "passe-compose", 5, "elles sont allés", "hint");
  expectRow("aller", "subjonctif-passe", 2, "qu'elle soit allée", "right");
  expectRow("aller", "plus-que-parfait", 5, "elles étaient allées", "right");
  // With avoir there's no agreement with the subject.
  expectRow("parler", "passe-compose", 2, "elle a parlé", "right");
  expectRow("parler", "passe-compose", 2, "elle a parlée", "wrong");
});

test("reflexive pronouns are part of the form, never optional", () => {
  expectRow("se-lever", "present", 0, "je me lève", "right");
  expectRow("se-lever", "present", 0, "me lève", "right");
  expectRow("se-lever", "present", 0, "je lève", "wrong", /reflexive/);
  expectRow("se-lever", "present", 0, "lève", "wrong", /reflexive/);
  expectRow("se-lever", "present", 3, "nous nous levons", "right");
  expectRow("se-lever", "passe-compose", 2, "elle s'est levée", "right");
  expectRow("se-lever", "passe-compose", 0, "je me suis levée", "right");
  expectRow("se-lever", "passe-compose", 0, "je suis levé", "wrong", /reflexive/);
  expectRow("se-lever", "imperatif", 0, "lève-toi", "right");
  expectRow("se-lever", "imperatif", 0, "lève toi", "right");
  expectRow("se-lever", "imperatif", 0, "lève", "wrong", /reflexive/);
  expectRow("s-appeler", "present", 0, "je m'appelle", "right");
  expectRow("s-appeler", "present", 0, "je me appelle", "wrong", /Elision/);
  expectRow("s-asseoir", "imperatif", 0, "assois-toi", "right");
  expectRow("s-asseoir", "imperatif", 0, "assieds-toi", "right");
});

test("every accepted spelling and both auxiliaries are right", () => {
  expectRow("payer", "present", 0, "je paie", "right");
  expectRow("payer", "present", 0, "je paye", "right");
  expectRow("passer", "passe-compose", 0, "j'ai passé", "right");
  expectRow("passer", "passe-compose", 0, "je suis passée", "right");
  assert.equal(rowAnswer(verb("aller"), "passe-compose", 2), "il est allé");
  assert.equal(rowAnswer(verb("se-lever"), "imperatif", 1), "levons-nous");
});

test("every stored form of all 100 verbs is right when typed back, in every tense and row", () => {
  const slugs = fs.readdirSync(path.join(process.cwd(), "public", "conjugation", "verbs")).map((f) => f.replace(/\.json$/, ""));
  assert.equal(slugs.length, 100);
  for (const slug of slugs) {
    const v = verb(slug);
    for (const [tense, cells] of Object.entries(v.tenses) as [TenseId, VerbFile["tenses"][TenseId]][]) {
      cells?.forEach((cell, row) => {
        for (const form of Array.isArray(cell) ? cell : [cell]) {
          // Feminine-only rows (elle) aren't stored; the stored il/ils forms are right as typed.
          assert.equal(checkRow(v, tense, row, form).result, "right", `${slug} ${tense} ${row} ${form}`);
        }
      });
    }
  }
});

test("Mixed drill: the asked subject decides; a different subject is wrong", () => {
  const aller = verb("aller");
  assert.equal(checkAsked(aller, "passe-compose", { subject: "elle", row: 2 }, "elle est allée").result, "right");
  assert.equal(checkAsked(aller, "passe-compose", { subject: "elle", row: 2 }, "est allée").result, "right");
  const r = checkAsked(aller, "passe-compose", { subject: "elle", row: 2 }, "il est allé");
  assert.equal(r.result, "wrong");
  assert.equal(r.correct, "elle est allée");
  assert.equal(checkAsked(aller, "imperatif", { subject: null, row: 1 }, "allons").result, "right");
});

test("Mixed drill questions: from the given verbs and tenses only, never a missing impératif", () => {
  const files = new Map(["etre", "pouvoir", "aller"].map((s) => [s, verb(s)]));
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  for (let run = 0; run < 50; run++) {
    const qs = mixedQuestions([...files.keys()], ["present", "imperatif", "passe-compose"], (s) => files.get(s), 10, rand);
    assert.equal(qs.length, 10);
    for (const q of qs) {
      assert.ok(files.has(q.slug));
      assert.ok(["present", "imperatif", "passe-compose"].includes(q.tense));
      assert.ok(!(q.slug === "pouvoir" && q.tense === "imperatif"));
      if (q.tense === "imperatif") assert.ok(q.ask.subject === null && q.ask.row >= 0 && q.ask.row < 3);
      else assert.ok(q.ask.subject !== null);
    }
  }
  assert.deepEqual(mixedQuestions(["pouvoir"], ["imperatif"], (s) => files.get(s), 10, rand), []);
});

test("scores: only well-formed entries are read; a run is kept only when it beats the best", () => {
  assert.deepEqual(parseScores(null), {});
  assert.deepEqual(parseScores("not json"), {});
  assert.deepEqual(parseScores("[1,2]"), {});
  assert.deepEqual(
    parseScores(JSON.stringify({ etre: { present: { score: 5, total: 6 }, nope: { score: 1, total: 6 }, imparfait: { score: 7, total: 6 } }, "Bad Slug": { present: { score: 1, total: 6 } } })),
    { etre: { present: { score: 5, total: 6 } } },
  );
  let s = withScore({}, "etre", "present", 3, 6);
  s = withScore(s, "etre", "present", 2, 6);
  assert.deepEqual(s.etre?.present, { score: 3, total: 6 });
  s = withScore(s, "etre", "present", 6, 6);
  s = withScore(s, "etre", "imperatif", 1, 3);
  assert.deepEqual(s, { etre: { present: { score: 6, total: 6 }, imperatif: { score: 1, total: 3 } } });
});
