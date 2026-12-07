// The reading section's content checks (docs/plans/reading.md, section 6), run by validate:content.
// Exported for scripts/validate-content.ts and the tests (scripts/reading.test.ts).
//
// Errors (they fail the build):
// - folder layout, frontmatter, and the body (paragraphs only);
// - ids: the reading id (reading-<level>-…), question ids <id>-ex001 … -ex006 and glossary ids
//   <id>-g001 …, unique across readings, lessons, exercises and vocab, within the database limits;
//   published ids may never disappear (lib/generated/reading-published-ids.json, like vocab ids);
// - length: "words" equals the count (lib/word-count.ts), within ±15% of the target: the level's, or 250
//   for the free texts added after the first ones (targetWords in lib/reading.ts);
// - exactly 6 questions, multiple-choice or fill-in only, with the mix (a Vrai / Faux / On ne sait pas,
//   another multiple-choice, a fill-in); Vrai / Faux options exactly as fixed;
// - in French: every prompt starts with a fixed French instruction, every explanation names the
//   paragraph (« §2 : … ») or says the text doesn't say, and no common English word appears;
// - every answer's "evidence" is in the text word for word (in its "paragraph"); only an
//   "On ne sait pas" answer has none;
// - glossary: at most 8 words;
// - access: the first texts of each level by order are free (A1 9, A2 9, B1 2, B2 2), the rest premium;
//   at most TEXTS_PER_LEVEL texts per level (A1 and A2 15, the others 10), orders unique; levels
//   listed as complete have exactly that many;
// - topics: "topic" from the allowed list, and no banned-topic word in any text, question or glossary;
// - phone numbers: any French phone number is in a range Arcep keeps for fiction (FICTION_PHONE_PREFIXES).
// Warnings: a glossary word not found in the text.
import fs from "node:fs";
import path from "node:path";
import { LEVELS, levelToSlug, type Level } from "../lib/lessons.ts";
import {
  expectedAccess,
  FICTION_PHONE_PREFIXES,
  frenchPhoneNumbers,
  INSTRUCTIONS,
  isFictionPhoneNumber,
  MAX_GLOSSARY,
  NOT_IN_TEXT,
  parseReading,
  plainText,
  QUESTIONS_PER_TEXT,
  READING_QUESTION_TYPES,
  readingWordCount,
  readReadingSources,
  TEXTS_PER_LEVEL,
  TRUE_FALSE_OPTIONS,
  wordRange,
  type Reading,
} from "../lib/reading.ts";

export type ReadingTotals = { readings: number; questions: number };
export type PublishedReadingIds = { readings: string[]; questions: string[]; glossary: string[] };

export type ReadingValidationOptions = {
  /** Lesson ids, and lesson exercise and vocab ids: a reading's ids must not collide with them. */
  lessonIds?: Set<string>;
  itemIds?: Set<string>;
  /** Fail unless every published id still exists and every id is published (the real site). */
  publishedFile?: string;
  /** Fail unless the readings have exactly these totals (the real site; fixtures leave it out). */
  expectedTotals?: ReadingTotals;
  /** Levels that must have all their texts (TEXTS_PER_LEVEL; filled in as rollout steps add texts). */
  completeLevels?: readonly Level[];
};

export type ReadingValidationResult = { readings: Reading[]; totals: ReadingTotals; errors: string[]; warnings: string[] };

export const PUBLISH_COMMAND = "npm run build:reading-ids";
const MAX_LESSON_ID = 120; // apply_progress (0006)
const MAX_ITEM_ID = 160;

/** Common English words that never belong in a French question, option or explanation. */
const ENGLISH = /(?<![\p{L}'])(the|and|which|what|this|that|is|are|of|true|false|with|answer|wrong|text|paragraph|because|choose|find|word)(?![\p{L}'])/iu;

/**
 * Banned topics (politics, religion, elections, wars, divisive social issues): French and English
 * words, matched at the start of a word (a trailing * allows any ending). A match fails the build;
 * rephrase the text, even where the word is harmless in context.
 */
