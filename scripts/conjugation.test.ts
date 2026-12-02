// npm run test:conjugation (part of test:content): the conjugation trainer's static data in
// public/conjugation/. Every verb has every tense and person, auxiliaries and participles match
// a list written here, irregular forms match a second table written here by hand (not from the
// engine), no form is empty or repeated, elision is applied, the free list is as decided, slugs
// stay published, and the answer rules (être agreement, il/elle/on) hold.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { conjugationFormatErrors } from "./conjugation-format.ts";
import { answerKey, cellForms, TENSES, type Cell, type ConjugationIndex, type TenseId, type VerbFile } from "../lib/conjugation.ts";
import { CONJUGATION_DIR, PUBLISHED_FILE, staleConjugationFiles } from "./build-conjugation.ts";

const index: ConjugationIndex = JSON.parse(fs.readFileSync(path.join(CONJUGATION_DIR, "index.json"), "utf8"));
const verbs: VerbFile[] = index.verbs.map((v) => JSON.parse(fs.readFileSync(path.join(CONJUGATION_DIR, "verbs", `${v.slug}.json`), "utf8")));
const verb = (slug: string) => {
  const v = verbs.find((x) => x.slug === slug);
  assert.ok(v, `no verb ${slug}`);
  return v;
};

// ------------------------------------------------------------------ decisions (Prompt 98)
const FREE = ["etre", "avoir", "faire", "dire", "pouvoir", "aller", "voir", "savoir", "vouloir", "venir", "devoir", "prendre", "trouver", "donner", "parler", "mettre", "croire", "passer", "aimer", "penser"];
const LEVELS: Record<TenseId, string> = {
  present: "A1", imperatif: "A1",
  "passe-compose": "A2", imparfait: "A2", "futur-proche": "A2", "passe-recent": "A2",
  "futur-simple": "B1", "conditionnel-present": "B1", "plus-que-parfait": "B1", "subjonctif-present": "B1",
  "futur-anterieur": "B2", "conditionnel-passe": "B2", "subjonctif-passe": "B2",
};
const NO_IMPERATIVE = ["pouvoir"];

