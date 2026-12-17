/**
 * Repeat check for the "Common mistakes", "Dialogues" and TCF sections
 * (npm run check:repeats). Compares every new page with the lessons, the
 * reading texts and the other new pages, and fails on:
 * - a model sentence (4+ words) already used elsewhere;
 * - a run of 7+ words shared with another page;
 * - a name (speaker, or capitalized word inside a French sentence) that a
 *   reading text already uses.
 * It also prints each synopsis, to compare storylines by eye.
 * TCF pages aren't compared with each other: the phrasebook, frames and model dialogues reuse one
 * another's phrases on purpose.
 */
import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";

const RUN = 7;
const SENTENCE_MIN = 4;
// Set questions any page on the word has to quote.
const SET_PHRASES = new Set(["quel temps fait il", "quelle heure est il"]);

interface Page {
  file: string;
  isNew: boolean;
  isReading: boolean;
  data: Record<string, unknown>;
  body: string;
}

function walk(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return walk(full);
    return entry.name.endsWith(".mdx") ? [full] : [];
  });
}

function load(dir: string, isNew: boolean, isReading: boolean): Page[] {
  return walk(dir).map((file) => {
    const { data, content } = matter(fs.readFileSync(file, "utf8"));
    return { file: path.relative(".", file).replaceAll("\\", "/"), isNew, isReading, data, body: content };
  });
}

function strings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(strings);
  if (value && typeof value === "object") return Object.values(value).flatMap(strings);
  return [];
}

/** All text of a page, one string per field or line, with markup removed. */
function texts(page: Page): string[] {
  return [...strings(page.data), ...page.body.split("\n")].map((t) =>
    t.replace(/<[^>]+>/g, " ").replace(/[*_#|`]/g, " "),
  );
}

function words(text: string): string[] {
  return text.toLowerCase().replace(/’/g, "'").match(/[\p{L}\p{N}']+/gu) ?? [];
}

function sentences(text: string): string[] {
  return text.split(/(?<=[.!?…])\s+|[()"«»]/).map((s) => s.trim()).filter(Boolean);
}

const isTcf = (file: string) => file.startsWith("content/tcf/");

/** content/tcf keeps its French inside `items`: phrases, examples, lines and sentence frames. */
function tcfFrench(value: unknown): { fr: string }[] {
  if (Array.isArray(value)) return value.flatMap(tcfFrench);
  if (!value || typeof value !== "object") return [];
  const row = value as { fr?: unknown; text?: unknown; options?: unknown };
  const frame = typeof row.text === "string" ? [row.text, ...strings(row.options)] : [];
  const own = typeof row.fr === "string" ? [row.fr, ...frame] : frame;
  return [...own.map((fr) => ({ fr: fr.replaceAll("**", "") })), ...Object.values(value).flatMap(tcfFrench)];
}

/** The French model sentences of a new page: examples, lines and italics. */
function modelSentences(page: Page): string[] {
  const rows = [page.data.examples, page.data.lines]
    .filter(Array.isArray)
    .flat() as { fr?: string; s?: string }[];
  if (isTcf(page.file)) rows.push(...tcfFrench(page.data.items));
  const italics = [...page.body.matchAll(/(?<!\*)\*([^*\n]+)\*(?!\*)/g)].map((m) => m[1]);
  return [...rows.map((r) => String(r.fr ?? "")), ...italics].flatMap(sentences);
}

function names(page: Page): string[] {
  const speakers = Array.isArray(page.data.speakers) ? page.data.speakers.map(String) : [];
  const inside = modelSentences(page).flatMap((s) =>
    [...s.matchAll(/(?<=[\p{Ll},;:] )\p{Lu}\p{Ll}+/gu)].map((m) => m[0]),
  );
  return [...new Set([...speakers, ...inside])];
}

const newPages = [
  ...load("content/mistakes", true, false),
  ...load("content/dialogues", true, false),
  ...load("content/tcf", true, false),
];
const corpus = [
  ...load("content/lessons", false, false),
  ...load("content/reading", false, true),
  ...newPages,
];

const runs = new Map<string, Set<string>>();
const known = new Map<string, Set<string>>();
const add = (map: Map<string, Set<string>>, key: string, file: string) => {
  let set = map.get(key);
  if (!set) map.set(key, (set = new Set()));
  set.add(file);
};

for (const page of corpus) {
  for (const text of texts(page)) {
    const all = words(text);
    for (let i = 0; i + RUN <= all.length; i++) add(runs, all.slice(i, i + RUN).join(" "), page.file);
    for (const sentence of sentences(text)) {
      const list = words(sentence);
      if (list.length >= SENTENCE_MIN) add(known, list.join(" "), page.file);
    }
  }
}

const readingText = corpus
  .filter((p) => p.isReading)
  .map((p) => texts(p).join("\n"))
  .join("\n");

const problems = new Set<string>();
for (const page of newPages) {
  const others = (set?: Set<string>) => [...(set ?? [])].filter((f) => f !== page.file && !(isTcf(page.file) && isTcf(f)));
  for (const sentence of modelSentences(page)) {
    const list = words(sentence);
    if (list.length < SENTENCE_MIN || SET_PHRASES.has(list.join(" "))) continue;
    const found = others(known.get(list.join(" ")));
    if (found.length > 0) problems.add(`${page.file}: sentence "${sentence}" also in ${found[0]}`);
  }
  for (const text of texts(page)) {
    const all = words(text);
    for (let i = 0; i + RUN <= all.length; i++) {
      const key = all.slice(i, i + RUN).join(" ");
      const found = others(runs.get(key));
      if (found.length > 0) problems.add(`${page.file}: "${key}" also in ${found[0]}`);
    }
  }
  for (const name of names(page)) {
    if (new RegExp(`(?<![\\p{L}])${name}(?![\\p{L}])`, "u").test(readingText)) {
      problems.add(`${page.file}: the name "${name}" is used in a reading text`);
    }
  }
}

console.log("Synopses of the new pages:");
for (const page of newPages) console.log(`  ${page.file}: ${String(page.data.synopsis ?? "")}`);
console.log("Synopses of the reading texts:");
for (const page of corpus.filter((p) => p.isReading)) {
  console.log(`  ${page.file}: ${String(page.data.synopsis ?? page.data.description ?? page.data.title ?? "")}`);
}
console.log(`\n${newPages.length} new page(s) checked against ${corpus.length - newPages.length} others.`);
for (const problem of problems) console.log(`  ${problem}`);
console.log(problems.size === 0 ? "Repeat check OK." : `Repeat check: ${problems.size} problem(s).`);
process.exitCode = problems.size === 0 ? 0 : 1;
