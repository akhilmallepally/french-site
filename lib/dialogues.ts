// "Dialogues" (docs/plans/mistakes-and-dialogues.md, section 2): speaker-labelled conversations with
// translations, vocab and comprehension questions. The only place that knows they live on disk, in
// content/dialogues/<level>/<slug>.mdx (everything in the frontmatter).
//
// Access, as for reading texts:
// - listDialogues() and getDialogueMeta() give metadata only: safe for listings, shells and SEO.
// - loadDialogueFull() gives the lines, vocab and questions, and only with a DialogueAccess, which
//   only lib/dialogue-gate.ts creates.
// - loadDialoguePreview() gives a paid dialogue's first lines (the public preview, as for reading).
//
// Imported by scripts under plain Node (type stripping): no path aliases, no server-only import.
import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import { LEVELS, levelToSlug, parseExercises, SLUG_PATTERN, type Level } from "./lessons.ts";
import type { Exercise } from "./types.ts";
import { countWords } from "./word-count.ts";

/** A dialogue's source file, relative to the project root with "/" (the sitemap's lastModified key). */
export const dialogueSourcePath = (d: { level: Level; slug: string }) => `content/dialogues/${levelToSlug(d.level)}/${d.slug}.mdx`;

export const DIALOGUES_PER_LEVEL = 8;
/** The first dialogues of each level, by order, are free (owner's decision). */
export const FREE_DIALOGUES_PER_LEVEL = 3;
/** An exchange is two lines (both speakers speak once). */
export const MIN_EXCHANGES: Record<Level, number> = { A1: 12, A2: 12, B1: 16, B2: 16, C1: 20, C2: 20 };
export const QUESTIONS_AT: Record<Level, number> = { A1: 5, A2: 5, B1: 6, B2: 6, C1: 6, C2: 6 };
export const VOCAB_RANGE = [8, 15] as const;
/** Questions are in English up to B1 and in French from B2. */
export const questionLanguage = (level: Level): "en" | "fr" => (LEVELS.indexOf(level) >= LEVELS.indexOf("B2") ? "fr" : "en");
/** Lines a signed-out or unpaid visitor sees of a paid dialogue (two exchanges). */
export const PREVIEW_LINES = 4;
export const expectedDialogueAccess = (order: number): DialogueAccessLevel => (order <= FREE_DIALOGUES_PER_LEVEL ? "free" : "premium");

export type DialogueAccessLevel = "free" | "premium";

export type DialogueMeta = {
  id: string; // permanent: dialogue-<level>-<words>
  slug: string;
  href: string;
  title: string;
  setting: string; // one or two English sentences: listings, the page, SEO
  level: Level;
  order: number; // 1 to 8 within the level
  access: DialogueAccessLevel;
  speakers: string[];
  register: "tu" | "vous" | "both";
  exchanges: number;
  lessons: string[]; // ids of the lessons it reuses
};

export type DialogueLine = { speaker: number; fr: string; en: string };
export type DialogueVocab = { id: string; fr: string; pron: string; en: string };

export type Dialogue = { meta: DialogueMeta; synopsis: string; lines: DialogueLine[]; vocab: DialogueVocab[]; questions: Exercise[] };

/** Proof that the server allowed this dialogue to be read. Only lib/dialogue-gate.ts creates it. */
export type DialogueAccess = { readonly grant: "dialogue-access"; readonly dialogueId: string };
export type DialogueFull = Dialogue & { readonly kind: "dialogue-full" };
export type DialoguePreview = { readonly kind: "dialogue-preview"; meta: DialogueMeta; lines: DialogueLine[] };

export type DialogueSource = { file: string; folder: string; slug: string; data: Record<string, unknown>; content: string };