// ------------------------------------------------------------------ known auxiliaries and participles
// infinitive: auxiliary, participle, and the second auxiliary where both are correct.
const KNOWN: Record<string, [string, string, string?]> = {
  "être": ["avoir", "été"], avoir: ["avoir", "eu"], faire: ["avoir", "fait"], dire: ["avoir", "dit"], pouvoir: ["avoir", "pu"],
  aller: ["être", "allé"], voir: ["avoir", "vu"], savoir: ["avoir", "su"], vouloir: ["avoir", "voulu"], venir: ["être", "venu"],
  devoir: ["avoir", "dû"], prendre: ["avoir", "pris"], trouver: ["avoir", "trouvé"], donner: ["avoir", "donné"], parler: ["avoir", "parlé"],
  mettre: ["avoir", "mis"], croire: ["avoir", "cru"], passer: ["avoir", "passé", "être"], aimer: ["avoir", "aimé"], penser: ["avoir", "pensé"],
  demander: ["avoir", "demandé"], attendre: ["avoir", "attendu"], laisser: ["avoir", "laissé"], tenir: ["avoir", "tenu"], rester: ["être", "resté"],
  comprendre: ["avoir", "compris"], entendre: ["avoir", "entendu"], regarder: ["avoir", "regardé"], "connaître": ["avoir", "connu"],
  sortir: ["être", "sorti", "avoir"], arriver: ["être", "arrivé"], partir: ["être", "parti"], chercher: ["avoir", "cherché"], sentir: ["avoir", "senti"],
  vivre: ["avoir", "vécu"], rendre: ["avoir", "rendu"], "répondre": ["avoir", "répondu"], appeler: ["avoir", "appelé"], revenir: ["être", "revenu"],
  entrer: ["être", "entré"], devenir: ["être", "devenu"], sembler: ["avoir", "semblé"], jouer: ["avoir", "joué"], tomber: ["être", "tombé"],
  "écrire": ["avoir", "écrit"], commencer: ["avoir", "commencé"], suivre: ["avoir", "suivi"], montrer: ["avoir", "montré"], perdre: ["avoir", "perdu"],
  mourir: ["être", "mort"], lire: ["avoir", "lu"], ouvrir: ["avoir", "ouvert"], porter: ["avoir", "porté"], "écouter": ["avoir", "écouté"],
  manger: ["avoir", "mangé"], travailler: ["avoir", "travaillé"], finir: ["avoir", "fini"], apprendre: ["avoir", "appris"], recevoir: ["avoir", "reçu"],
  payer: ["avoir", "payé"], acheter: ["avoir", "acheté"], changer: ["avoir", "changé"], garder: ["avoir", "gardé"], monter: ["être", "monté", "avoir"],
  descendre: ["être", "descendu", "avoir"], retrouver: ["avoir", "retrouvé"], oublier: ["avoir", "oublié"], essayer: ["avoir", "essayé"], servir: ["avoir", "servi"],
  boire: ["avoir", "bu"], dormir: ["avoir", "dormi"], courir: ["avoir", "couru"], continuer: ["avoir", "continué"], permettre: ["avoir", "permis"],
  tourner: ["avoir", "tourné"], habiter: ["avoir", "habité"], envoyer: ["avoir", "envoyé"], marcher: ["avoir", "marché"], rentrer: ["être", "rentré", "avoir"],
  conduire: ["avoir", "conduit"], offrir: ["avoir", "offert"], choisir: ["avoir", "choisi"], aider: ["avoir", "aidé"], expliquer: ["avoir", "expliqué"],
  "préférer": ["avoir", "préféré"], "se lever": ["être", "levé"], "s'asseoir": ["être", "assis"], "se souvenir": ["être", "souvenu"], "s'appeler": ["être", "appelé"],
  "se coucher": ["être", "couché"], "décider": ["avoir", "décidé"], plaire: ["avoir", "plu"], "arrêter": ["avoir", "arrêté"], jeter: ["avoir", "jeté"],
  employer: ["avoir", "employé"], vendre: ["avoir", "vendu"], craindre: ["avoir", "craint"], rire: ["avoir", "ri"], "naître": ["être", "né"],
  rencontrer: ["avoir", "rencontré"],
};

