// public/conjugation is the one public folder the paid-text scans skip (scripts/leak-scan.ts), because
// the conjugation tables are public data, locked in the page only (docs/plans/conjugation.md). This
// check keeps that folder to the conjugation format and nothing else: index.json and verbs/<slug>.json,
// with exactly the known fields, a short "to …" meaning, and verb forms (a subject, a pronoun, a few
// words; letters, apostrophes, spaces and hyphens only). No example sentence, card note or other
// content can pass it. Run by test:conjugation, test:review and test:reading.
import fs from "node:fs";
import path from "node:path";
import { FREE_TENSES, IMPERATIVE_PERSONS, PERSONS, TENSES } from "../lib/conjugation.ts";

export const CONJUGATION_PUBLIC_DIR = path.join(process.cwd(), "public", "conjugation");

const WORD = "[a-zàâäéèêëîïôöûüçœ]+";
const INF = new RegExp(`^(?:se |s')?${WORD}$`);
const SLUG = /^[a-z]+(?:-[a-z]+)*$/;
const PP = new RegExp(`^${WORD}$`);
const EN = /^to [a-z]+(?:[ ,;()]+[a-z]+\)?)*$/;
const FORM_CHARS = /^[a-zàâäéèêëîïôöûüçœ' -]+$/;
const SUBJECT_START = /^(?:je |j'|tu |il |nous |vous |ils |que |qu')/;
const IMPERATIVE = new RegExp(`^${WORD}(?:-(?:toi|nous|vous))?$`);
const MAX_WORDS = 6;

const INDEX_KEYS = ["persons", "imperativePersons", "tenses", "freeTenses", "verbs"];
const INDEX_VERB_KEYS = ["slug", "inf", "en", "rank", "free", "pronominal"];
const VERB_KEYS = ["slug", "inf", "en", "rank", "free", "pronominal", "aux", "auxAlso", "pp", "tenses"];
const REQUIRED_VERB_KEYS = VERB_KEYS.filter((k) => k !== "auxAlso");
const TENSE_IDS = TENSES.map((t) => t.id as string);

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const isObject = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);

function keyErrors(where: string, obj: unknown, allowed: string[], required = allowed): string[] {
  if (!isObject(obj)) return [`${where}: not an object`];
  const keys = Object.keys(obj);
  return [
    ...keys.filter((k) => !allowed.includes(k)).map((k) => `${where}: unexpected field "${k}"`),
    ...required.filter((k) => !keys.includes(k)).map((k) => `${where}: missing field "${k}"`),
  ];
}

/** The head fields shared by index entries and verb files. */
function headErrors(where: string, v: Record<string, unknown>): string[] {
  const e: string[] = [];
  if (typeof v.slug !== "string" || !SLUG.test(v.slug)) e.push(`${where}: bad slug`);
  if (typeof v.inf !== "string" || !INF.test(v.inf)) e.push(`${where}: bad infinitive ${JSON.stringify(v.inf)}`);
  if (typeof v.en !== "string" || !EN.test(v.en) || v.en.length > 60) e.push(`${where}: meaning isn't a short "to …" gloss: ${JSON.stringify(v.en)}`);
  if (!Number.isInteger(v.rank)) e.push(`${where}: bad rank`);
  if (typeof v.free !== "boolean" || typeof v.pronominal !== "boolean") e.push(`${where}: free and pronominal must be true or false`);
  return e;
}

function formErrors(where: string, form: unknown, imperative: boolean): string[] {
  if (typeof form !== "string") return [`${where}: a form isn't text`];
  if (!FORM_CHARS.test(form)) return [`${where}: ${JSON.stringify(form)} has characters a verb form doesn't`];
  if (form.split(" ").length > MAX_WORDS) return [`${where}: ${JSON.stringify(form)} is longer than a verb form`];
  if (imperative ? !IMPERATIVE.test(form) : !SUBJECT_START.test(form)) return [`${where}: ${JSON.stringify(form)} isn't a verb form`];
  return [];
}