/** `dir` overrides the content folder (tests use fixtures). */
export function readDialogueSources(dir?: string): DialogueSource[] {
  return LEVELS.flatMap((level) => {
    const folder = levelToSlug(level);
    // The site path is written out literally so the bundler only traces content/dialogues.
    const folderPath = dir ? path.join(/*turbopackIgnore: true*/ dir, folder) : path.join(process.cwd(), "content", "dialogues", folder);
    if (!fs.existsSync(folderPath)) return [];
    return fs
      .readdirSync(folderPath)
      .filter((file) => file.endsWith(".mdx"))
      .sort()
      .map((file) => {
        const { data, content } = matter(fs.readFileSync(path.join(folderPath, file), "utf8"));
        return { file: `${folder}/${file}`, folder, slug: file.replace(/\.mdx$/, ""), data, content };
      });
  });
}

const isText = (v: unknown): v is string => typeof v === "string" && v.trim() !== "";
const list = (v: unknown) => (Array.isArray(v) ? (v as Record<string, unknown>[]) : []);

export function parseDialogue(src: DialogueSource): { dialogue?: Dialogue; errors: string[] } {
  const d = src.data;
  const errors: string[] = [];
  for (const k of ["id", "title", "setting", "synopsis"]) if (!isText(d[k])) errors.push(`"${k}" is missing or empty`);
  const level = d.level as Level;
  if (!LEVELS.includes(level)) return { errors: [...errors, `"level" must be one of ${LEVELS.join(", ")}`] };
  if (levelToSlug(level) !== src.folder) errors.push(`"level" is ${level} but the file is in the ${src.folder}/ folder`);
  const prefix = `dialogue-${levelToSlug(level)}-`;
  if (isText(d.id) && !(SLUG_PATTERN.test(d.id) && d.id.startsWith(prefix))) errors.push(`"id" must start with "${prefix}" (got "${d.id}")`);
  if (!SLUG_PATTERN.test(src.slug)) errors.push(`filename must be lowercase letters, digits and hyphens (got "${src.slug}.mdx")`);
  const order = d.order as number;
  if (!Number.isInteger(order) || order < 1 || order > DIALOGUES_PER_LEVEL) errors.push(`"order" must be a whole number from 1 to ${DIALOGUES_PER_LEVEL}`);
  else if (d.access !== expectedDialogueAccess(order)) errors.push(`access is ${JSON.stringify(d.access)}, but dialogue ${order} must be "${expectedDialogueAccess(order)}"`);
  if (!["tu", "vous", "both"].includes(d.register as string)) errors.push(`"register" must be "tu", "vous" or "both"`);
  if (src.content.trim()) errors.push("the body must be empty: everything goes in the frontmatter");

  const speakers = Array.isArray(d.speakers) ? (d.speakers as unknown[]).filter(isText) : [];
  if (speakers.length < 2) errors.push(`"speakers" needs at least 2 names`);

  const lessons = Array.isArray(d.lessons) ? (d.lessons as unknown[]).filter(isText) : [];
  if (!lessons.length) errors.push(`"lessons" needs the id of at least one lesson it reuses`);

  const lines = list(d.lines).flatMap((l, i): DialogueLine[] => {
    const speaker = speakers.indexOf(l?.s as string);
    if (speaker < 0 || !isText(l.fr) || !isText(l.en)) {
      errors.push(`lines[${i}]: needs "s" (one of the speakers), "fr" and "en"`);
      return [];
    }
    return [{ speaker, fr: l.fr, en: l.en }];
  });
  const exchanges = Math.floor(lines.length / 2);
  if (exchanges < MIN_EXCHANGES[level]) errors.push(`${exchanges} exchanges; ${level} needs at least ${MIN_EXCHANGES[level]} (an exchange is two lines)`);
  speakers.forEach((s, i) => {
    if (!lines.some((l) => l.speaker === i)) errors.push(`speaker "${s}" has no line`);
  });

  const vocab = list(d.vocab).flatMap((v, i): DialogueVocab[] => {
    const missing = ["id", "fr", "pron", "en"].filter((k) => !isText(v?.[k]));
    if (missing.length) errors.push(`vocab[${i}]: missing ${missing.join(", ")}`);
    else if (!(v.id as string).startsWith(`${String(d.id)}-v`)) errors.push(`vocab[${i}]: id must start with "${String(d.id)}-v"`);
    return missing.length ? [] : [v as unknown as DialogueVocab];
  });
  if (vocab.length < VOCAB_RANGE[0] || vocab.length > VOCAB_RANGE[1]) errors.push(`"vocab" needs ${VOCAB_RANGE[0]} to ${VOCAB_RANGE[1]} words (got ${vocab.length})`);

  const questions = parseExercises(d.exercises, errors, level);
  if (questions.length !== QUESTIONS_AT[level]) errors.push(`needs exactly ${QUESTIONS_AT[level]} questions (got ${questions.length})`);
  for (const q of questions) {
    if (q.type !== "multiple-choice" && q.type !== "fill-in") errors.push(`${q.id}: questions are multiple-choice or fill-in`);
    if (!q.id.startsWith(`${String(d.id)}-ex`)) errors.push(`${q.id}: id must start with "${String(d.id)}-ex"`);
  }

  if (errors.length) return { errors };
  return {
    errors,
    dialogue: {
      meta: {
        id: d.id as string,
        slug: src.slug,
        href: `/dialogues/${levelToSlug(level)}/${src.slug}`,
        title: d.title as string,
        setting: d.setting as string,
        level,
        order,
        access: d.access as DialogueAccessLevel,
        speakers,
        register: d.register as DialogueMeta["register"],
        exchanges,
        lessons,
      },
      synopsis: d.synopsis as string,
      lines,
      vocab,
      questions,
    },
  };
}