// ------------------------------------------------------------------ second table, written by hand
// [slug, tense, all persons in order]; each form must be among the accepted forms of its cell.
const TABLE: [string, TenseId, string[]][] = [
  ["etre", "present", ["je suis", "tu es", "il est", "nous sommes", "vous êtes", "ils sont"]],
  ["etre", "imparfait", ["j'étais", "tu étais", "il était", "nous étions", "vous étiez", "ils étaient"]],
  ["etre", "subjonctif-present", ["que je sois", "que tu sois", "qu'il soit", "que nous soyons", "que vous soyez", "qu'ils soient"]],
  ["etre", "imperatif", ["sois", "soyons", "soyez"]],
  ["avoir", "present", ["j'ai", "tu as", "il a", "nous avons", "vous avez", "ils ont"]],
  ["avoir", "futur-simple", ["j'aurai", "tu auras", "il aura", "nous aurons", "vous aurez", "ils auront"]],
  ["avoir", "subjonctif-present", ["que j'aie", "que tu aies", "qu'il ait", "que nous ayons", "que vous ayez", "qu'ils aient"]],
  ["avoir", "imperatif", ["aie", "ayons", "ayez"]],
  ["faire", "present", ["je fais", "tu fais", "il fait", "nous faisons", "vous faites", "ils font"]],
  ["faire", "subjonctif-present", ["que je fasse", "que tu fasses", "qu'il fasse", "que nous fassions", "que vous fassiez", "qu'ils fassent"]],
  ["faire", "futur-simple", ["je ferai", "tu feras", "il fera", "nous ferons", "vous ferez", "ils feront"]],
  ["dire", "present", ["je dis", "tu dis", "il dit", "nous disons", "vous dites", "ils disent"]],
  ["dire", "imperatif", ["dis", "disons", "dites"]],
  ["pouvoir", "present", ["je peux", "tu peux", "il peut", "nous pouvons", "vous pouvez", "ils peuvent"]],
  ["pouvoir", "conditionnel-present", ["je pourrais", "tu pourrais", "il pourrait", "nous pourrions", "vous pourriez", "ils pourraient"]],
  ["pouvoir", "subjonctif-present", ["que je puisse", "que tu puisses", "qu'il puisse", "que nous puissions", "que vous puissiez", "qu'ils puissent"]],
  ["aller", "present", ["je vais", "tu vas", "il va", "nous allons", "vous allez", "ils vont"]],
  ["aller", "futur-simple", ["j'irai", "tu iras", "il ira", "nous irons", "vous irez", "ils iront"]],
  ["aller", "subjonctif-present", ["que j'aille", "que tu ailles", "qu'il aille", "que nous allions", "que vous alliez", "qu'ils aillent"]],
  ["aller", "passe-compose", ["je suis allé", "tu es allé", "il est allé", "nous sommes allés", "vous êtes allés", "ils sont allés"]],
  ["aller", "imperatif", ["va", "allons", "allez"]],
  ["voir", "present", ["je vois", "tu vois", "il voit", "nous voyons", "vous voyez", "ils voient"]],
  ["voir", "futur-simple", ["je verrai", "tu verras", "il verra", "nous verrons", "vous verrez", "ils verront"]],
  ["voir", "imparfait", ["je voyais", "tu voyais", "il voyait", "nous voyions", "vous voyiez", "ils voyaient"]],
  ["savoir", "present", ["je sais", "tu sais", "il sait", "nous savons", "vous savez", "ils savent"]],
  ["savoir", "subjonctif-present", ["que je sache", "que tu saches", "qu'il sache", "que nous sachions", "que vous sachiez", "qu'ils sachent"]],
  ["savoir", "imperatif", ["sache", "sachons", "sachez"]],
  ["vouloir", "present", ["je veux", "tu veux", "il veut", "nous voulons", "vous voulez", "ils veulent"]],
  ["vouloir", "subjonctif-present", ["que je veuille", "que tu veuilles", "qu'il veuille", "que nous voulions", "que vous vouliez", "qu'ils veuillent"]],
  ["vouloir", "futur-simple", ["je voudrai", "tu voudras", "il voudra", "nous voudrons", "vous voudrez", "ils voudront"]],
  ["vouloir", "imperatif", ["veuille", "veuillons", "veuillez"]],
  ["venir", "present", ["je viens", "tu viens", "il vient", "nous venons", "vous venez", "ils viennent"]],
  ["venir", "futur-simple", ["je viendrai", "tu viendras", "il viendra", "nous viendrons", "vous viendrez", "ils viendront"]],
  ["venir", "subjonctif-present", ["que je vienne", "que tu viennes", "qu'il vienne", "que nous venions", "que vous veniez", "qu'ils viennent"]],
  ["devoir", "present", ["je dois", "tu dois", "il doit", "nous devons", "vous devez", "ils doivent"]],
  ["devoir", "subjonctif-present", ["que je doive", "que tu doives", "qu'il doive", "que nous devions", "que vous deviez", "qu'ils doivent"]],
  ["devoir", "passe-compose", ["j'ai dû", "tu as dû", "il a dû", "nous avons dû", "vous avez dû", "ils ont dû"]],
  ["prendre", "present", ["je prends", "tu prends", "il prend", "nous prenons", "vous prenez", "ils prennent"]],
  ["prendre", "subjonctif-present", ["que je prenne", "que tu prennes", "qu'il prenne", "que nous prenions", "que vous preniez", "qu'ils prennent"]],
  ["mettre", "present", ["je mets", "tu mets", "il met", "nous mettons", "vous mettez", "ils mettent"]],
  ["croire", "present", ["je crois", "tu crois", "il croit", "nous croyons", "vous croyez", "ils croient"]],
  ["croire", "subjonctif-present", ["que je croie", "que tu croies", "qu'il croie", "que nous croyions", "que vous croyiez", "qu'ils croient"]],
  ["tenir", "futur-simple", ["je tiendrai", "tu tiendras", "il tiendra", "nous tiendrons", "vous tiendrez", "ils tiendront"]],
  ["connaitre", "present", ["je connais", "tu connais", "il connaît", "nous connaissons", "vous connaissez", "ils connaissent"]],
  ["sortir", "present", ["je sors", "tu sors", "il sort", "nous sortons", "vous sortez", "ils sortent"]],
  ["partir", "passe-compose", ["je suis parti", "tu es parti", "il est parti", "nous sommes partis", "vous êtes partis", "ils sont partis"]],
  ["vivre", "passe-compose", ["j'ai vécu", "tu as vécu", "il a vécu", "nous avons vécu", "vous avez vécu", "ils ont vécu"]],
  ["ecrire", "present", ["j'écris", "tu écris", "il écrit", "nous écrivons", "vous écrivez", "ils écrivent"]],
  ["suivre", "present", ["je suis", "tu suis", "il suit", "nous suivons", "vous suivez", "ils suivent"]],
  ["mourir", "present", ["je meurs", "tu meurs", "il meurt", "nous mourons", "vous mourez", "ils meurent"]],
  ["mourir", "futur-simple", ["je mourrai", "tu mourras", "il mourra", "nous mourrons", "vous mourrez", "ils mourront"]],
  ["ouvrir", "imperatif", ["ouvre", "ouvrons", "ouvrez"]],
  ["recevoir", "present", ["je reçois", "tu reçois", "il reçoit", "nous recevons", "vous recevez", "ils reçoivent"]],
  ["recevoir", "subjonctif-present", ["que je reçoive", "que tu reçoives", "qu'il reçoive", "que nous recevions", "que vous receviez", "qu'ils reçoivent"]],
  ["boire", "present", ["je bois", "tu bois", "il boit", "nous buvons", "vous buvez", "ils boivent"]],
  ["boire", "subjonctif-present", ["que je boive", "que tu boives", "qu'il boive", "que nous buvions", "que vous buviez", "qu'ils boivent"]],
  ["courir", "futur-simple", ["je courrai", "tu courras", "il courra", "nous courrons", "vous courrez", "ils courront"]],
  ["envoyer", "futur-simple", ["j'enverrai", "tu enverras", "il enverra", "nous enverrons", "vous enverrez", "ils enverront"]],
  ["conduire", "present", ["je conduis", "tu conduis", "il conduit", "nous conduisons", "vous conduisez", "ils conduisent"]],
  ["s-asseoir", "present", ["je m'assieds", "tu t'assieds", "il s'assied", "nous nous asseyons", "vous vous asseyez", "ils s'asseyent"]],
  ["s-asseoir", "present", ["je m'assois", "tu t'assois", "il s'assoit", "nous nous assoyons", "vous vous assoyez", "ils s'assoient"]],
  ["se-souvenir", "passe-compose", ["je me suis souvenu", "tu t'es souvenu", "il s'est souvenu", "nous nous sommes souvenus", "vous vous êtes souvenus", "ils se sont souvenus"]],
  ["craindre", "present", ["je crains", "tu crains", "il craint", "nous craignons", "vous craignez", "ils craignent"]],
  ["rire", "imparfait", ["je riais", "tu riais", "il riait", "nous riions", "vous riiez", "ils riaient"]],
  ["naitre", "passe-compose", ["je suis né", "tu es né", "il est né", "nous sommes nés", "vous êtes nés", "ils sont nés"]],
  ["plaire", "present", ["je plais", "tu plais", "il plaît", "nous plaisons", "vous plaisez", "ils plaisent"]],
  // Regular verbs with spelling changes.
  ["commencer", "imparfait", ["je commençais", "tu commençais", "il commençait", "nous commencions", "vous commenciez", "ils commençaient"]],
  ["manger", "present", ["je mange", "tu manges", "il mange", "nous mangeons", "vous mangez", "ils mangent"]],
  ["manger", "imparfait", ["je mangeais", "tu mangeais", "il mangeait", "nous mangions", "vous mangiez", "ils mangeaient"]],
  ["acheter", "futur-simple", ["j'achèterai", "tu achèteras", "il achètera", "nous achèterons", "vous achèterez", "ils achèteront"]],
  ["appeler", "present", ["j'appelle", "tu appelles", "il appelle", "nous appelons", "vous appelez", "ils appellent"]],
  ["jeter", "futur-simple", ["je jetterai", "tu jetteras", "il jettera", "nous jetterons", "vous jetterez", "ils jetteront"]],
  ["preferer", "present", ["je préfère", "tu préfères", "il préfère", "nous préférons", "vous préférez", "ils préfèrent"]],
  ["payer", "present", ["je paie", "tu paies", "il paie", "nous payons", "vous payez", "ils paient"]],
  ["payer", "present", ["je paye", "tu payes", "il paye", "nous payons", "vous payez", "ils payent"]],
  ["employer", "present", ["j'emploie", "tu emploies", "il emploie", "nous employons", "vous employez", "ils emploient"]],
  ["finir", "present", ["je finis", "tu finis", "il finit", "nous finissons", "vous finissez", "ils finissent"]],
  ["vendre", "present", ["je vends", "tu vends", "il vend", "nous vendons", "vous vendez", "ils vendent"]],
  ["parler", "conditionnel-passe", ["j'aurais parlé", "tu aurais parlé", "il aurait parlé", "nous aurions parlé", "vous auriez parlé", "ils auraient parlé"]],
  ["se-lever", "present", ["je me lève", "tu te lèves", "il se lève", "nous nous levons", "vous vous levez", "ils se lèvent"]],
  ["se-lever", "imperatif", ["lève-toi", "levons-nous", "levez-vous"]],
  ["s-appeler", "plus-que-parfait", ["je m'étais appelé", "tu t'étais appelé", "il s'était appelé", "nous nous étions appelés", "vous vous étiez appelés", "ils s'étaient appelés"]],
  ["se-coucher", "futur-proche", ["je vais me coucher", "tu vas te coucher", "il va se coucher", "nous allons nous coucher", "vous allez vous coucher", "ils vont se coucher"]],
  ["arriver", "passe-recent", ["je viens d'arriver", "tu viens d'arriver", "il vient d'arriver", "nous venons d'arriver", "vous venez d'arriver", "ils viennent d'arriver"]],
  ["habiter", "present", ["j'habite", "tu habites", "il habite", "nous habitons", "vous habitez", "ils habitent"]],
  ["tomber", "subjonctif-passe", ["que je sois tombé", "que tu sois tombé", "qu'il soit tombé", "que nous soyons tombés", "que vous soyez tombés", "qu'ils soient tombés"]],
  ["venir", "futur-anterieur", ["je serai venu", "tu seras venu", "il sera venu", "nous serons venus", "vous serez venus", "ils seront venus"]],
];

