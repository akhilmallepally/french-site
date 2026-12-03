// The C1 tense reference (/tenses): helpers and the content check. Part of npm run test:content.
import assert from "node:assert/strict";
import { test } from "node:test";
import { auTense, countLabel, spokenRow, splitEnding, type Tense } from "./tenses.ts";
import { getTenses } from "./tenses-data.ts";
import { validateTenses } from "../scripts/validate-tenses.ts";

const tenses = getTenses();
const byId = (id: string) => tenses.find((t) => t.id === id)!;

test("au / à l’ / à la before a tense name", () => {
  assert.equal(auTense(byId("present")), "au présent");
  assert.equal(auTense(byId("imparfait")), "à l’imparfait");
  assert.equal(auTense(byId("imperatif-present")), "à l’impératif présent");
  assert.equal(auTense(byId("infinitif-passe")), "à l’infinitif passé");
  assert.equal(auTense(byId("voix-passive")), "à la voix passive");
  assert.equal(auTense(byId("plus-que-parfait")), "au plus-que-parfait");
  assert.equal(auTense({ id: "x", name: "Hypothétique" }), "à l’hypothétique");
  for (const t of tenses) assert.doesNotMatch(auTense(t), /^au [aeiouéèêh]/i, t.id);
});

test("Listen reads one clean pronoun with elision, or the form alone", () => {
  assert.equal(spokenRow({ p: "je / j’", f: "parle" }), "je parle");
  assert.equal(spokenRow({ p: "que je / que j’", f: "parle" }), "que je parle");
  assert.equal(spokenRow({ p: "j’", f: "ai parlé" }), "j’ai parlé");
  assert.equal(spokenRow({ p: "je", f: "aime" }), "j’aime");
  assert.equal(spokenRow({ p: "qu’il / elle / on", f: "finisse" }), "qu’il finisse");
  assert.equal(spokenRow({ p: "il / elle / on", f: "a parlé" }), "il a parlé");
  assert.equal(spokenRow({ p: "ils / elles", f: "sont allé(e)s" }), "ils sont allés");
  assert.equal(spokenRow({ p: "vous", f: "êtes allé(e)(s)" }), "vous êtes allé");
  assert.equal(spokenRow({ p: "nous", f: "sommes pris(es)" }), "nous sommes pris");
  assert.equal(spokenRow({ p: "(tu)", f: "parle" }), "parle");
  assert.equal(spokenRow({ p: "Gérondif présent", f: "en parlant" }), "en parlant");
  assert.equal(spokenRow({ p: "(note)", f: "veuillez (de vouloir)" }), null);
  // No row of the real data reads a slash, a bracket or an unelided "je" before a vowel.
  for (const t of tenses) {
    const all = [t.er.rows, t.ir.rows, ...t.irregular.verbs.map((v) => v.rows)].flat();
    for (const r of all) {
      const s = spokenRow(r);
      if (s === null) continue;
      assert.doesNotMatch(s, /[/()]|\bje [aeiouéèêh]/i, `${t.id}: ${s}`);
    }
  }
});

test("the count under a table is the real one", () => {
  assert.equal(countLabel(byId("present").er.rows), "6 personnes");
  assert.equal(countLabel(byId("imperatif-present").er.rows), "3 personnes");
  assert.equal(countLabel(byId("gerondif").er.rows), "2 formes");
  assert.equal(countLabel(byId("participe-present").er.rows), "1 forme");
  assert.equal(countLabel(byId("imperatif-present").irregular.verbs.find((v) => v.verb === "Pouvoir")!.rows), "");
});

test("endings split off for highlighting", () => {
  assert.deepEqual(splitEnding({ p: "nous", f: "parlons", end: "ons" }), ["parl", "ons"]);
  assert.deepEqual(splitEnding({ p: "je", f: "vais parler" }), ["vais parler", ""]);
  assert.deepEqual(splitEnding(byId("futur-simple").ir.rows[0]), ["finir", "ai"]);
});

test("the content passes its check, and the check catches problems", () => {
  assert.deepEqual(validateTenses(tenses), []);
  assert.equal(tenses.length, 18);
  const broken: Tense[] = structuredClone(tenses);
  broken[1].id = broken[0].id;
  broken[2].er.rows[0].end = "zz";
  broken[3].usage = "C'est faux";
  broken[4].irregular.verbs[0].rows[0].f = "dûs";
  const errors = validateTenses(broken).join("\n");
  for (const want of ["duplicate id", "doesn't end", "curly apostrophe", "\"dûs\" was corrected"]) assert.match(errors, new RegExp(want));
});

test("the section 1 corrections are in the data", () => {
  const irr = (id: string, verb: string) => byId(id).irregular.verbs.find((v) => v.verb === verb)!;
  assert.equal(irr("imparfait", "Pouvoir").rows[4].f, "pouviez");
  assert.equal(byId("subjonctif-present").er.rows[0].p, "que je / que j’");
  assert.deepEqual(irr("imperatif-present", "Savoir").rows.map((r) => r.f), ["sache", "sachons", "sachez"]);
  assert.deepEqual(irr("imperatif-present", "Devoir").rows, [{ p: "(note)", f: "quasi inusité à l’impératif" }]);
  assert.deepEqual(byId("futur-simple").ir.rows.map((r) => r.end), ["ai", "as", "a", "ons", "ez", "ont"]);
  assert.deepEqual(byId("passe-recent").irregular.verbs.filter((v) => v.note).map((v) => v.verb).sort(), ["Aller", "Devoir", "Pouvoir", "Savoir", "Venir"]);
  const passive = byId("voix-passive");
  assert.equal(passive.er.rows[0].f, "suis présenté(e)");
  assert.equal(passive.ir.rows[3].f, "sommes choisi(e)s");
  assert.deepEqual(passive.irregular.verbs.map((v) => v.verb), ["Faire", "Prendre", "Mettre", "Voir", "Écrire", "Dire", "Résoudre", "Conduire"]);
  for (const v of passive.irregular.verbs) assert.equal(v.rows.length, 6, v.verb);
});
