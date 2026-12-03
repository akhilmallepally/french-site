// Checks content/tenses/tenses.json (the C1 tense reference at /tenses). Part of npm run validate:content.
// Shape, unique ids, endings that really end their form, curly apostrophes, and a guard against the
// errors corrected in docs/c1-reference-handoff.md section 1 coming back.
import { CATEGORIES, type Tense, type TenseRow, type VerbCard } from "../lib/tenses.ts";

/** Wrong forms the handoff corrected: none may reappear. */
export const BANNED = [
  "qu’j’", "nous privilégions la qualité", "sachons, sachiez", "oratorielle", "alternative viables", "résolution stricts", "une relevé",
  "Metaforique", "nécessitent des dons", "réfléchissions davantage", "en sachant la difficulté", "suis parlé", "suis fini(", "suis su(", "dûs", "suis mené",
];

export function validateTenses(tenses: Tense[]): string[] {
  const errors: string[] = [];
  const ids = new Set<string>();
  const text = (where: string, v: unknown) => {
    if (typeof v !== "string" || !v.trim()) errors.push(`${where}: missing text`);
  };
  const rows = (where: string, list: TenseRow[] | undefined) => {
    if (!Array.isArray(list) || !list.length) return errors.push(`${where}: no rows`);
    list.forEach((r, i) => {
      text(`${where} row ${i + 1} pronoun`, r.p);
      text(`${where} row ${i + 1} form`, r.f);
      if (r.end !== undefined && !r.f.endsWith(r.end)) errors.push(`${where} row ${i + 1}: ending "${r.end}" doesn't end "${r.f}"`);
    });
  };
  const cards = (where: string, list: VerbCard[] | undefined) => {
    if (!Array.isArray(list) || !list.length) return errors.push(`${where}: no verb cards`);
    list.forEach((c, i) => {
      text(`${where} card ${i + 1} verb`, c.verb);
      text(`${where} card ${i + 1} English`, c.en);
    });
  };
  for (const t of tenses) {
    const w = `tenses.json ${t.id}`;
    if (!/^[a-z]+(-[a-z]+)*$/.test(t.id)) errors.push(`${w}: id must be lowercase words joined by hyphens`);
    if (ids.has(t.id)) errors.push(`${w}: duplicate id`);
    ids.add(t.id);
    if (!(CATEGORIES as readonly string[]).includes(t.category)) errors.push(`${w}: unknown category "${t.category}"`);
    for (const k of ["name", "en", "formula", "usage"] as const) text(`${w} ${k}`, t[k]);
    text(`${w} example (French)`, t.example?.fr);
    text(`${w} example (English)`, t.example?.en);
    for (const k of ["memo", "register"] as const) if (k in t) text(`${w} ${k}`, t[k]);
    for (const k of ["er", "ir"] as const) {
      text(`${w} ${k} verb`, t[k]?.verb);
      rows(`${w} ${k}`, t[k]?.rows);
      cards(`${w} ${k}`, t[k]?.cards);
    }
    const verbs = t.irregular?.verbs ?? [];
    if (!verbs.length) errors.push(`${w}: no irregular verbs`);
    if (new Set(verbs.map((v) => v.verb)).size !== verbs.length) errors.push(`${w}: an irregular verb is listed twice`);
    for (const v of verbs) {
      text(`${w} ${v.verb} meaning`, v.meaning);
      rows(`${w} ${v.verb}`, v.rows);
    }
    cards(`${w} irregular`, t.irregular?.cards);
  }
  for (const c of CATEGORIES) if (!tenses.some((t) => t.category === c)) errors.push(`tenses.json: no tense in category "${c}"`);
  const all = JSON.stringify(tenses);
  if (all.includes("'")) errors.push("tenses.json: use the curly apostrophe ’, not '");
  for (const b of BANNED) if (all.includes(b)) errors.push(`tenses.json: "${b}" was corrected (docs/c1-reference-handoff.md) and must not come back`);
  return errors;
}
