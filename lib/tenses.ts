// The C1 tense reference (/tenses, Prompt 102): types and pure helpers, safe in the browser. The data is
// content/tenses/tenses.json, read on the server by lib/tenses-data.ts and checked by
// scripts/validate-tenses.ts (part of validate:content). Ported from the AI Studio app with the French
// corrections of docs/c1-reference-handoff.md, section 1.

/** One line of a table: a pronoun or label, the form, and the ending to highlight (a suffix of the form). */
export type TenseRow = { p: string; f: string; end?: string };
/** A verb card, opened in a dialog. */
export type VerbCard = { verb: string; en: string; context?: string; example?: string };
export type TenseColumn = { verb: string; rows: TenseRow[]; cards: VerbCard[] };
/** `note`: a label shown with the table, e.g. "forme rare, peu naturelle". */
export type IrregularVerb = { verb: string; meaning: string; note?: string; rows: TenseRow[] };

export type Tense = {
  id: string;
  name: string;
  category: Category;
  en: string;
  formula: string;
  usage: string;
  example: { fr: string; en: string };
  /** Aide-mémoire, only where the tense has one. */
  memo?: string;
  /** Registre, only where the tense has one. */
  register?: string;
  er: TenseColumn;
  ir: TenseColumn;
  irregular: { verbs: IrregularVerb[]; cards: VerbCard[] };
};

export const CATEGORIES = ["Indicatif", "Subjonctif", "Conditionnel", "Impératif", "Formes impersonnelles et composées"] as const;
export type Category = (typeof CATEGORIES)[number];

const VOWEL = /^[aeiouyhàâäéèêëîïôöûùü]/i;

/**
 * "au présent", "à l’imparfait", "à la voix passive": the tense's name after à, with elision before a
 * vowel or h, and "à la" for the one feminine name.
 */
export function auTense(t: Pick<Tense, "id" | "name">): string {
  const n = t.name.toLowerCase();
  if (t.id === "voix-passive") return `à la ${n}`;
  return VOWEL.test(n) ? `à l’${n}` : `au ${n}`;
}

const PERSON = /^\(?(?:que\s|qu’)?(?:j’|je\b|tu\b|ils?\b|elles?\b|on\b|nous\b|vous\b)/u;

/** True for a pronoun row ("je / j’", "qu’il / elle / on", "(tu)"); false for a label ("Présent", "Forme"). */
export const isPerson = (p: string) => PERSON.test(p);

/** The row count under a table: "6 personnes", "3 personnes", "2 formes", "1 forme"; "" for a note row. */
export function countLabel(rows: readonly TenseRow[]): string {
  if (rows.every((r) => r.p === "(note)")) return "";
  const n = rows.length;
  const word = rows.every((r) => isPerson(r.p)) ? "personne" : "forme";
  return `${n} ${word}${n > 1 ? "s" : ""}`;
}

/** The form with its ending split off for highlighting: ["parl", "ons"]; ["vais parler", ""] without one. */
export function splitEnding(r: TenseRow): [string, string] {
  return r.end && r.f.endsWith(r.end) ? [r.f.slice(0, -r.end.length), r.end] : [r.f, ""];
}

/**
 * What a Listen button reads for a row: one clean pronoun with elision ("j’ai parlé", "que je parle",
 * "il parle"), the form alone for the imperative and label rows ("parlons", "en parlant"), agreement
 * marks dropped ("sommes allés"), and null for a note row.
 */
export function spokenRow(r: TenseRow): string | null {
  if (r.p === "(note)") return null;
  const form = r.f.replace(/\([^)]*\)/g, "").replace(/\s+/g, " ").trim();
  if (!isPerson(r.p) || r.p.startsWith("(")) return form;
  const vowel = VOWEL.test(form);
  const options = r.p.split(" / ");
  let p = options.find((o) => o.endsWith("’") === vowel) ?? options[0];
  if (vowel) p = p.replace(/(^|\s)je$/, "$1j’");
  else p = p.replace(/j’$/, "je");
  return p.endsWith("’") ? p + form : `${p} ${form}`;
}