const allForms = (cells: Cell[]) => cells.flatMap(cellForms);

test("public/conjugation holds only the conjugation format; anything else planted there is caught", () => {
  assert.deepEqual(conjugationFormatErrors(), []);
  const plant = (change: (dir: string) => void) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "conjugation-format-"));
    fs.cpSync(CONJUGATION_DIR, dir, { recursive: true });
    change(dir);
    return conjugationFormatErrors(dir);
  };
  const editVerb = (dir: string, edit: (v: Record<string, any>) => void) => {
    const file = path.join(dir, "verbs", "envoyer.json");
    const v = JSON.parse(fs.readFileSync(file, "utf8"));
    edit(v);
    fs.writeFileSync(file, JSON.stringify(v));
  };
  const cases: [string, (dir: string) => void][] = [
    ["a note field", (d) => editVerb(d, (v) => (v.note = "J'envoie une lettre à ma grand-mère."))],
    ["an example sentence as a form", (d) => editVerb(d, (v) => (v.tenses.present[0] = "j'envoie une lettre à ma grand-mère chaque semaine"))],
    ["a sentence with punctuation", (d) => editVerb(d, (v) => (v.tenses.present[0] = "j'envoie, merci."))],
    ["a long meaning", (d) => editVerb(d, (v) => (v.en = "to send. Example: I send my CV to the company every Monday morning"))],
    ["an extra tense", (d) => editVerb(d, (v) => (v.tenses.examples = ["je envoie"]))],
    ["an extra file", (d) => fs.writeFileSync(path.join(d, "cards.json"), "{}")],
    ["an extra field in the index", (d) => {
      const file = path.join(d, "index.json");
      const index = JSON.parse(fs.readFileSync(file, "utf8"));
      index.verbs[0].example = "Je suis là.";
      fs.writeFileSync(file, JSON.stringify(index));
    }],
  ];
  for (const [name, change] of cases) assert.ok(plant(change).length > 0, `${name} isn't caught`);
});

