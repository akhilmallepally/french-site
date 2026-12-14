// "Common mistakes" (docs/plans/mistakes-and-dialogues.md, section 1): free pages, each about one
// error English speakers make in French. The only place that knows they live on disk, in
// content/mistakes/<slug>.mdx. Every page is public, so there's no access gate.
//
// Imported by scripts under plain Node (type stripping), like lib/lessons.ts: no path aliases.
import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import { LEVELS, parseExercises, SLUG_PATTERN, type Level } from "./lessons.ts";
import type { Exercise } from "./types.ts";
import { countWords } from "./word-count.ts";

/** The index's groups, in the order they're listed. */
export const MISTAKE_GROUPS = [
  { key: "gender", name: "Gender traps" },
  { key: "etre-avoir", name: "Être and avoir" },
  { key: "prepositions", name: "Prepositions" },
  { key: "word-order", name: "Word order" },
  { key: "tenses", name: "Tenses" },
  { key: "literal", name: "Literal translations from English" },
  { key: "spelling", name: "Spelling and pronunciation traps" },
  { key: "false-friends", name: "Embarrassing words and false friends" },
] as const;
export type MistakeGroup = (typeof MISTAKE_GROUPS)[number]["key"];

/** The quality floor: words of explanation (the body), not counting examples or the self-check. */
export const MIN_TEACHING_WORDS = 400;
export const EXAMPLES_RANGE = [5, 8] as const;
export const CHECK_RANGE = [4, 6] as const;
export const MISTAKE_CHECK_TYPES = ["multiple-choice", "fill-in", "translate", "error-correction"] as const;
/** The body's sections, in this order. */
export const MISTAKE_HEADINGS = ["Why it happens", "The rule", "Near misses"] as const;
export const MAX_SEO_TITLE = 45;
export const MAX_DESCRIPTION = 155;

export const mistakeSourcePath = (m: { slug: string }) => `content/mistakes/${m.slug}.mdx`;

export type MistakeExample = { fr: string; en: string };

export type Mistake = {
  id: string; // permanent: mistake-<words>
  slug: string;
  href: string;
  title: string; // short English name of the point (index, breadcrumbs)
  wrong: string;
  right: string;
  level: Level;
  group: MistakeGroup;
  number: number; // its number in the plan: the order within a group
  lesson: string | null; // the lesson it links to, or null
  synopsis: string; // one line, for the repeat check
  seoTitle: string;
  description: string;
  examples: MistakeExample[];
  exercises: Exercise[];
  body: string; // Markdown: the three sections
  words: number;
};

export type MistakeSource = { file: string; slug: string; data: Record<string, unknown>; content: string };

/** `dir` overrides the content folder (tests use fixtures). */
export function readMistakeSources(dir?: string): MistakeSource[] {
  // The site path is written out literally so the bundler only traces content/mistakes.
  const folder = dir ? path.join(/*turbopackIgnore: true*/ dir) : path.join(process.cwd(), "content", "mistakes");
  if (!fs.existsSync(folder)) return [];
  return fs
    .readdirSync(/*turbopackIgnore: true*/ folder)
    .filter((f) => f.endsWith(".mdx"))
    .sort()
    .map((file) => {
      const { data, content } = matter(fs.readFileSync(path.join(/*turbopackIgnore: true*/ folder, file), "utf8"));
      return { file, slug: file.replace(/\.mdx$/, ""), data, content };
    });
}

const isText = (v: unknown): v is string => typeof v === "string" && v.trim() !== "";

