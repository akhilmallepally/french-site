// npm run test:speech (part of test:content): the Listen buttons' voice choice and text cleaning (Prompt 96).
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import matter from "gray-matter";
import { itemChunks, paragraphChunks, PAUSE, pickFrenchVoice, speechParts, splitSentences } from "./speech.ts";

const v = (name: string, lang: string, extra: { default?: boolean; localService?: boolean } = {}) => ({ name, lang, ...extra });

test("voice: fr-FR first, then any other French voice, never another language", () => {
  assert.equal(pickFrenchVoice([v("Alex", "en-US", { default: true }), v("Amélie", "fr-CA"), v("Thomas", "fr-FR")])?.name, "Thomas");
  assert.equal(pickFrenchVoice([v("Alex", "en-US"), v("Amélie", "fr-CA"), v("Anna", "de-DE")])?.name, "Amélie");
  assert.equal(pickFrenchVoice([v("Plain", "fr")])?.name, "Plain");
  assert.equal(pickFrenchVoice([v("Android", "fr_FR")])?.name, "Android", "Android writes fr_FR");
  assert.equal(pickFrenchVoice([v("Alex", "en-US"), v("Frisian", "fy-NL")]), null);
  assert.equal(pickFrenchVoice([]), null);
});

test("voice: within a language, an online or natural voice, then the default, then list order", () => {
  const voices = [v("Microsoft Hortense - French (France)", "fr-FR", { localService: true }), v("Google français", "fr-FR"), v("Microsoft Denise Online (Natural) - French (France)", "fr-FR")];
  assert.equal(pickFrenchVoice(voices)?.name, "Google français");
  assert.equal(pickFrenchVoice([v("A", "fr-FR"), v("B", "fr-FR", { default: true })])?.name, "B");
  assert.equal(pickFrenchVoice([v("A", "fr-FR"), v("B", "fr-FR")])?.name, "A");
  assert.equal(pickFrenchVoice([v("Google français (Canada)", "fr-CA"), v("Hortense", "fr-FR")])?.name, "Hortense", "fr-FR beats a better fr-CA voice");
});

test("cleaning: variants are read one after the other", () => {
  assert.deepEqual(speechParts("heureux / heureuse"), ["heureux", "heureuse"]);
  assert.deepEqual(speechParts("Tu t'appelles comment ? / Comment tu t'appelles ?"), ["Tu t'appelles comment ?", "Comment tu t'appelles ?"]);
  assert.deepEqual(speechParts("Madame la Directrice, / Monsieur le Maire,"), ["Madame la Directrice", "Monsieur le Maire"]);
  assert.deepEqual(speechParts("boire → bu"), ["boire", "bu"]);
  assert.deepEqual(speechParts("-er → -é"), ["er", "é"]);
  assert.deepEqual(speechParts("Paul : « Je suis fatigué. » → Paul dit qu'il est fatigué."), ["Paul : Je suis fatigué.", "Paul dit qu'il est fatigué."]);
});

test("cleaning: no brackets, grammar slots, markup or gaps", () => {
  assert.deepEqual(speechParts("le cahier (m.)"), ["le cahier"]);
  assert.deepEqual(speechParts("je (j')"), ["je"]);
  assert.deepEqual(speechParts("un(e) tout autre (+ nom)"), ["un tout autre"]);
  assert.deepEqual(speechParts("facile / difficile à + infinitive"), ["facile", "difficile à"]);
  assert.deepEqual(speechParts("sans avoir + participe passé"), ["sans avoir"]);
  assert.deepEqual(speechParts("qu'il + subjonctif !"), ["qu'il !"]);
  assert.deepEqual(speechParts("J'ai … ans."), ["J'ai ans."]);
  assert.deepEqual(speechParts("Pour moi, …"), ["Pour moi"]);
  assert.deepEqual(speechParts("C'est **très** <em>bien</em>"), ["C'est très bien"]);
  assert.deepEqual(speechParts("« Déjà ? » s'étonna le romancier."), ["Déjà ? s'étonna le romancier."]);
  assert.deepEqual(speechParts("« Ce que l'on conçoit bien s'énonce clairement. » (Boileau, L'Art poétique)"), ["Ce que l'on conçoit bien s'énonce clairement."]);
  assert.deepEqual(speechParts("(+ nom)"), [], "nothing French left");
  assert.deepEqual(speechParts(" … "), []);
});

test("cleaning: no English is ever read from a vocab entry, example or glossary word", () => {
  const english = /\b(infinitive|participle|noun|adjective|subjunctive|indicative|sth|sb|someone|something)\b/i;
  const all: string[] = [];
  const walk = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
  for (const f of walk(path.join(process.cwd(), "content"))) {
    if (!f.endsWith(".mdx")) continue;
    const { data, content } = matter(fs.readFileSync(f, "utf8"));
    for (const item of [...(data.vocab ?? []), ...(data.glossary ?? [])]) all.push(item.fr);
    for (const m of content.matchAll(/<Example fr="([^"]*)"/g)) all.push(m[1]);
  }
  assert.ok(all.length > 5000, `read ${all.length} strings`);
  const spoken = all.flatMap(speechParts);
  const bad = spoken.filter((s) => english.test(s) || /[()[\]+/→…«»*<>]/.test(s));
  assert.deepEqual(bad, []);
  assert.deepEqual(all.filter((s) => /\p{L}/u.test(s) && !itemChunks(s).length), [], "every entry with letters says something");
});

test("sentences and paragraphs: in order, with pauses between variants and paragraphs", () => {
  assert.deepEqual(splitSentences("Bonjour ! Je m'appelle M. Blanc. Et vous ?"), ["Bonjour !", "Je m'appelle M. Blanc.", "Et vous ?"]);
  assert.deepEqual(splitSentences("Il hésita… puis partit"), ["Il hésita…", "puis partit"]);
  assert.deepEqual(itemChunks("Tiens. / Tenez."), [
    { text: "Tiens.", pauseAfter: PAUSE.variant },
    { text: "Tenez.", pauseAfter: 0 },
  ]);
  assert.deepEqual(paragraphChunks(["Un. Deux.", "Trois."]), [
    { text: "Un.", pauseAfter: PAUSE.sentence },
    { text: "Deux.", pauseAfter: PAUSE.paragraph },
    { text: "Trois.", pauseAfter: 0 },
  ]);
  assert.deepEqual(paragraphChunks([]), []);
});