test("the files in public/conjugation are up to date (npm run build:conjugation)", () => {
  assert.deepEqual(staleConjugationFiles(), []);
});

test("100 verbs, ranks 1 to 100, permanent slugs, index matches each file", () => {
  assert.equal(index.verbs.length, 100);
  assert.deepEqual(index.verbs.map((v) => v.rank), Array.from({ length: 100 }, (_, i) => i + 1));
  assert.equal(new Set(index.verbs.map((v) => v.slug)).size, 100);
  assert.equal(new Set(index.verbs.map((v) => v.inf)).size, 100);
  for (const v of index.verbs) {
    assert.match(v.slug, /^[a-z]+(-[a-z]+)*$/);
    const f = verb(v.slug);
    for (const k of ["slug", "inf", "en", "rank", "free", "pronominal"] as const) assert.equal(f[k], v[k], `${v.slug} ${k}`);
    assert.ok(f.en.startsWith("to "), `${v.slug}: English meaning`);
  }
  const published: string[] = JSON.parse(fs.readFileSync(PUBLISHED_FILE, "utf8"));
  for (const s of published) assert.ok(index.verbs.some((v) => v.slug === s), `published slug ${s} is gone`);
});

test("the tenses and their levels are as decided, with no passé simple", () => {
  assert.deepEqual(Object.fromEntries(index.tenses.map((t) => [t.id, t.level])), LEVELS);
  assert.deepEqual(TENSES.map((t) => t.id), Object.keys(LEVELS));
  assert.ok(!index.tenses.some((t) => /simple/.test(t.id) && t.id.startsWith("passe")));
});