/** The body's words as a reader sees them: headings and Markdown markers aren't counted. */
export function teachingWords(body: string): number {
  return countWords(
    body
      .split(/\r?\n/)
      .filter((l) => !/^\s*#/.test(l) && !/^\s*\|?\s*[-:|\s]+\|?\s*$/.test(l))
      .join("\n")
      .replace(/^\s*-\s+/gm, "")
      .replace(/[*_`|]/g, " "),
  );
}

export function metaDescription(wrong: string, right: string, level: Level): string {
  const full = `Why English speakers say "${wrong}", what French says instead, with examples and a quick check. ${level}.`;
  return full.length <= MAX_DESCRIPTION ? full : `Why "${wrong}" is wrong in French and what to say instead: "${right}". ${level}.`;
}

export function parseMistake(src: MistakeSource): { mistake?: Mistake; errors: string[] } {
  const d = src.data;
  const errors: string[] = [];
  for (const k of ["id", "title", "wrong", "right", "synopsis"]) if (!isText(d[k])) errors.push(`"${k}" is missing or empty`);
  if (isText(d.id) && !(SLUG_PATTERN.test(d.id) && d.id.startsWith("mistake-"))) errors.push(`"id" must be "mistake-<words>" (got "${d.id}")`);
  if (!SLUG_PATTERN.test(src.slug)) errors.push(`filename must be lowercase letters, digits and hyphens (got "${src.file}")`);
  if (!LEVELS.includes(d.level as Level)) errors.push(`"level" must be one of ${LEVELS.join(", ")}`);
  if (!MISTAKE_GROUPS.some((g) => g.key === d.group)) errors.push(`"group" must be one of ${MISTAKE_GROUPS.map((g) => g.key).join(", ")}`);
  if (!Number.isInteger(d.number) || (d.number as number) < 1) errors.push(`"number" must be a whole number, 1 or more`);
  if (d.lesson !== null && !isText(d.lesson)) errors.push(`"lesson" must be a lesson id, or null`);
  if (d.seoTitle !== undefined && !(isText(d.seoTitle) && d.seoTitle.length <= MAX_SEO_TITLE)) errors.push(`"seoTitle" must be at most ${MAX_SEO_TITLE} characters`);

  const examples = Array.isArray(d.examples) ? (d.examples as Record<string, unknown>[]) : [];
  if (examples.length < EXAMPLES_RANGE[0] || examples.length > EXAMPLES_RANGE[1] || examples.some((e) => !isText(e?.fr) || !isText(e?.en))) {
    errors.push(`"examples" needs ${EXAMPLES_RANGE[0]} to ${EXAMPLES_RANGE[1]} items, each with "fr" and "en"`);
  }

  // Level undefined: every graded type is allowed here (the lesson rules that limit types by level don't apply).
  const exercises = parseExercises(d.exercises, errors, undefined);
  if (!errors.length) {
    if (exercises.length < CHECK_RANGE[0] || exercises.length > CHECK_RANGE[1]) errors.push(`needs ${CHECK_RANGE[0]} to ${CHECK_RANGE[1]} self-check items (got ${exercises.length})`);
    for (const e of exercises) {
      if (!(MISTAKE_CHECK_TYPES as readonly string[]).includes(e.type)) errors.push(`${e.id}: type must be one of ${MISTAKE_CHECK_TYPES.join(", ")}`);
      if (!e.id.startsWith(`${String(d.id)}-ex`)) errors.push(`${e.id}: id must start with "${String(d.id)}-ex"`);
    }
  }

  const body = src.content.replace(/\r\n/g, "\n").trim();
  const headings = [...body.matchAll(/^## (.+?)\s*$/gm)].map((m) => m[1]);
  if (headings.join("|") !== MISTAKE_HEADINGS.join("|")) errors.push(`the body needs exactly these headings, in order: ${MISTAKE_HEADINGS.join(", ")}`);
  if (/^\s*(import|export)\s|<[A-Za-z/]|\]\(/m.test(body)) errors.push("the body is plain Markdown: no components, imports or links");
  if (/—/.test(body)) errors.push("no em dashes");
  const words = teachingWords(body);
  if (words < MIN_TEACHING_WORDS) errors.push(`the explanation has ${words} words; the floor is ${MIN_TEACHING_WORDS}`);

  if (errors.length) return { errors };
  const level = d.level as Level;
  const wrong = d.wrong as string;
  const right = d.right as string;
  return {
    errors,
    mistake: {
      id: d.id as string,
      slug: src.slug,
      href: `/mistakes/${src.slug}`,
      title: d.title as string,
      wrong,
      right,
      level,
      group: d.group as MistakeGroup,
      number: d.number as number,
      lesson: (d.lesson as string | null) ?? null,
      synopsis: d.synopsis as string,
      seoTitle: (d.seoTitle as string | undefined) ?? `${right}, not ${wrong}`,
      description: metaDescription(wrong, right, level),
      examples: examples as MistakeExample[],
      exercises,
      body,
      words,
    },
  };
}

const groupIndex = (g: MistakeGroup) => MISTAKE_GROUPS.findIndex((x) => x.key === g);

let cached: Mistake[] | null = null;

/** Every mistake page, grouped in MISTAKE_GROUPS order, then by number. */
export function listMistakes(): Mistake[] {
  if (cached) return cached;
  const parsed = readMistakeSources().map((src) => ({ src, ...parseMistake(src) }));
  const broken = parsed.filter((p) => p.errors.length);
  if (broken.length) {
    throw new Error(`Invalid mistake files (run npm run validate:content):\n${broken.map((p) => `  ${p.src.file}: ${p.errors.join("; ")}`).join("\n")}`);
  }
  const list = parsed.map((p) => p.mistake!).sort((a, b) => groupIndex(a.group) - groupIndex(b.group) || a.number - b.number);
  if (process.env.NODE_ENV === "production") cached = list;
  return list;
}

export function getMistake(slug: string): Mistake | null {
  if (!SLUG_PATTERN.test(slug)) return null;
  return listMistakes().find((m) => m.slug === slug) ?? null;
}

/** Up to `max` other pages: the same group first, then the same level. Computed, never hand-written. */
export function relatedMistakes(m: Mistake, all: Mistake[] = listMistakes(), max = 3): Mistake[] {
  const others = all.filter((x) => x.id !== m.id);
  const sameGroup = others.filter((x) => x.group === m.group);
  const sameLevel = others.filter((x) => x.group !== m.group && x.level === m.level);
  return [...sameGroup, ...sameLevel].slice(0, max);
}