function verbErrors(rel: string, v: unknown): string[] {
  const keys = keyErrors(rel, v, VERB_KEYS, REQUIRED_VERB_KEYS);
  if (keys.length || !isObject(v)) return keys;
  const e = headErrors(rel, v);
  if (`verbs/${v.slug}.json` !== rel) e.push(`${rel}: slug doesn't match the file name`);
  if (v.aux !== "avoir" && v.aux !== "être") e.push(`${rel}: bad auxiliary`);
  if ("auxAlso" in v && v.auxAlso !== "avoir" && v.auxAlso !== "être") e.push(`${rel}: bad second auxiliary`);
  if (typeof v.pp !== "string" || !PP.test(v.pp)) e.push(`${rel}: bad participle`);
  const tenses = v.tenses;
  e.push(...keyErrors(`${rel} tenses`, tenses, TENSE_IDS));
  if (!isObject(tenses)) return e;
  for (const id of TENSE_IDS) {
    const cells = tenses[id];
    if (cells === null && id === "imperatif") continue;
    const count = id === "imperatif" ? IMPERATIVE_PERSONS.length : PERSONS.length;
    if (!Array.isArray(cells) || cells.length !== count) {
      e.push(`${rel} ${id}: needs ${count} cells`);
      continue;
    }
    for (const cell of cells) {
      const forms = Array.isArray(cell) ? cell : [cell];
      if (!forms.length) e.push(`${rel} ${id}: empty cell`);
      for (const f of forms) e.push(...formErrors(`${rel} ${id}`, f, id === "imperatif"));
    }
  }
  return e;
}

/** Every way the folder strays from the conjugation format. Empty when it's only conjugation tables. */
export function conjugationFormatErrors(dir = CONJUGATION_PUBLIC_DIR): string[] {
  if (!fs.existsSync(dir)) return [];
  const e: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "index.json" && entry.isFile()) continue;
    if (entry.name === "verbs" && entry.isDirectory()) continue;
    e.push(`${entry.name}: only index.json and verbs/ belong in public/conjugation`);
  }
  const verbsDir = path.join(dir, "verbs");
  const files = new Map<string, Record<string, unknown>>();
  if (fs.existsSync(verbsDir)) {
    for (const entry of fs.readdirSync(verbsDir, { withFileTypes: true })) {
      const rel = `verbs/${entry.name}`;
      if (!entry.isFile() || !entry.name.endsWith(".json")) {
        e.push(`${rel}: only verb .json files belong in verbs/`);
        continue;
      }
      let data: unknown;
      try {
        data = JSON.parse(fs.readFileSync(path.join(verbsDir, entry.name), "utf8"));
      } catch {
        e.push(`${rel}: not valid JSON`);
        continue;
      }
      const errs = verbErrors(rel, data);
      e.push(...errs);
      if (!errs.length) files.set(entry.name.replace(/\.json$/, ""), data as Record<string, unknown>);
    }
  }
  const indexFile = path.join(dir, "index.json");
  if (!fs.existsSync(indexFile)) return [...e, "index.json: missing"];
  let index: unknown;
  try {
    index = JSON.parse(fs.readFileSync(indexFile, "utf8"));
  } catch {
    return [...e, "index.json: not valid JSON"];
  }
  const keys = keyErrors("index.json", index, INDEX_KEYS);
  if (keys.length || !isObject(index)) return [...e, ...keys];
  if (!same(index.persons, PERSONS) || !same(index.imperativePersons, IMPERATIVE_PERSONS)) e.push("index.json: persons differ from lib/conjugation.ts");
  if (!same(index.tenses, TENSES) || !same(index.freeTenses, FREE_TENSES)) e.push("index.json: tenses differ from lib/conjugation.ts");
  if (!Array.isArray(index.verbs)) return [...e, "index.json: verbs isn't a list"];
  const listed = new Set<string>();
  index.verbs.forEach((v: unknown, i: number) => {
    const where = `index.json verbs[${i}]`;
    const k = keyErrors(where, v, INDEX_VERB_KEYS);
    if (k.length || !isObject(v)) return e.push(...k);
    e.push(...headErrors(where, v));
    listed.add(String(v.slug));
    const file = files.get(String(v.slug));
    if (file && INDEX_VERB_KEYS.some((key) => !same(file[key], v[key]))) e.push(`${where}: differs from verbs/${v.slug}.json`);
  });
  for (const slug of files.keys()) if (!listed.has(slug)) e.push(`verbs/${slug}.json: not in index.json`);
  return e;
}
