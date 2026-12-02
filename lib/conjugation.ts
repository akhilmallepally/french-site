// The conjugation trainer's data shapes, tense list and answer rules. No imports and no file
// reading, so a page can use it in the browser. The data itself is static JSON in
// public/conjugation/ (index.json and verbs/<slug>.json), written by npm run build:conjugation
// from lib/conjugation-verbs.ts. Verb slugs are permanent ids.

export type TenseId =
  | "present"
  | "imperatif"
  | "passe-compose"
  | "imparfait"
  | "futur-proche"
  | "passe-recent"
  | "futur-simple"
  | "conditionnel-present"
  | "plus-que-parfait"
  | "subjonctif-present"
  | "futur-anterieur"
  | "conditionnel-passe"
  | "subjonctif-passe";

export type Level = "A1" | "A2" | "B1" | "B2";

export type TenseInfo = { id: TenseId; name: string; en: string; level: Level; compound: boolean };

/** Every tense, in teaching order. Compound tenses are the auxiliary plus the past participle. */
export const TENSES: readonly TenseInfo[] = [
  { id: "present", name: "présent", en: "present", level: "A1", compound: false },
  { id: "imperatif", name: "impératif", en: "imperative", level: "A1", compound: false },
  { id: "passe-compose", name: "passé composé", en: "perfect", level: "A2", compound: true },
  { id: "imparfait", name: "imparfait", en: "imperfect", level: "A2", compound: false },
  { id: "futur-proche", name: "futur proche", en: "near future (aller + infinitive)", level: "A2", compound: false },
  { id: "passe-recent", name: "passé récent", en: "recent past (venir de + infinitive)", level: "A2", compound: false },
  { id: "futur-simple", name: "futur simple", en: "future", level: "B1", compound: false },
  { id: "conditionnel-present", name: "conditionnel présent", en: "present conditional", level: "B1", compound: false },
  { id: "plus-que-parfait", name: "plus-que-parfait", en: "pluperfect", level: "B1", compound: true },
  { id: "subjonctif-present", name: "subjonctif présent", en: "present subjunctive", level: "B1", compound: false },
  { id: "futur-anterieur", name: "futur antérieur", en: "future perfect", level: "B2", compound: true },
  { id: "conditionnel-passe", name: "conditionnel passé", en: "past conditional", level: "B2", compound: true },
  { id: "subjonctif-passe", name: "subjonctif passé", en: "past subjunctive", level: "B2", compound: true },
];

/** Six persons; il/elle/on share one answer, as do ils/elles. The impératif has three (tu, nous, vous). */
export const PERSONS = ["je", "tu", "il/elle/on", "nous", "vous", "ils/elles"] as const;
export const IMPERATIVE_PERSONS = ["tu", "nous", "vous"] as const;

/** What's free: these verbs, in these tenses. Everything else is premium (locked in the page). */
export const FREE_VERB_COUNT = 20;
export const FREE_TENSES: readonly TenseId[] = ["present", "passe-compose"];

/** One cell: a single form, or several accepted spellings with the usual one first. */
export type Cell = string | string[];

export type VerbFile = {
  slug: string;
  inf: string;
  en: string;
  rank: number;
  free: boolean;
  pronominal: boolean;
  aux: "avoir" | "être";
  /** The other auxiliary, also correct in compound tenses (avoir with a direct object). */
  auxAlso?: "avoir" | "être";
  pp: string;
  /** null only for a verb with no imperative (pouvoir). */
  tenses: Record<TenseId, Cell[] | null>;
};

export type IndexVerb = { slug: string; inf: string; en: string; rank: number; free: boolean; pronominal: boolean };
export type ConjugationIndex = {
  persons: readonly string[];
  imperativePersons: readonly string[];
  tenses: readonly TenseInfo[];
  freeTenses: readonly TenseId[];
  verbs: IndexVerb[];
};

export const cellForms = (c: Cell): string[] => (Array.isArray(c) ? c : [c]);

