// The reading section (docs/plans/reading.md): original French texts, each with 6 comprehension
// questions. The only place that knows readings live on disk, in content/reading/<level>/<slug>.mdx.
//
// - listReadings() and getReadingMeta() give metadata only (title, level, type, access, length):
//   safe for listings, page shells and SEO.
// - loadReadingFull() reads a text's paragraphs, questions and glossary, and only with a
//   ReadingAccess, which only lib/reading-gate.ts creates (free texts at once; premium texts after
//   the server-side access check in lib/reading-access.ts). Premium text, questions and glossary
//   therefore never reach a page without access (scripts/reading-imports.test.ts and
//   scripts/reading-bundle.test.ts check the import graph and the build output).
//
// Imported by scripts under plain Node (type stripping), like lib/lessons.ts: no path aliases, no
// server-only import (lib/reading-access.ts is the server-only entry for pages).
import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import { LEVELS, levelToSlug, parseExercises, SLUG_PATTERN, type Level } from "./lessons.ts";
import type { FillInExercise, MultipleChoiceExercise } from "./types.ts";
import { countWords } from "./word-count.ts";

// ---------- The fixed rules (owner, docs/plans/reading.md) ----------

export const READING_DIR = path.join(process.cwd(), "content", "reading");

/** A text's source file, relative to the project root with "/" (the sitemap's lastModified key). */
export const readingSourcePath = (r: { level: Level; slug: string }) => `content/reading/${levelToSlug(r.level)}/${r.slug}.mdx`;

/** Target length in words per level; a text must be within ±15% of it (see targetWords for the new free texts). */
export const TARGET_WORDS: Record<Level, number> = { A1: 150, A2: 250, B1: 400, B2: 550, C1: 700, C2: 850 };
export const WORD_TOLERANCE = 0.15;

/**
 * Texts per level (5 each at first; Prompt 94 added texts 6 to 10 for A1, A2 and B1, Prompt 95 for B2,
 * C1 and C2; Prompt 122 added five free texts to A1 and A2, placed after the first four, so the
 * premium texts there moved to orders 10 to 15; Prompt 126 did the same for B1 and B2, after the first
 * two, so their premium texts moved to orders 8 to 15; Prompt 128 added five premium texts each to A1,
 * A2 and B1, at orders 16 to 20, and Prompt 129 to B2 (16 to 20), C1 and C2 (11 to 15)), and how many of
 * them (the first by order) are free.
 * Every text after the free ones is premium.
 */
export const TEXTS_PER_LEVEL: Record<Level, number> = { A1: 20, A2: 20, B1: 20, B2: 20, C1: 15, C2: 15 };
export const FREE_PER_LEVEL: Record<Level, number> = { A1: 9, A2: 9, B1: 7, B2: 7, C1: 0, C2: 0 };
const MAX_TEXTS_PER_LEVEL = Math.max(...Object.values(TEXTS_PER_LEVEL));

/** The first free texts of each level, written at the level's target (A1 1–4, A2 1–4, B1 1–2, B2 1–2). */
const FIRST_FREE_PER_LEVEL: Record<Level, number> = { A1: 4, A2: 4, B1: 2, B2: 2, C1: 0, C2: 0 };

/** Free texts added after the first ones (Prompt 122: A1 and A2 texts 5 to 9; Prompt 126:
 * B1 and B2 texts 3 to 7) target 250 words, ±15%. */
export const NEW_FREE_TARGET_WORDS = 250;

/** A text's target length: 250 for the free texts added after the first ones, else the level's target. */
export function targetWords(level: Level, order?: number): number {
  const newFree = order !== undefined && order > FIRST_FREE_PER_LEVEL[level] && order <= FREE_PER_LEVEL[level];
  return newFree ? NEW_FREE_TARGET_WORDS : TARGET_WORDS[level];
}

/**
 * Phone numbers in a text must come from the ranges France's regulator keeps for fiction: Arcep
 * decision 2018-0881 as modified (the national numbering plan, version of 1 January 2026), "Numéros pour
 * oeuvres audiovisuelles": the numbers starting with these six digits, which Arcep never assigns and
 * which "peuvent être utilisés comme numéros de téléphone dans des fictions".
 */
export const FICTION_PHONE_PREFIXES = ["01 99 00", "02 61 91", "03 53 01", "04 65 71", "05 36 49", "06 39 98"] as const;

