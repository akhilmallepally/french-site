// Builds every form of a verb from its definition in lib/conjugation-verbs.ts. Regular -er, -ir
// and -re verbs come from rules (with the usual spelling changes); irregular verbs give their
// présent, participle and any irregular stems explicitly, and the rest follows the standard
// derivations (imparfait from nous, subjonctif from ils and nous, conditionnel from the future
// stem). Compound tenses are the auxiliary plus the past participle. Used only by
// scripts/build-conjugation.ts and its tests: pages read the JSON it writes.
import { TENSES, type Cell, type TenseId } from "./conjugation.ts";

export type VerbDef = {
  /** The infinitive without "se". */
  inf: string;
  en: string;
  rank: number;
  pronominal?: boolean;
  /** être; pronominal verbs always take être. Default avoir. */
  aux?: "être";
  /** The other auxiliary, also correct (avoir with a direct object, or être for passer). */
  auxAlso?: "avoir" | "être";
  group: "er" | "ir" | "re" | "irr";
  /** -er spelling changes: commençons, mangeons, achète, préfère, appelle, paie. */
  spelling?: "cer" | "ger" | "e-grave" | "e-acute" | "double" | "y-i";
  present?: string[];
  pp?: string;
  futur?: string;
  imparfait?: string;
  subj?: string[];
  /** null: no imperative (pouvoir). */
  imper?: string[] | null;
  /** Other accepted conjugations (1990 spellings, payer's paye…), merged into the cells. */
  alts?: Partial<Omit<VerbDef, "alts" | "en" | "rank">>[];
};

type Bare = { present: string[]; imparfait: string[]; futur: string[]; conditionnel: string[]; subj: string[]; imper: string[] | null; pp: string; inf: string };

const ELIDABLE = new Set(["je", "me", "te", "se", "que", "de"]);
const VOWEL_START = /^[aeiouyhàâäéèêëîïôöûüœ]/i;

/** "je" + "ai" = "j'ai"; "de" + "arriver" = "d'arriver". Every h in this list is mute. */
export function joinWords(a: string, b: string): string {
  return ELIDABLE.has(a) && VOWEL_START.test(b) ? `${a.slice(0, -1)}'${b}` : `${a} ${b}`;
}

/** Stem + ending, with ç and ge losing their extra letter before e or i (commencions, mangions). */
function join(stem: string, ending: string): string {
  if (/^[ei]/.test(ending) && stem.endsWith("ç")) return stem.slice(0, -1) + "c" + ending;
  if (/^i/.test(ending) && stem.endsWith("ge")) return stem.slice(0, -1) + ending;
  return stem + ending;
}

const add = (stem: string, endings: string[]) => endings.map((e) => join(stem, e));

function erParts(d: VerbDef): { present: string[]; futur: string } {
  const weak = d.inf.slice(0, -2);
  let strong = weak;
  if (d.spelling === "e-grave") {
    const i = weak.lastIndexOf("e");
    strong = weak.slice(0, i) + "è" + weak.slice(i + 1);
  } else if (d.spelling === "e-acute") {
    const i = weak.lastIndexOf("é");
    strong = weak.slice(0, i) + "è" + weak.slice(i + 1);
  } else if (d.spelling === "double") {
    strong = weak + weak.slice(-1);
  } else if (d.spelling === "y-i") {
    strong = weak.slice(0, -1) + "i";
  }
  const nous = d.spelling === "cer" ? weak.slice(0, -1) + "ç" : d.spelling === "ger" ? weak + "e" : weak;
  const changesFuture = d.spelling === "e-grave" || d.spelling === "double" || d.spelling === "y-i";
  return {
    present: [strong + "e", strong + "es", strong + "e", nous + "ons", weak + "ez", strong + "ent"],
    futur: changesFuture ? strong + "er" : d.inf,
  };
}

/** The forms without any pronoun. */
export function bareForms(d: VerbDef): Bare {
  let present: string[];
  let futurStem: string;
  let pp: string;
  if (d.group === "er") {
    const p = erParts(d);
    present = d.present ?? p.present;
    futurStem = d.futur ?? p.futur;
    pp = d.pp ?? d.inf.slice(0, -2) + "é";
  } else if (d.group === "ir") {
    const s = d.inf.slice(0, -2);
    present = d.present ?? add(s, ["is", "is", "it", "issons", "issez", "issent"]);
    futurStem = d.futur ?? d.inf;
    pp = d.pp ?? s + "i";
  } else if (d.group === "re") {
    const s = d.inf.slice(0, -2);
    present = d.present ?? add(s, ["s", "s", "", "ons", "ez", "ent"]);
    futurStem = d.futur ?? d.inf.slice(0, -1);
    pp = d.pp ?? s + "u";
  } else {
    if (!d.present || !d.pp) throw new Error(`${d.inf}: an irregular verb needs its présent and participle`);
    present = d.present;
    futurStem = d.futur ?? (d.inf.endsWith("re") ? d.inf.slice(0, -1) : d.inf);
    pp = d.pp;
  }
  if (present.length !== 6) throw new Error(`${d.inf}: the présent needs 6 forms`);
  const impStem = d.imparfait ?? present[3].replace(/ons$/, "");
  const strong = present[5].replace(/ent$/, "");
  const weak = present[3].replace(/ons$/, "");
  const subj = d.subj ?? [...add(strong, ["e", "es", "e"]), ...add(weak, ["ions", "iez"]), join(strong, "ent")];
  const imper = d.imper !== undefined ? d.imper : [present[1].endsWith("es") ? present[1].slice(0, -1) : present[1], present[3], present[4]];
  return {
    present,
    imparfait: add(impStem, ["ais", "ais", "ait", "ions", "iez", "aient"]),
    futur: add(futurStem, ["ai", "as", "a", "ons", "ez", "ont"]),
    conditionnel: add(futurStem, ["ais", "ais", "ait", "ions", "iez", "aient"]),
    subj,
    imper,
    pp,
    inf: d.inf,
  };
}