/** The forms of être that can be an auxiliary (they never coincide with a form of avoir). */
const ETRE_AUX = new Set(
  "suis es est sommes êtes sont étais était étions étiez étaient serai seras sera serons serez seront serais serait serions seriez seraient sois soit soyons soyez soient".split(" "),
);

export type Subject = "je" | "tu" | "il" | "elle" | "on" | "nous" | "vous" | "ils" | "elles";
export type AnswerKey = { expected: string[]; withHint: string[] };

const SUBJECT_PERSON: Record<Subject, number> = { je: 0, tu: 1, il: 2, elle: 2, on: 2, nous: 3, vous: 4, ils: 5, elles: 5 };

/** Masculine singular, feminine singular, masculine plural, feminine plural. */
function agreed(pp: string): [string, string, string, string] {
  return [pp, pp + "e", pp.endsWith("s") ? pp : pp + "s", pp + "es"];
}

/** Which agreed forms are expected for a subject, and which are accepted with a hint. */
function agreementFor(subject: Subject): { expected: number[]; hint: number[] } {
  switch (subject) {
    case "je":
    case "tu":
      return { expected: [0, 1], hint: [] };
    case "il":
      return { expected: [0], hint: [] };
    case "elle":
      return { expected: [1], hint: [0] };
    case "on":
      return { expected: [0, 1, 2, 3], hint: [] };
    case "nous":
      return { expected: [2, 3], hint: [] };
    case "vous":
      return { expected: [0, 1, 2, 3], hint: [] };
    case "ils":
      return { expected: [2], hint: [] };
    case "elles":
      return { expected: [3], hint: [2] };
  }
}

/** The stored third-person form ("il …", "qu'il …") said with elle or on instead. */
function withSubject(form: string, subject: Subject): string {
  if (subject !== "elle" && subject !== "on" && subject !== "elles") return form;
  const to = subject === "elles" ? "elles" : subject;
  const from = subject === "elles" ? "ils" : "il";
  return form.replace(new RegExp(`(^|qu')${from}(?= )`), `$1${to}`);
}

/**
 * The answers for one cell and subject. Elision and the reflexive pronoun are part of every form.
 * With être as the auxiliary, the participle agrees with the subject: with elle (or elles) the
 * feminine is expected and the masculine is accepted with a hint; je, tu, nous and vous accept
 * either gender, and on accepts every form. With avoir there's no agreement.
 */
export function answerKey(verb: VerbFile, tense: TenseId, subject: Subject | null, imperativeIndex = 0): AnswerKey {
  const cells = verb.tenses[tense];
  if (!cells) return { expected: [], withHint: [] };
  if (tense === "imperatif" || subject === null) return { expected: cellForms(cells[imperativeIndex] ?? []), withHint: [] };
  const forms = cellForms(cells[SUBJECT_PERSON[subject]]).map((f) => withSubject(f, subject));
  const compound = TENSES.find((t) => t.id === tense)?.compound ?? false;
  const expected: string[] = [];
  const withHint: string[] = [];
  const add = (list: string[], f: string) => {
    if (!expected.includes(f) && !withHint.includes(f)) list.push(f);
  };
  const [m] = agreed(verb.pp);
  const plural = agreed(verb.pp)[2];
  for (const f of forms) {
    const words = f.split(" ");
    const last = words[words.length - 1];
    const auxWord = (words[words.length - 2] ?? "").replace(/^.*'/, "");
    if (!compound || !ETRE_AUX.has(auxWord) || (last !== m && last !== plural)) {
      add(expected, f);
      continue;
    }
    const head = words.slice(0, -1).join(" ");
    const all = agreed(verb.pp);
    const rule = agreementFor(subject);
    for (const i of rule.expected) add(expected, `${head} ${all[i]}`);
    for (const i of rule.hint) add(withHint, `${head} ${all[i]}`);
  }
  return { expected, withHint };
}