/** French phone numbers in a text: 0X XX XX XX XX (spaces, dots, hyphens or none), +33 or 0033 forms. */
const FRENCH_PHONE = /(?<![0-9])(?:(?:\+|00)33[\s. -]?(?:\(0\)[\s. -]?)?|0)[1-9](?:[\s. -]?[0-9]{2}){4}(?![0-9])/g;

export function frenchPhoneNumbers(text: string): string[] {
  return [...text.matchAll(FRENCH_PHONE)].map((m) => m[0]);
}

/** True when a French number (any format above) is in one of the fiction ranges. */
export function isFictionPhoneNumber(n: string): boolean {
  let digits = n.replace(/\D/g, "");
  if (digits.startsWith("0033")) digits = digits.slice(4);
  else if (n.trim().startsWith("+")) digits = digits.slice(2);
  const national = "0" + digits.replace(/^0/, "");
  return FICTION_PHONE_PREFIXES.some((p) => national.startsWith(p.replace(/ /g, "")));
}

export const QUESTIONS_PER_TEXT = 6;
export const MAX_GLOSSARY = 8;

export const TEXT_TYPES = ["story", "email", "message", "notice", "advert", "letter", "article", "opinion", "interview", "blog"] as const;
export type TextType = (typeof TEXT_TYPES)[number];

/** Everyday topics only: no politics, religion, elections, wars or divisive social issues. */
export const TOPICS = [
  "daily-life", "home-and-neighbours", "food-and-cooking", "shopping", "travel-and-holidays", "transport",
  "city-and-village-life", "work-habits", "studies", "hobbies-and-sport", "nature-and-weather", "health-habits",
  "technology-in-daily-life", "culture-and-leisure", "festivals-and-traditions", "animals",
] as const;
export type Topic = (typeof TOPICS)[number];

export const ACCESS = ["free", "premium"] as const;
export type ReadingAccessLevel = (typeof ACCESS)[number];

/** The question types readings use (docs/plans/reading.md, section 2): no new type. */
export const READING_QUESTION_TYPES = ["multiple-choice", "fill-in"] as const;

/** Vrai / Faux / On ne sait pas questions use exactly these options, in this order. */
export const TRUE_FALSE_OPTIONS = ["Vrai", "Faux", "On ne sait pas"] as const;
export const NOT_IN_TEXT = "On ne sait pas";

/** A question's prompt starts with one of these French instructions. */
export const INSTRUCTIONS = [
  "Choisissez la bonne réponse.",
  "Vrai, faux ou on ne sait pas ?",
  "Relevez dans le texte",
  "Répondez en un mot.",
  "Répondez en quelques mots.",
  "Complétez avec un mot du texte.",
  "Quelle phrase du texte",
  "Indiquez",
] as const;

// ---------- Types ----------

export type ReadingMeta = {
  id: string; // permanent: reading-<level>-<words>; never derived from the filename
  slug: string;
  href: string;
  title: string; // French
  description: string; // English, one short sentence (listings, the locked page, SEO)
  level: Level;
  order: number; // 1 to TEXTS_PER_LEVEL[level] within the level
  textType: TextType;
  topic: Topic;
  access: ReadingAccessLevel;
  words: number;
};

/** A question: a lesson exercise (multiple-choice or fill-in) that points into the text. */
export type ReadingQuestion = (MultipleChoiceExercise | FillInExercise) & {
  /** The paragraph (1-based) the answer is in; the feedback links to it. */
  paragraph?: number;
  /** The text's exact words that support the answer; absent only for an "On ne sait pas" answer. */
  evidence?: string;
};

/** A word above the level, glossed under the text: the French and its English meaning. */
export type GlossaryItem = { id: string; fr: string; en: string; pron?: string };

/** A parsed reading file (validator and scripts). Pages never receive it. */
export type Reading = { meta: ReadingMeta; paragraphs: string[]; questions: ReadingQuestion[]; glossary: GlossaryItem[] };

/** Proof that the server allowed this text to be read. Only lib/reading-gate.ts creates it. */
export type ReadingAccess = { readonly grant: "reading-access"; readonly readingId: string };