test("every verb has every tense and person (the impératif its 3 forms)", () => {
  for (const v of verbs) {
    assert.deepEqual(Object.keys(v.tenses), Object.keys(LEVELS), v.slug);
    for (const t of TENSES) {
      const cells = v.tenses[t.id];
      if (t.id === "imperatif" && NO_IMPERATIVE.includes(v.slug)) {
        assert.equal(cells, null, `${v.slug} has no imperative`);
        continue;
      }
      assert.ok(cells, `${v.slug} ${t.id} is missing`);
      assert.equal(cells.length, t.id === "imperatif" ? 3 : 6, `${v.slug} ${t.id}`);
    }
  }
});

test("no empty, untidy or repeated forms", () => {
  for (const v of verbs) {
    for (const t of TENSES) {
      const cells = v.tenses[t.id];
      if (!cells) continue;
      for (const c of cells) {
        const forms = cellForms(c);
        assert.ok(forms.length >= 1 && (!Array.isArray(c) || forms.length >= 2), `${v.slug} ${t.id}: a list needs 2 or more forms`);
        assert.equal(new Set(forms).size, forms.length, `${v.slug} ${t.id}: a form repeated in one cell`);
        for (const f of forms) assert.match(f, /^[a-zàâçéèêëîïôûùœ]+([ '-][a-zàâçéèêëîïôûùœ]+)*$/, `${v.slug} ${t.id}: "${f}"`);
      }
      const all = allForms(cells);
      assert.equal(new Set(all).size, all.length, `${v.slug} ${t.id}: two persons share a form`);
    }
  }
});

test("elision is applied (j'ai, je m'appelle, qu'il, d'arriver) and never before a consonant", () => {
  for (const v of verbs) {
    for (const t of TENSES) {
      for (const f of allForms(v.tenses[t.id] ?? [])) {
        assert.doesNotMatch(f, /(^| )(je|me|te|se|que|de) [aeiouyhàâéèêîô]/, `${v.slug} ${t.id}: "${f}" needs elision`);
        assert.doesNotMatch(f, /(^| )(j|m|t|s|qu|d)'[^aeiouyhàâéèêîô]/, `${v.slug} ${t.id}: "${f}" elides before a consonant`);
      }
    }
  }
});

test("auxiliaries and past participles match the known list", () => {
  assert.equal(Object.keys(KNOWN).length, 100);
  for (const v of verbs) {
    const k = KNOWN[v.inf];
    assert.ok(k, `${v.inf} is not in the known list`);
    assert.deepEqual([v.aux, v.pp, v.auxAlso], [k[0], k[1], k[2]], v.inf);
    if (v.pronominal) assert.equal(v.aux, "être", `${v.inf}: pronominal verbs take être`);
  }
});

test("compound tenses are the auxiliary's simple tense plus the participle (agreed with être)", () => {
  const SIMPLE: Partial<Record<TenseId, TenseId>> = {
    "passe-compose": "present", "plus-que-parfait": "imparfait", "futur-anterieur": "futur-simple",
    "conditionnel-passe": "conditionnel-present", "subjonctif-passe": "subjonctif-present",
  };
  const lastWord = (f: string) => f.split(/[ ']/).pop()!;
  for (const v of verbs) {
    for (const [compound, simple] of Object.entries(SIMPLE) as [TenseId, TenseId][]) {
      v.tenses[compound]!.forEach((cell, p) => {
        const forms = cellForms(cell);
        const auxes = [v.aux, ...(v.auxAlso ? [v.auxAlso] : [])];
        assert.equal(forms.length, auxes.length, `${v.slug} ${compound} ${p}: one form per auxiliary`);
        forms.forEach((f, i) => {
          const aux = verb(auxes[i] === "être" ? "etre" : "avoir");
          const auxWord = lastWord(cellForms(aux.tenses[simple]![p])[0]);
          const pp = auxes[i] === "être" && p >= 3 ? (v.pp.endsWith("s") ? v.pp : v.pp + "s") : v.pp;
          const words = f.split(" ");
          assert.equal(words[words.length - 1], pp, `${v.slug} ${compound}: "${f}"`);
          assert.equal(lastWord(words.slice(0, -1).join(" ")), auxWord, `${v.slug} ${compound}: "${f}"`);
        });
      });
    }
  }
});

test("futur proche is aller + infinitive and passé récent is venir de + infinitive", () => {
  const aller = verb("aller").tenses.present!.map((c) => cellForms(c)[0]);
  const venir = verb("venir").tenses.present!.map((c) => cellForms(c)[0]);
  for (const v of verbs) {
    v.tenses["futur-proche"]!.forEach((c, p) => cellForms(c).forEach((f) => assert.ok(f.startsWith(aller[p] + " "), `${v.slug}: "${f}"`)));
    v.tenses["passe-recent"]!.forEach((c, p) => cellForms(c).forEach((f) => assert.match(f, new RegExp(`^${venir[p]} d(e |')`), `${v.slug}: "${f}"`)));
  }
});

test("pronominal verbs carry the reflexive pronoun in every form", () => {
  // nous and vous: the pronoun twice ("nous nous levons", "nous allons nous lever").
  const REFL = [/ (me |m')/, / (te |t')/, / (se |s')/, / nous( \S+)* nous( |$)/, / vous( \S+)* vous( |$)/, / (se |s')/];
  const IMP = ["-toi", "-nous", "-vous"];
  for (const v of verbs) {
    for (const t of TENSES) {
      v.tenses[t.id]?.forEach((c, p) =>
        cellForms(c).forEach((f) => {
          if (!v.pronominal) {
            if (t.id === "imperatif") assert.ok(!f.includes("-"), `${v.slug}: "${f}"`);
            return;
          }
          if (t.id === "imperatif") assert.ok(f.endsWith(IMP[p]), `${v.slug}: "${f}"`);
          else assert.match(` ${f}`, REFL[p], `${v.slug} ${t.id}: "${f}"`);
        }),
      );
    }
  }
});

test("irregular and spelling-change forms match the second table", () => {
  for (const [slug, tense, forms] of TABLE) {
    const cells = verb(slug).tenses[tense]!;
    forms.forEach((f, p) => assert.ok(cellForms(cells[p]).includes(f), `${slug} ${tense}: expected "${f}", got ${JSON.stringify(cells[p])}`));
  }
});

test("the free list is exactly the 20 most common verbs, in présent and passé composé only", () => {
  assert.deepEqual(index.verbs.filter((v) => v.free).map((v) => v.slug), FREE);
  assert.deepEqual(index.freeTenses, ["present", "passe-compose"]);
});

test("answers: être agreement, il/elle/on, pronouns and elision", () => {
  const aller = verb("aller");
  assert.deepEqual(answerKey(aller, "passe-compose", "je"), { expected: ["je suis allé", "je suis allée"], withHint: [] });
  assert.deepEqual(answerKey(aller, "passe-compose", "il"), { expected: ["il est allé"], withHint: [] });
  assert.deepEqual(answerKey(aller, "passe-compose", "elle"), { expected: ["elle est allée"], withHint: ["elle est allé"] });
  assert.deepEqual(answerKey(aller, "passe-compose", "on").expected, ["on est allé", "on est allée", "on est allés", "on est allées"]);
  assert.deepEqual(answerKey(aller, "passe-compose", "nous").expected, ["nous sommes allés", "nous sommes allées"]);
  assert.deepEqual(answerKey(aller, "passe-compose", "vous").expected, ["vous êtes allé", "vous êtes allée", "vous êtes allés", "vous êtes allées"]);
  assert.deepEqual(answerKey(aller, "passe-compose", "elles"), { expected: ["elles sont allées"], withHint: ["elles sont allés"] });
  assert.deepEqual(answerKey(aller, "subjonctif-passe", "elle"), { expected: ["qu'elle soit allée"], withHint: ["qu'elle soit allé"] });
  assert.deepEqual(answerKey(aller, "present", "elle"), { expected: ["elle va"], withHint: [] });
  assert.deepEqual(answerKey(aller, "futur-proche", "elle").expected, ["elle va aller"]);
  // A participle in -s, a pronominal verb and elision.
  assert.deepEqual(answerKey(verb("s-asseoir"), "passe-compose", "elle"), { expected: ["elle s'est assise"], withHint: ["elle s'est assis"] });
  assert.deepEqual(answerKey(verb("s-asseoir"), "passe-compose", "nous").expected, ["nous nous sommes assis", "nous nous sommes assises"]);
  assert.deepEqual(answerKey(verb("s-appeler"), "present", "je").expected, ["je m'appelle"]);
  // avoir: no agreement. A verb with both auxiliaries accepts both.
  assert.deepEqual(answerKey(verb("parler"), "passe-compose", "elle"), { expected: ["elle a parlé"], withHint: [] });
  assert.deepEqual(answerKey(verb("monter"), "passe-compose", "elle"), { expected: ["elle est montée", "elle a monté"], withHint: ["elle est monté"] });
  // Spelling variants and the impératif.
  assert.deepEqual(answerKey(verb("payer"), "present", "je").expected, ["je paie", "je paye"]);
  assert.deepEqual(answerKey(verb("se-lever"), "imperatif", null, 0).expected, ["lève-toi"]);
  assert.deepEqual(answerKey(verb("pouvoir"), "imperatif", null, 0).expected, []);
});

test("files stay small", () => {
  assert.ok(fs.statSync(path.join(CONJUGATION_DIR, "index.json")).size < 16 * 1024, "index.json is over 16 KB");
  for (const v of verbs) assert.ok(fs.statSync(path.join(CONJUGATION_DIR, "verbs", `${v.slug}.json`)).size < 4 * 1024, `${v.slug}.json is over 4 KB`);
});