const SUBJECTS = ["je", "tu", "il", "nous", "vous", "ils"];
const REFLEXIVES = ["me", "te", "se", "nous", "vous", "se"];
const IMPERATIVE_REFLEXIVES = ["toi", "nous", "vous"];

export function pluralParticiple(pp: string): string {
  return pp.endsWith("s") ? pp : pp + "s";
}

type Aux = { avoir: Bare; être: Bare; aller: Bare; venir: Bare };

/** Every tense of one definition (no alternatives), each cell a single form. */
function dressed(d: VerbDef, aux: Aux, auxName: "avoir" | "être"): Record<TenseId, string[] | null> {
  const b = bareForms(d);
  const refl = (p: number, rest: string) => (d.pronominal ? joinWords(REFLEXIVES[p], rest) : rest);
  const simple = (forms: string[]) => forms.map((f, p) => joinWords(SUBJECTS[p], refl(p, f)));
  const que = (forms: string[]) => forms.map((f) => joinWords("que", f));
  const a = aux[auxName];
  const compound = (auxForms: string[]) =>
    auxForms.map((f, p) => joinWords(SUBJECTS[p], refl(p, `${f} ${auxName === "être" && p >= 3 ? pluralParticiple(b.pp) : b.pp}`)));
  return {
    present: simple(b.present),
    imperatif: b.imper && b.imper.map((f, i) => (d.pronominal ? `${f}-${IMPERATIVE_REFLEXIVES[i]}` : f)),
    "passe-compose": compound(a.present),
    imparfait: simple(b.imparfait),
    "futur-proche": aux.aller.present.map((f, p) => `${joinWords(SUBJECTS[p], f)} ${refl(p, b.inf)}`),
    "passe-recent": aux.venir.present.map((f, p) => `${joinWords(SUBJECTS[p], f)} ${joinWords("de", refl(p, b.inf))}`),
    "futur-simple": simple(b.futur),
    "conditionnel-present": simple(b.conditionnel),
    "plus-que-parfait": compound(a.imparfait),
    "subjonctif-present": que(simple(b.subj)),
    "futur-anterieur": compound(a.futur),
    "conditionnel-passe": compound(a.conditionnel),
    "subjonctif-passe": que(compound(a.subj)),
  };
}

export function auxOf(d: VerbDef): "avoir" | "être" {
  return d.pronominal || d.aux === "être" ? "être" : "avoir";
}

/** Every tense of a verb, with its alternative spellings and second auxiliary merged in. */
export function conjugate(d: VerbDef, aux: Aux): Record<TenseId, Cell[] | null> {
  const versions: Record<TenseId, string[] | null>[] = [];
  const defs = [d, ...(d.alts ?? []).map((alt) => ({ ...d, ...alt }))];
  for (const def of defs) versions.push(dressed(def, aux, auxOf(d)));
  if (d.auxAlso) for (const def of defs) versions.push(dressed(def, aux, d.auxAlso));
  const out = {} as Record<TenseId, Cell[] | null>;
  for (const { id } of TENSES) {
    const main = versions[0][id];
    if (!main) {
      out[id] = null;
      continue;
    }
    out[id] = main.map((_, p) => {
      const forms: string[] = [];
      for (const v of versions) {
        const f = v[id]?.[p];
        if (f && !forms.includes(f)) forms.push(f);
      }
      return forms.length === 1 ? forms[0] : forms;
    });
  }
  return out;
}

/** The bare forms of the four helper verbs, from the verb list. */
export function auxiliaries(defs: VerbDef[]): Aux {
  const get = (inf: string) => {
    const d = defs.find((v) => v.inf === inf && !v.pronominal);
    if (!d) throw new Error(`the verb list needs ${inf}`);
    return bareForms(d);
  };
  return { avoir: get("avoir"), être: get("être"), aller: get("aller"), venir: get("venir") };
}