/** The text, questions and glossary. Only loadReadingFull returns it, and only with a ReadingAccess. */
export type ReadingFull = {
  readonly kind: "reading-full";
  readonly meta: ReadingMeta;
  readonly paragraphs: string[];
  readonly questions: ReadingQuestion[];
  readonly glossary: GlossaryItem[];
};

/** A premium reading text's public preview: first 2 paragraphs and up to 4 glossary items, no questions. */
export type ReadingPreview = {
  readonly kind: "reading-preview";
  readonly meta: ReadingMeta;
  readonly paragraphs: string[];
  readonly glossary: GlossaryItem[];
};

export type ReadingSource = { file: string; folder: string; slug: string; data: Record<string, unknown>; content: string };

// ---------- Reading and parsing ----------

/** `dir` overrides the content folder (the validator and the tests use fixtures). */
export function readReadingSources(dir?: string): ReadingSource[] {
  return LEVELS.flatMap((level) => {
    const folder = levelToSlug(level);
    // The site path is written out literally so the bundler only traces content/reading.
    const folderPath = dir ? path.join(/*turbopackIgnore: true*/ dir, folder) : path.join(process.cwd(), "content", "reading", folder);
    if (!fs.existsSync(folderPath)) return [];
    return fs
      .readdirSync(folderPath)
      .filter((file) => file.endsWith(".mdx"))
      .map((file) => {
        const { data, content } = matter(fs.readFileSync(path.join(folderPath, file), "utf8"));
        return { file: `${folder}/${file}`, folder, slug: file.replace(/\.mdx$/, ""), data, content };
      });
  });
}

/** Markdown the body may use: paragraphs with *italics* and **bold**. Nothing else (no headings, lists, links or components). */
const FORBIDDEN_LINE = /^\s*(#|<|>|\||[-+*]\s|\d+\.\s|import\s|export\s)/;
const LINK = /\[[^\]]*\]\([^)]*\)/;

/** The body's paragraphs as plain text (emphasis markers removed, whitespace collapsed). */
export function bodyParagraphs(content: string): string[] {
  return content
    .replace(/\r\n/g, "\n")
    .split(/\n\s*\n/)
    .map((p) => plainText(p))
    .filter((p) => p !== "");
}