export const BANNED_WORDS = [
  // politics and elections
  "élection*", "électora*", "scrutin*", "suffrage*", "politique*", "politicien*", "gouvernement*", "ministre*", "député*",
  "sénat*", "parlement*", "président de la république", "parti politique", "manifestant*",
  "election*", "electoral*", "politic*", "government*", "minister*", "parliament*", "senator*",
  // religion
  "religion*", "religieu*", "église*", "mosquée*", "synagogue*", "dieu", "dieux", "prière*", "islam*", "musulman*",
  "chrétien*", "catholique*", "protestant*", "juif", "juive*", "juifs", "bouddhis*", "church*", "mosque*", "god", "pray*",
  // wars and violence
  "guerre*", "armée*", "militaire*", "soldat*", "bombard*", "attentat*", "terroris*", "war", "wars", "army", "armies", "military", "soldier*",
  // divisive social issues
  "immigration*", "immigré*", "migrant*", "réfugié*", "avortement*", "euthanasie*", "peine de mort", "racism*", "raciste*",
  "colonisation*", "immigra*", "refugee*", "abortion*", "euthanasia*", "death penalty",
] as const;

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const BANNED_RE = BANNED_WORDS.map((w) => ({
  word: w,
  re: new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(w.replace(/\*$/, ""))}${w.endsWith("*") ? "" : "(?![\\p{L}\\p{N}])"}`, "iu"),
}));

/** The banned words found in a piece of text. */
export function bannedWordsIn(text: string): string[] {
  const t = text.normalize("NFC").replace(/[’‘ʼ]/g, "'");
  return BANNED_RE.filter((b) => b.re.test(t)).map((b) => b.word);
}

const norm = (s: string) => plainText(s).toLowerCase();

export function readPublishedReadingIds(file: string): PublishedReadingIds | null {
  if (!fs.existsSync(file)) return null;
  const data = JSON.parse(fs.readFileSync(file, "utf8")) as Partial<PublishedReadingIds>;
  return { readings: data.readings ?? [], questions: data.questions ?? [], glossary: data.glossary ?? [] };
}

/** The ids the readings define now, sorted. */
export function readingIds(readings: Reading[]): PublishedReadingIds {
  return {
    readings: readings.map((r) => r.meta.id).sort(),
    questions: readings.flatMap((r) => r.questions.map((q) => q.id)).sort(),
    glossary: readings.flatMap((r) => r.glossary.map((g) => g.id)).sort(),
  };
}

export function validateReadings(readingDir: string | null, options: ReadingValidationOptions = {}): ReadingValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const readings: Reading[] = [];
  const fileOf = new Map<Reading, string>();

  if (readingDir && fs.existsSync(readingDir)) {
    const levelFolders = new Set(LEVELS.map(levelToSlug));
    for (const entry of fs.readdirSync(readingDir, { withFileTypes: true })) {
      if (entry.isDirectory() && !levelFolders.has(entry.name)) errors.push(`reading ${entry.name}/: unknown folder. Texts go in ${[...levelFolders].join(", ")}.`);
      else if (entry.isFile() && entry.name.endsWith(".mdx")) errors.push(`reading ${entry.name}: text is not inside a level folder (move it to e.g. a1/).`);
    }
    for (const src of readReadingSources(readingDir)) {
      const { reading, errors: fileErrors } = parseReading(src);
      for (const e of fileErrors) errors.push(`reading ${src.file}: ${e}`);
      if (reading) {
        readings.push(reading);
        fileOf.set(reading, `reading ${src.file}`);
      }
    }
  }

  // Ids: unique across readings and lessons; question and glossary ids unique site-wide.
  const lessonIds = options.lessonIds ?? new Set<string>();
  const itemIds = options.itemIds ?? new Set<string>();
  const seenIds = new Map<string, string>();
  const seenItems = new Map<string, string>();
  for (const r of readings) {
    const file = fileOf.get(r)!;
    const id = r.meta.id;
    if (lessonIds.has(id)) errors.push(`${file}: id "${id}" is already a lesson id`);
    if (seenIds.has(id)) errors.push(`${file}: duplicate id "${id}" (also used by ${seenIds.get(id)})`);
    else seenIds.set(id, file);
    if (id.length > MAX_LESSON_ID) errors.push(`${file}: id "${id}" is longer than ${MAX_LESSON_ID} characters (the database limit)`);
    for (const item of [...r.questions.map((q) => q.id), ...r.glossary.map((g) => g.id)]) {
      if (itemIds.has(item)) errors.push(`${file}: "${item}" is already a lesson exercise or vocab id`);
      if (seenItems.has(item)) errors.push(`${file}: duplicate id "${item}" (also used by ${seenItems.get(item)})`);
      else seenItems.set(item, file);
      if (item.length > MAX_ITEM_ID) errors.push(`${file}: "${item}" is longer than ${MAX_ITEM_ID} characters`);
    }
  }

  // Per level: at most TEXTS_PER_LEVEL texts, unique orders, free by order; complete levels have them all.
  for (const level of LEVELS) {
    const inLevel = readings.filter((r) => r.meta.level === level);
    const max = TEXTS_PER_LEVEL[level];
    if (inLevel.length > max) errors.push(`reading ${levelToSlug(level)}/: ${inLevel.length} texts, at most ${max} in ${level}`);
    const byOrder = new Map<number, string>();
    for (const r of inLevel) {
      const file = fileOf.get(r)!;
      if (byOrder.has(r.meta.order)) errors.push(`${file}: order ${r.meta.order} is already used in ${level} by ${byOrder.get(r.meta.order)}`);
      else byOrder.set(r.meta.order, file);
      const want = expectedAccess(level, r.meta.order);
      if (r.meta.access !== want) errors.push(`${file}: access is "${r.meta.access}", but text ${r.meta.order} of ${level} must be "${want}"`);
    }
    if (options.completeLevels?.includes(level) && inLevel.length !== max) {
      errors.push(`reading ${levelToSlug(level)}/: ${inLevel.length} texts, but ${level} is complete: it needs exactly ${max}`);
    }
  }

  for (const r of readings) checkReading(r, fileOf.get(r)!, errors, warnings);

  // Published ids never disappear, and every id is published (lib/generated/reading-published-ids.json).
  if (options.publishedFile) {
    const published = readPublishedReadingIds(options.publishedFile);
    const now = readingIds(readings);
    const rel = path.relative(process.cwd(), options.publishedFile);
    if (!published) errors.push(`${rel} is missing. Run: ${PUBLISH_COMMAND}`);
    else {
      for (const k of ["readings", "questions", "glossary"] as const) {
        const current = new Set(now[k]);
        const gone = published[k].filter((id) => !current.has(id));
        if (gone.length) errors.push(`${gone.length} published reading ${k} id(s) no longer exist (ids are permanent): ${gone.slice(0, 8).join(", ")}`);
        const listed = new Set(published[k]);
        const fresh = now[k].filter((id) => !listed.has(id));
        if (fresh.length) errors.push(`${fresh.length} reading ${k} id(s) aren't published yet: ${fresh.slice(0, 8).join(", ")}. Run: ${PUBLISH_COMMAND}`);
      }
    }
  }

  const totals: ReadingTotals = { readings: readings.length, questions: readings.reduce((n, r) => n + r.questions.length, 0) };
  if (options.expectedTotals) {
    const want = options.expectedTotals;
    if (totals.readings !== want.readings || totals.questions !== want.questions) {
      errors.push(
        `reading totals are ${totals.readings} texts and ${totals.questions} questions, expected ${want.readings} and ${want.questions}. ` +
          `If texts were added on purpose, update EXPECTED_READING_TOTALS in scripts/validate-content.ts.`,
      );
    }
  }
  return { readings, totals, errors, warnings };
}