/** French words spoken in a dialogue (the site's one counting rule). */
export const dialogueWordCount = (lines: DialogueLine[]) => countWords(lines.map((l) => l.fr).join("\n"));

function parsed(dir?: string): Dialogue[] {
  const all = readDialogueSources(dir).map((src) => ({ src, ...parseDialogue(src) }));
  const broken = all.filter((p) => p.errors.length);
  if (broken.length) {
    throw new Error(`Invalid dialogue files (run npm run validate:content):\n${broken.map((p) => `  ${p.src.file}: ${p.errors.join("; ")}`).join("\n")}`);
  }
  return all.map((p) => p.dialogue!).sort((a, b) => LEVELS.indexOf(a.meta.level) - LEVELS.indexOf(b.meta.level) || a.meta.order - b.meta.order);
}

let cached: DialogueMeta[] | null = null;

/** Every dialogue's metadata, in level and order: no lines, vocab or questions. */
export function listDialogues(dir?: string): DialogueMeta[] {
  if (!dir && cached) return cached;
  const metas = parsed(dir).map((x) => x.meta);
  if (!dir && process.env.NODE_ENV === "production") cached = metas;
  return metas;
}

export function getDialogueMeta(levelSlug: string, slug: string): DialogueMeta | null {
  if (!SLUG_PATTERN.test(slug)) return null;
  return listDialogues().find((x) => levelToSlug(x.level) === levelSlug && x.slug === slug) ?? null;
}

function one(id: string, dir?: string): Dialogue {
  const found = parsed(dir).find((x) => x.meta.id === id);
  if (!found) throw new Error(`Unknown dialogue id: ${id}`);
  return found;
}

/** The lines, vocab and questions. Requires a DialogueAccess, which only lib/dialogue-gate.ts creates. */
export function loadDialogueFull(access: DialogueAccess, dir?: string): DialogueFull {
  if (access?.grant !== "dialogue-access" || typeof access.dialogueId !== "string") throw new Error("loadDialogueFull needs a DialogueAccess");
  return { kind: "dialogue-full", ...one(access.dialogueId, dir) };
}

/** The public preview of a paid dialogue: its first lines. No vocab, no questions. */
export function loadDialoguePreview(meta: DialogueMeta, dir?: string): DialoguePreview {
  const d = one(meta.id, dir);
  return { kind: "dialogue-preview", meta: d.meta, lines: d.lines.slice(0, PREVIEW_LINES) };
}