/** Plain text for counting and matching: no emphasis markers, curly apostrophes as ', one space. */
export function plainText(s: string): string {
  return s
    .normalize("NFC")
    .replace(/\*\*|__/g, "")
    .replace(/(?<![\p{L}\p{N}])[*_]|[*_](?![\p{L}\p{N}])/gu, "")
    .replace(/[’‘ʼ]/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

const isText = (v: unknown): v is string => typeof v === "string" && v.trim() !== "";

/** Checks one file. Returns the parsed reading, or the problems found. */
export function parseReading(src: ReadingSource): { reading?: Reading; errors: string[] } {
  const d = src.data;
  const errors: string[] = [];

  for (const key of ["id", "title", "description"]) if (!isText(d[key])) errors.push(`"${key}" is missing or empty`);
  if (!LEVELS.includes(d.level as Level)) errors.push(`"level" must be one of ${LEVELS.join(", ")} (got ${JSON.stringify(d.level)})`);
  else if (levelToSlug(d.level as Level) !== src.folder) errors.push(`"level" is ${d.level} but the file is in the ${src.folder}/ folder`);
  const levelSlug = LEVELS.includes(d.level as Level) ? levelToSlug(d.level as Level) : src.folder;
  if (isText(d.id)) {
    if (!SLUG_PATTERN.test(d.id)) errors.push(`"id" must be lowercase letters, digits and hyphens (got "${d.id}")`);
    else if (!d.id.startsWith(`reading-${levelSlug}-`) || d.id.length <= `reading-${levelSlug}-`.length) {
      errors.push(`"id" must start with "reading-${levelSlug}-" (got "${d.id}")`);
    }
  }
  if (!SLUG_PATTERN.test(src.slug)) errors.push(`filename must be lowercase letters, digits and hyphens (got "${src.slug}.mdx")`);
  const maxOrder = LEVELS.includes(d.level as Level) ? TEXTS_PER_LEVEL[d.level as Level] : MAX_TEXTS_PER_LEVEL;
  if (!Number.isInteger(d.order) || (d.order as number) < 1 || (d.order as number) > maxOrder) {
    errors.push(`"order" must be a whole number from 1 to ${maxOrder} (got ${JSON.stringify(d.order)})`);
  }
  if (!TEXT_TYPES.includes(d.textType as TextType)) errors.push(`"textType" must be one of ${TEXT_TYPES.join(", ")} (got ${JSON.stringify(d.textType)})`);
  if (!TOPICS.includes(d.topic as Topic)) errors.push(`"topic" must be one of ${TOPICS.join(", ")} (got ${JSON.stringify(d.topic)})`);
  if (!ACCESS.includes(d.access as ReadingAccessLevel)) errors.push(`"access" must be "free" or "premium" (got ${JSON.stringify(d.access)})`);
  if (!Number.isInteger(d.words) || (d.words as number) < 1) errors.push(`"words" must be the text's word count (got ${JSON.stringify(d.words)})`);

  // The body: paragraphs only.
  src.content.replace(/\r\n/g, "\n").split("\n").forEach((line, i) => {
    if (FORBIDDEN_LINE.test(line)) errors.push(`body line ${i + 1}: only paragraphs of text are allowed (no headings, lists, quotes, tables, components or imports)`);
    if (LINK.test(line)) errors.push(`body line ${i + 1}: links aren't allowed in a reading text`);
  });
  const paragraphs = bodyParagraphs(src.content);
  if (!paragraphs.length) errors.push("the text is empty");

  const questions = parseExercises(d.exercises, errors, d.level) as ReadingQuestion[];
  for (const [i, q] of questions.entries()) {
    const where = `exercises[${i}] (${q.id})`;
    const raw = q as unknown as Record<string, unknown>;
    if (raw.paragraph !== undefined && (!Number.isInteger(raw.paragraph) || (raw.paragraph as number) < 1)) errors.push(`${where}: "paragraph" must be a paragraph number (1 or more)`);
    if (raw.evidence !== undefined && !isText(raw.evidence)) errors.push(`${where}: "evidence" must be text`);
  }

  const glossary = parseGlossary(d.glossary, errors);

  if (errors.length) return { errors };
  const level = d.level as Level;
  return {
    errors,
    reading: {
      meta: {
        id: d.id as string,
        slug: src.slug,
        href: `/reading/${levelToSlug(level)}/${src.slug}`,
        title: d.title as string,
        description: d.description as string,
        level,
        order: d.order as number,
        textType: d.textType as TextType,
        topic: d.topic as Topic,
        access: d.access as ReadingAccessLevel,
        words: d.words as number,
      },
      paragraphs,
      questions,
      glossary,
    },
  };
}

/** glossary is optional: each item needs id, fr and en; pron is optional. */
function parseGlossary(value: unknown, errors: string[]): GlossaryItem[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    errors.push(`"glossary" must be a list`);
    return [];
  }
  return value.flatMap((item, i): GlossaryItem[] => {
    const g = (item ?? {}) as Record<string, unknown>;
    const where = `glossary[${i}]${isText(g.id) ? ` (${g.id})` : ""}`;
    const missing = ["id", "fr", "en"].filter((k) => !isText(g[k]));
    if (missing.length) errors.push(`${where}: missing ${missing.map((k) => `"${k}"`).join(", ")}`);
    if (g.pron !== undefined && !isText(g.pron)) errors.push(`${where}: "pron" must be text`);
    const extra = Object.keys(g).filter((k) => !["id", "fr", "en", "pron"].includes(k));
    if (extra.length) errors.push(`${where}: unexpected field(s) ${extra.join(", ")}`);
    return missing.length ? [] : [g as GlossaryItem];
  });
}

/** The text's word count, by the site's one rule (lib/word-count.ts). */
export function readingWordCount(paragraphs: string[]): number {
  return countWords(paragraphs.join("\n"));
}

/** The allowed word range for a level, or for text `order` of it (±15% of its target, whole words). */
export function wordRange(level: Level, order?: number): { min: number; max: number } {
  const t = targetWords(level, order);
  return { min: Math.ceil(t * (1 - WORD_TOLERANCE)), max: Math.floor(t * (1 + WORD_TOLERANCE)) };
}

/** Free or premium by order: the first FREE_PER_LEVEL texts of each level are free. */
export function expectedAccess(level: Level, order: number): ReadingAccessLevel {
  return order <= FREE_PER_LEVEL[level] ? "free" : "premium";
}

// ---------- Site API (metadata for listings; the full text only with access) ----------

type ReadingIndex = { readings: ReadingMeta[]; fileById: Map<string, { folder: string; slug: string }> };
let cached: ReadingIndex | null = null;

function load(): ReadingIndex {
  if (cached) return cached;
  const parsed = readReadingSources().map((src) => ({ src, ...parseReading(src) }));
  const broken = parsed.filter((p) => p.errors.length);
  if (broken.length) {
    throw new Error(`Invalid reading files (run npm run validate:content):\n${broken.map((p) => `  ${p.src.file}: ${p.errors.join("; ")}`).join("\n")}`);
  }
  const readings = parsed.map((p) => p.reading!).sort((a, b) => compareReadings(a.meta, b.meta));
  // Metadata only is kept: the text, questions and glossary are read again by loadReadingFull.
  const index: ReadingIndex = {
    readings: readings.map((r) => r.meta),
    fileById: new Map(readings.map((r) => [r.meta.id, { folder: levelToSlug(r.meta.level), slug: r.meta.slug }])),
  };
  if (process.env.NODE_ENV === "production") cached = index;
  return index;
}

export function compareReadings(a: Pick<ReadingMeta, "level" | "order">, b: Pick<ReadingMeta, "level" | "order">): number {
  return LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level) || a.order - b.order;
}