/** One text's own checks: length, questions, French, evidence, glossary, banned topics and phone numbers. */
function checkReading(r: Reading, file: string, errors: string[], warnings: string[]): void {
  const { meta, paragraphs, questions, glossary } = r;

  // Length.
  const count = readingWordCount(paragraphs);
  if (meta.words !== count) errors.push(`${file}: "words" is ${meta.words}, but the text has ${count} words (lib/word-count.ts)`);
  const { min, max } = wordRange(meta.level, meta.order);
  if (count < min || count > max) errors.push(`${file}: ${count} words; ${meta.level} text ${meta.order} needs ${min} to ${max} (±15% of the target)`);

  // Questions: 6, with fixed ids, types and the mix.
  if (questions.length !== QUESTIONS_PER_TEXT) errors.push(`${file}: ${questions.length} questions; every text has exactly ${QUESTIONS_PER_TEXT}`);
  let trueFalse = 0;
  let otherChoice = 0;
  let fillIn = 0;
  const text = norm(paragraphs.join(" "));
  questions.forEach((q, i) => {
    const want = `${meta.id}-ex${String(i + 1).padStart(3, "0")}`;
    const where = `${file}: ${q.id}`;
    if (q.id !== want) errors.push(`${file}: question ${i + 1} has id "${q.id}", expected "${want}" (ids are <id>-ex001 to -ex006, in order)`);
    if (!(READING_QUESTION_TYPES as readonly string[]).includes(q.type)) {
      errors.push(`${where}: type "${q.type}"; reading questions are ${READING_QUESTION_TYPES.join(" or ")}`);
      return;
    }
    const isTrueFalse = q.prompt.startsWith("Vrai, faux ou on ne sait pas ?");
    const options = q.type === "multiple-choice" ? q.options : [];
    if (isTrueFalse || options.some((o) => (TRUE_FALSE_OPTIONS as readonly string[]).includes(o))) {
      if (q.type !== "multiple-choice" || JSON.stringify(options) !== JSON.stringify(TRUE_FALSE_OPTIONS)) {
        errors.push(`${where}: a Vrai / Faux / On ne sait pas question is multiple-choice with options exactly ${JSON.stringify(TRUE_FALSE_OPTIONS)}`);
      } else if (!isTrueFalse) errors.push(`${where}: Vrai / Faux options need the prompt "Vrai, faux ou on ne sait pas ? …"`);
      else trueFalse++;
    } else if (q.type === "multiple-choice") otherChoice++;
    else fillIn++;

    // French.
    if (!INSTRUCTIONS.some((ins) => q.prompt.startsWith(ins))) {
      errors.push(`${where}: the prompt must start with a French instruction (${INSTRUCTIONS.map((x) => `"${x}"`).join(", ")})`);
    }
    const notInText = q.answers.length === 1 && q.answers[0] === NOT_IN_TEXT;
    if (!/^§\d+ : /.test(q.explanation) && !(notInText && q.explanation.startsWith("Le texte ne dit pas"))) {
      errors.push(`${where}: the explanation must name the paragraph (« §2 : … »)${notInText ? ' or start "Le texte ne dit pas"' : ""}`);
    }
    for (const [field, value] of [["prompt", q.prompt], ["explanation", q.explanation], ...options.map((o) => ["option", o]), ...q.answers.map((a) => ["answer", a])] as [string, string][]) {
      const m = ENGLISH.exec(value);
      if (m) errors.push(`${where}: the ${field} has the English word "${m[1]}" (questions and explanations are in French)`);
    }

    // Evidence: the answer is in the text.
    if (notInText) {
      if (q.evidence !== undefined) errors.push(`${where}: an "On ne sait pas" answer has no evidence (the text doesn't say)`);
    } else if (q.evidence === undefined || q.paragraph === undefined) {
      errors.push(`${where}: needs "evidence" (the text's exact words that support the answer) and "paragraph"`);
    } else {
      const ev = norm(q.evidence);
      if (q.paragraph < 1 || q.paragraph > paragraphs.length) errors.push(`${where}: paragraph ${q.paragraph}, but the text has ${paragraphs.length}`);
      else if (!norm(paragraphs[q.paragraph - 1]).includes(ev)) {
        errors.push(`${where}: the evidence isn't in paragraph ${q.paragraph} word for word${text.includes(ev) ? " (it's in another paragraph)" : ""}: "${q.evidence}"`);
      }
      const named = /^§(\d+) : /.exec(q.explanation);
      if (named && Number(named[1]) !== q.paragraph) errors.push(`${where}: the explanation names §${named[1]}, but "paragraph" is ${q.paragraph}`);
    }
  });
  if (questions.length === QUESTIONS_PER_TEXT && (trueFalse < 1 || otherChoice < 1 || fillIn < 1)) {
    errors.push(`${file}: the questions need at least one Vrai / Faux / On ne sait pas, one other multiple-choice and one fill-in (has ${trueFalse}, ${otherChoice}, ${fillIn})`);
  }

  // Glossary.
  if (glossary.length > MAX_GLOSSARY) errors.push(`${file}: ${glossary.length} glossary words; at most ${MAX_GLOSSARY}`);
  glossary.forEach((g, i) => {
    const want = `${meta.id}-g${String(i + 1).padStart(3, "0")}`;
    if (g.id !== want) errors.push(`${file}: glossary ${i + 1} has id "${g.id}", expected "${want}"`);
    const word = norm(g.fr).replace(/^(?:(?:une|un|les|le|la|des|du|de|se)\s+|[ls]')/, "");
    if (!text.includes(word)) warnings.push(`${file}: glossary word "${g.fr}" isn't found in the text as written`);
  });

  // Banned topics, everywhere in the text, questions and glossary.
  const fields: [string, string][] = [
    ["title", meta.title],
    ["description", meta.description],
    ...paragraphs.map((p, i) => [`§${i + 1}`, p] as [string, string]),
    ...questions.flatMap((q) => [[q.id, [q.prompt, q.explanation, ...(q.type === "multiple-choice" ? q.options : []), ...q.answers].join(" ")]] as [string, string][]),
    ...glossary.map((g) => [g.id, `${g.fr} ${g.en}`] as [string, string]),
  ];
  for (const [where, value] of fields) {
    const found = bannedWordsIn(value);
    if (found.length) errors.push(`${file}: ${where} has a banned-topic word (${found.join(", ")}): no politics, religion, elections, wars or divisive social issues`);
  }

  // Phone numbers: only the ranges France's regulator keeps for fiction (lib/reading.ts).
  const withEvidence: [string, string][] = [...fields, ...questions.map((q) => [q.id, q.evidence ?? ""] as [string, string])];
  for (const [where, value] of withEvidence) {
    for (const n of frenchPhoneNumbers(value)) {
      if (!isFictionPhoneNumber(n)) {
        errors.push(`${file}: ${where} has the phone number "${n}"; use one Arcep keeps for fiction (${FICTION_PHONE_PREFIXES.join(", ")}, then 4 digits)`);
      }
    }
  }
}