/** Every reading's metadata, in level and order: no text, questions or glossary. */
export function listReadings(): ReadingMeta[] {
  return load().readings;
}

/** Metadata only: safe for the page shell, generateMetadata and links. */
export function getReadingMeta(levelSlug: string, slug: string): ReadingMeta | null {
  if (!SLUG_PATTERN.test(slug)) return null;
  return load().readings.find((r) => levelToSlug(r.level) === levelSlug && r.slug === slug) ?? null;
}

/**
 * Reads one text's paragraphs, questions and glossary from disk. Requires a ReadingAccess, which only
 * lib/reading-gate.ts creates. `dir` overrides the content folder (tests use fixtures).
 */
export function loadReadingFull(access: ReadingAccess, dir?: string): ReadingFull {
  if (access?.grant !== "reading-access" || typeof access.readingId !== "string") throw new Error("loadReadingFull needs a ReadingAccess");
  const src = readReadingSources(dir).find((s) => s.data.id === access.readingId);
  if (!src) throw new Error(`Unknown reading id: ${access.readingId}`);
  const { reading, errors } = parseReading(src);
  if (!reading) throw new Error(`Invalid reading ${src.file}: ${errors.join("; ")}`);
  return { kind: "reading-full", meta: reading.meta, paragraphs: reading.paragraphs, questions: reading.questions, glossary: reading.glossary };
}

/**
 * The public preview of a reading text: its first 2 French paragraphs and up to 4 glossary items
 * (prioritizing words used in those paragraphs, with no questions or remaining paragraphs).
 */
export function loadReadingPreview(meta: ReadingMeta, dir?: string): ReadingPreview {
  let src: ReadingSource | undefined;
  if (!dir) {
    const file = load().fileById.get(meta.id);
    if (file) {
      const filePath = path.join(READING_DIR, file.folder, `${file.slug}.mdx`);
      const { data, content } = matter(fs.readFileSync(filePath, "utf8"));
      src = { file: `${file.folder}/${file.slug}.mdx`, folder: file.folder, slug: file.slug, data, content };
    }
  } else {
    src = readReadingSources(dir).find((s) => s.data.id === meta.id);
  }
  if (!src) throw new Error(`Unknown reading id: ${meta.id}`);
  const { reading, errors } = parseReading(src);
  if (!reading) throw new Error(`Invalid reading ${src.file}: ${errors.join("; ")}`);
  const paragraphs = reading.paragraphs.slice(0, 2);
  const previewText = paragraphs.join(" ").toLowerCase();
  const bare = (fr: string) => fr.toLowerCase().replace(/^(?:(?:une|un|les|le|la|des|du|de)\s+|l')/, "");
  const matched = reading.glossary.filter((g) => previewText.includes(bare(g.fr)) || previewText.includes(g.fr.toLowerCase()));
  const glossary = (matched.length > 0 ? matched : reading.glossary.slice(0, 3)).slice(0, 4);
  return { kind: "reading-preview", meta: reading.meta, paragraphs, glossary };
}
