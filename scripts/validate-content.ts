// Checks every lesson's frontmatter and the links between lessons.
// Run: npm run validate:content            (also runs automatically before npm run build)
// Or:  node --experimental-strip-types scripts/validate-content.ts [lessons-dir] [syllabus.md]
//
// Ids listed in docs/syllabus.md count as "planned". `related` and <LessonLink>
// may point to planned ids that have no file yet; `prerequisites` may not.
//
// Exits with code 1 if anything is wrong. Warnings are printed but don't fail.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  CONTENT_DIR,
  LEVELS,
  levelIndex,
  levelToSlug,
  parseLesson,
  PROGRESS_INDEX_FILE,
  readLessonSources,
  readSyllabus,
  SLUG_PATTERN,
  sortLessons,
  type Lesson,
  type LessonMeta,
} from "../lib/lessons.ts";
import { progressIndexProblem } from "./build-progress-index.ts";
import { knownPathsProblem } from "./build-known-paths.ts";
import { buildReviewFiles, REVIEW_FILES, REVIEW_REGENERATE_COMMAND, staleReviewFiles, type ReviewFiles } from "./build-review-cards.ts";
import { checkCards, type ReviewTotals } from "../lib/review-catalogue.ts";
import { READING_DIR } from "../lib/reading.ts";
import type { Level } from "../lib/lessons.ts";
import { validateReadings, type ReadingTotals } from "./validate-reading.ts";
import { checkPlanClaims } from "../lib/plan-features.ts";
import { SECTION_PUBLISHED_FILE, validateSections } from "./validate-sections.ts";
import { SAMPLE_LESSONS } from "../lib/free-levels.ts";
import { PLACEMENT_QUESTIONS } from "../lib/placement-questions.ts";
import { PLACEMENT_PUBLISHED_FILE, readPublishedPlacementIds, validatePlacement } from "./validate-placement.ts";
import { getTenses, TENSES_FILE } from "../lib/tenses-data.ts";
import { validateTenses } from "./validate-tenses.ts";
import { parseTcf } from "../lib/tcf.ts";
import { TCF_PUBLISHED_FILE, tcfIdProblems } from "./build-tcf-ids.ts";

export const SYLLABUS_FILE = path.join(process.cwd(), "docs", "syllabus.md");

export type ContentTotals = { lessons: number; exercises: number; writingTasks: number };
export type ValidationResult = {
  lessonCount: number;
  totals: ContentTotals;
  reviewTotals: ReviewTotals;
  readingTotals: ReadingTotals;
  errors: string[];
  warnings: string[];
};
export type ValidationOptions = {
  /** Fail unless the committed progress index (lib/generated/progress-index.json) matches the lessons. */
  progressIndexFile?: string;
  /** Fail unless the content has exactly these totals (the real site; fixtures leave it out). */
  expectedTotals?: ContentTotals;
  /** Fail unless the committed review cards and published ids (lib/generated/review-*.json) match the lessons. */
  reviewFiles?: ReviewFiles;
  /** Fail unless the review catalogue has exactly these totals. */
  expectedReviewTotals?: ReviewTotals;
  /** The reading texts' folder (docs/plans/reading.md); left out, there are no readings. */
  readingDir?: string;
  /** Fail unless every published reading id still exists and every id is published. */
  readingPublishedFile?: string;
  /** Fail unless the readings have exactly these totals (the real site). */
  expectedReadingTotals?: ReadingTotals;
  /** Levels whose 5 reading texts must all exist. */
  completeReadingLevels?: readonly Level[];
  /** Check the pricing card's numbers ("220+ lessons", "All 110 reading texts") against the content (the real site). */
  checkPlanClaims?: boolean;
  /** The common mistakes and dialogues folders (scripts/validate-sections.ts); left out, there are none. */
  mistakesDir?: string;
  dialoguesDir?: string;
  sectionPublishedFile?: string;
  /** Check the placement test's questions (lib/placement-questions.ts) against this published-ids file. */
  placementPublishedFile?: string;
  /** Check the C1 tense reference (/tenses) in this file. */
  tensesFile?: string;
  /** The TCF section's folder (lib/tcf.ts); left out, there is none. */
  tcfDir?: string;
  /** The published TCF ids (lib/generated/tcf-published-ids.json); left out, ids aren't checked. */
  tcfPublishedFile?: string;
};

/** The site's content today (docs/plans/progress.md, section 2). Change it here when lessons are added. */
export const EXPECTED_TOTALS: ContentTotals = { lessons: 326, exercises: 4620, writingTasks: 25 };

/**
 * The reading texts today (docs/plans/reading.md): step 2 wrote A1, A2 and B1, step 3 wrote B2, C1 and C2
 * (30 texts, 180 questions), Prompt 94 added texts 6 to 10 for A1, A2 and B1 (45 texts, 270
 * questions), Prompt 95 texts 6 to 10 for B2, C1 and C2, all premium (60 texts, 360 questions), and
 * Prompt 122 five free texts each for A1 and A2, placed after the first four (70 texts, 420 questions),
 * Prompt 126 five free texts each for B1 and B2, placed after the first two (80 texts, 480 questions),
 * Prompt 128 five premium texts each for A1, A2 and B1, at orders 16 to 20 (95 texts, 570 questions),
 * and Prompt 129 five premium texts each for B2 (orders 16 to 20), C1 and C2 (orders 11 to 15) (110 texts,
 * 660 questions; every level complete: TEXTS_PER_LEVEL in lib/reading.ts).
 * The in-between state: step 2 (A1 to B1) set 15 texts and 90 questions and listed A1, A2
 * and B1 in COMPLETE_READING_LEVELS; step 3 (B2 to C2) set 30 and 180 and listed every level. Until
 * a level is listed, it may have fewer texts than TEXTS_PER_LEVEL, but never more, and each text's
 * access must already follow the rule by its order.
 */
export const EXPECTED_READING_TOTALS: ReadingTotals = { readings: 110, questions: 660 };
export const COMPLETE_READING_LEVELS: readonly Level[] = ["A1", "A2", "B1", "B2", "C1", "C2"];

/** The reading ids published so far (never removed): regenerate with npm run build:reading-ids. */
export const READING_PUBLISHED_FILE = path.join(process.cwd(), "lib", "generated", "reading-published-ids.json");

/** The review catalogue today (docs/plans/review.md, decision 3). Change it here when vocab is added. */
export const EXPECTED_REVIEW_TOTALS: ReviewTotals = { vocab: 5228, eligible: 4855, cards: 4817 };

// Database limits from apply_progress (supabase/migrations/0016_progress_no_answers.sql). Progress v2
// stores one record per lesson or reading text, so there is no per-exercise cap.
const MAX_LESSON_ID = 120;
// Exercise ids (0006) and vocab ids, which become card ids (0008), share the 160-character limit.
const MAX_ITEM_ID = 160;
const DB_CAPS = { lessons: 600, writingTasks: 200 } as const; // rows per learner
const MAX_RUN_TOTAL = 1000; // a run's total (its graded exercises) is 1 to 1,000

export function validateContent(lessonsDir: string, syllabusFile: string, options: ValidationOptions = {}): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const planned = new Set(readSyllabus(syllabusFile).map((p) => p.id));

  // 1. Folder layout: every lesson must live in a level folder.
  const levelFolders = new Set(LEVELS.map(levelToSlug));
  for (const entry of fs.readdirSync(lessonsDir, { withFileTypes: true })) {
    if (entry.isDirectory() && !levelFolders.has(entry.name)) {
      errors.push(`${entry.name}/: unknown folder. Lessons go in ${[...levelFolders].join(", ")}.`);
    } else if (entry.isFile() && entry.name.endsWith(".mdx")) {
      errors.push(`${entry.name}: lesson is not inside a level folder (move it to e.g. a1/).`);
    }
  }

  // 2. Each file's frontmatter.
  const lessons: LessonMeta[] = [];
  const fileOf = new Map<LessonMeta, string>();
  const bodyOf = new Map<LessonMeta, string>();
  const fullOf = new Map<LessonMeta, Lesson>();
  for (const src of readLessonSources(lessonsDir)) {
    const { lesson, errors: fileErrors } = parseLesson(src);
    for (const e of fileErrors) errors.push(`${src.file}: ${e}`);
    if (lesson) {
      lessons.push(lesson.meta);
      fileOf.set(lesson.meta, src.file);
      bodyOf.set(lesson.meta, src.content);
      fullOf.set(lesson.meta, lesson);
    }
  }

  // 3. Duplicate ids.
  const byId = new Map<string, LessonMeta>();
  for (const l of lessons) {
    const existing = byId.get(l.id);
    if (existing) errors.push(`${fileOf.get(l)}: duplicate id "${l.id}" (also used by ${fileOf.get(existing)})`);
    else byId.set(l.id, l);
  }

  // 3b. Lesson id length: apply_progress (0006) accepts 1 to 120 characters.
  for (const l of lessons) {
    if (l.id.length > MAX_LESSON_ID) errors.push(`${fileOf.get(l)}: lesson id "${l.id}" is longer than ${MAX_LESSON_ID} characters (the database limit)`);
  }

  // 4. Duplicate order numbers within a level.
  const byLevelOrder = new Map<string, LessonMeta>();
  for (const l of lessons) {
    const key = `${l.level}:${l.order}`;
    const existing = byLevelOrder.get(key);
    if (existing) {
      errors.push(`${fileOf.get(l)}: order ${l.order} is already used in ${l.level} by ${fileOf.get(existing)}`);
    } else byLevelOrder.set(key, l);
  }

  // 5. References. Prerequisites must be written lessons; related may also be planned ones.
  //    Prerequisites can't be at a higher level.
  for (const l of lessons) {
    const file = fileOf.get(l);
    for (const field of ["prerequisites", "related"] as const) {
      const seen = new Set<string>();
      for (const ref of l[field]) {
        if (seen.has(ref)) warnings.push(`${file}: "${ref}" is listed twice in ${field}`);
        seen.add(ref);
        if (ref === l.id) errors.push(`${file}: lists itself in ${field}`);
        else if (byId.has(ref)) continue;
        else if (!planned.has(ref)) {
          errors.push(`${file}: ${field} references unknown lesson id "${ref}" (no file, and not in the syllabus)`);
        } else if (field === "prerequisites") {
          errors.push(
            `${file}: prerequisite "${ref}" is planned in the syllabus but not written yet. Prerequisites must be written lessons.`,
          );
        }
      }
    }
    for (const ref of l.prerequisites) {
      const pre = byId.get(ref);
      if (!pre || pre === l) continue;
      if (levelIndex(pre.level) > levelIndex(l.level)) {
        errors.push(`${file}: prerequisite "${ref}" is ${pre.level}, higher than this ${l.level} lesson`);
      } else if (pre.level === l.level && pre.order > l.order) {
        warnings.push(`${file}: prerequisite "${ref}" (order ${pre.order}) comes after this lesson (order ${l.order})`);
      }
      if (l.related.includes(ref)) warnings.push(`${file}: "${ref}" is in both prerequisites and related`);
    }
  }

  // 6. Prerequisite cycles (depth-first search; "visiting" = on the current path).
  const state = new Map<string, "visiting" | "done">();
  const reportedCycles = new Set<string>();
  const visit = (id: string, trail: string[]) => {
    if (state.get(id) === "done") return;
    if (state.get(id) === "visiting") {
      const cycle = [...trail.slice(trail.indexOf(id)), id];
      const key = cycle.slice(0, -1).sort().join(",");
      if (!reportedCycles.has(key)) {
        reportedCycles.add(key);
        errors.push(`prerequisite cycle: ${cycle.join(" -> ")}`);
      }
      return;
    }
    state.set(id, "visiting");
    for (const ref of byId.get(id)?.prerequisites ?? []) if (byId.has(ref)) visit(ref, [...trail, id]);
    state.set(id, "done");
  };
  for (const id of byId.keys()) visit(id, []);

  // 7. In-text <LessonLink id="..." /> must point at a written or planned lesson.
  //    Attributes are read as quoted pairs, so a `text` value can't be mistaken for the id.
  const linkPattern = /<LessonLink\b((?:[^>"']|"[^"]*"|'[^']*')*)>/g;
  for (const l of lessons) {
    for (const match of bodyOf.get(l)!.matchAll(linkPattern)) {
      const attrs = new Map([...match[1].matchAll(/(\w+)=(?:"([^"]*)"|'([^']*)')/g)].map((a) => [a[1], a[2] ?? a[3]]));
      const ref = attrs.get("id");
      if (!ref) {
        errors.push(`${fileOf.get(l)}: <LessonLink> is missing its id`);
        continue;
      }
      if (attrs.has("text") && !attrs.get("text")!.trim()) {
        errors.push(`${fileOf.get(l)}: <LessonLink id="${ref}"> has an empty text prop`);
      }
      if (!byId.has(ref) && !planned.has(ref)) {
        errors.push(`${fileOf.get(l)}: <LessonLink id="${ref}"> points to an unknown lesson (no file, and not in the syllabus)`);
      }
    }
  }

  // 8. Units should be contiguous in order, otherwise prev/next jumps between units.
  for (const level of LEVELS) {
    const seq = sortLessons(lessons.filter((l) => l.level === level));
    const finished = new Set<string>();
    seq.forEach((l, i) => {
      if (i > 0 && seq[i - 1].unit !== l.unit) finished.add(seq[i - 1].unit);
      if (finished.has(l.unit)) warnings.push(`${fileOf.get(l)}: unit "${l.unit}" is split by lessons from another unit`);
    });
  }

  // 9. Vocab and exercise ids: right format, and unique across the whole site.
  const itemOwners = new Map<string, string>();
  for (const l of lessons) {
    const file = fileOf.get(l);
    const { vocab, exercises } = fullOf.get(l)!;
    const items = [
      ...vocab.map((v) => ({ id: v.id, kind: "vocab", suffix: /-v\d{3}$/ })),
      ...exercises.map((e) => ({ id: e.id, kind: "exercise", suffix: /-ex\d{3}$/ })),
    ];
    for (const { id, kind, suffix } of items) {
      if (!SLUG_PATTERN.test(id) || !suffix.test(id)) {
        errors.push(`${file}: ${kind} id "${id}" should look like "${l.id}${kind === "vocab" ? "-v001" : "-ex001"}"`);
      } else if (kind === "exercise" && !id.startsWith(`${l.id}-ex`)) {
        // Progress derives the lesson from this prefix, and apply_progress (0006) rejects any other id.
        errors.push(`${file}: exercise id "${id}" must be "${l.id}-ex" plus digits (progress uses the prefix)`);
      } else if (!id.startsWith(`${l.id}-`)) {
        warnings.push(`${file}: ${kind} id "${id}" doesn't start with this lesson's id "${l.id}"`);
      }
      if (id.length > MAX_ITEM_ID) {
        errors.push(`${file}: ${kind} id "${id}" is longer than ${MAX_ITEM_ID} characters (the database limit)`);
      }
      const owner = itemOwners.get(id);
      if (owner) errors.push(`${file}: ${kind} id "${id}" is already used in ${owner}`);
      else itemOwners.set(id, file!);
    }
  }

  // 10. <VocabTable /> needs vocab to show, and every vocab item should appear in some table.
  const tablePattern = /<VocabTable\b([^>]*?)\/?>/g;
  for (const l of lessons) {
    const file = fileOf.get(l);
    const { vocab } = fullOf.get(l)!;
    const shown = new Set<string>();
    for (const match of bodyOf.get(l)!.matchAll(tablePattern)) {
      const group = match[1].match(/\bgroup=["']([^"']+)["']/)?.[1];
      const rows = group ? vocab.filter((v) => v.group === group) : vocab;
      if (!rows.length) {
        errors.push(`${file}: <VocabTable${group ? ` group="${group}"` : ""} /> has no vocab items to show`);
      }
      for (const v of rows) shown.add(v.id);
    }
    const hidden = vocab.filter((v) => !shown.has(v.id));
    if (hidden.length) warnings.push(`${file}: vocab not shown in any <VocabTable />: ${hidden.map((v) => v.id).join(", ")}`);
  }

  // 11. "Source text" sections (a text to comment on or contract): C2 only, at most one per lesson,
  //     with French text lines (*…*) and an English translation line ((…)).
  for (const l of lessons) {
    const file = fileOf.get(l);
    const sections = bodyOf.get(l)!.split(/^(?=## )/m).filter((s) => /^## Source text\b/i.test(s));
    if (!sections.length) continue;
    if (l.level !== "C2") {
      errors.push(`${file}: "Source text" sections are only allowed at C2`);
      continue;
    }
    if (sections.length > 1) errors.push(`${file}: at most one "Source text" section per lesson (found ${sections.length})`);
    for (const s of sections) {
      const heading = s.split(/\r?\n/)[0].replace(/^## /, "").trim();
      const lines = s.split(/\r?\n/).slice(1).map((x) => x.trim());
      if (!lines.some((x) => /^\*[^*].*\*$/.test(x))) errors.push(`${file}: "${heading}" has no French text lines (*…*)`);
      if (!lines.some((x) => /^\(.+\)$/.test(x))) errors.push(`${file}: "${heading}" has no English translation line ((…))`);
    }
  }

  // 11b. Reading texts (docs/plans/reading.md, section 6): scripts/validate-reading.ts. Their ids may
  //      not collide with lesson ids or with lesson exercise and vocab ids.
  const reading = validateReadings(options.readingDir ?? null, {
    lessonIds: new Set(lessons.map((l) => l.id)),
    itemIds: new Set(itemOwners.keys()),
    publishedFile: options.readingPublishedFile,
    expectedTotals: options.expectedReadingTotals,
    completeLevels: options.completeReadingLevels,
  });
  errors.push(...reading.errors);
  warnings.push(...reading.warnings);

  // 11c. The pricing card's numbers (lib/plan-features.ts): "220+" at or below the B1–C2 lesson count,
  //      "All 110 reading texts" equal to the reading texts.
  // 11c. Common mistakes and dialogues: their ids may not collide with lessons or readings.
  if (options.mistakesDir || options.dialoguesDir) {
    errors.push(
      ...validateSections(options.mistakesDir ?? null, options.dialoguesDir ?? null, {
        lessonIds: new Set(lessons.map((l) => l.id)),
        pageIds: new Set(reading.readings.map((r) => r.meta.id)),
        itemIds: new Set([...itemOwners.keys(), ...reading.readings.flatMap((r) => [...r.questions.map((q) => q.id), ...r.glossary.map((g) => g.id)])]),
        publishedFile: options.sectionPublishedFile,
      }).errors,
    );
  }
  if (options.checkPlanClaims) {
    const paidLessons = lessons.filter((l) => l.level !== "A1" && l.level !== "A2").length;
    errors.push(...checkPlanClaims({ paidLessons, readingTexts: reading.totals.readings }));
    // "Plus one free sample lesson at B1, B2, C1 and C2": exactly one existing sample lesson per paid level.
    const samples = SAMPLE_LESSONS.map((id) => lessons.find((l) => l.id === id));
    SAMPLE_LESSONS.forEach((id, i) => {
      if (!samples[i]) errors.push(`lib/free-levels.ts: sample lesson "${id}" doesn't exist`);
    });
    const sampleLevels = samples.map((l) => l?.level).filter(Boolean).sort().join(",");
    if (sampleLevels !== "B1,B2,C1,C2") errors.push(`lib/free-levels.ts: expected one sample lesson each at B1, B2, C1 and C2, found ${sampleLevels || "none"}`);
  }

  // 11d. The placement test (/placement, Prompt 97): ids unique and stable, answers valid, levels even.
  if (options.placementPublishedFile) {
    errors.push(...validatePlacement(PLACEMENT_QUESTIONS, readPublishedPlacementIds(options.placementPublishedFile)));
  }

  // 11e. The C1 tense reference (/tenses, Prompt 102): scripts/validate-tenses.ts.
  if (options.tensesFile) errors.push(...validateTenses(getTenses(options.tensesFile)));

  // TCF section: unique ids, access and level values, required fields. No content yet is fine.
  if (options.tcfDir) {
    const tcf = parseTcf(options.tcfDir);
    errors.push(...tcf.errors.map((e) => `tcf ${e}`));
    if (options.tcfPublishedFile) errors.push(...tcfIdProblems(tcf.content, options.tcfPublishedFile));
    // So does a Tâche 3 run: its task's checklist.
    for (const p of tcf.content.prompt) {
      if (!tcf.content.checklist.some((c) => c.task === p.task)) errors.push(`tcf ${p.id}: no checklist for Tâche ${p.task}`);
    }
    // A simulator run needs its warm-up (4 to 6 items) and its task's checklist.
    for (const s of tcf.content.scenario) {
      const warmups = tcf.content.warmup.filter((w) => w.ref === s.id).length;
      if (warmups < 4 || warmups > 6) errors.push(`tcf ${s.id}: needs 4 to 6 warm-up items (found ${warmups})`);
      if (!tcf.content.checklist.some((c) => c.task === s.task)) errors.push(`tcf ${s.id}: no checklist for Tâche ${s.task}`);
    }
  }

  // 12. Progress (docs/plans/progress-v2.md): totals, the database limits, the committed index.
  //     One record per lesson or reading text (600 per learner), one per writing task (200), and a
  //     run's total of 1 to 1,000 graded exercises. At most one writing task per lesson is checked
  //     by lib/lessons.ts. There is no per-exercise cap (step 2).
  const totals: ContentTotals = { lessons: lessons.length, exercises: 0, writingTasks: 0 };
  for (const l of lessons) {
    let graded = 0;
    for (const e of fullOf.get(l)!.exercises) {
      if (e.type === "writing-task") totals.writingTasks += 1;
      else graded += 1;
    }
    totals.exercises += graded;
    if (graded > MAX_RUN_TOTAL) errors.push(`${fileOf.get(l)}: ${graded} graded exercises, over the ${MAX_RUN_TOTAL} a lesson record can hold (apply_progress)`);
  }
  const rows = { lessons: totals.lessons + reading.totals.readings, writingTasks: totals.writingTasks };
  for (const k of ["lessons", "writingTasks"] as const) {
    if (rows[k] > DB_CAPS[k]) {
      errors.push(`${rows[k]} ${k} (readings included) is over the per-learner database cap of ${DB_CAPS[k]} records (apply_progress)`);
    } else if (rows[k] >= DB_CAPS[k] * 0.8) {
      warnings.push(`${rows[k]} ${k} (readings included) is at least 80% of the per-learner database cap of ${DB_CAPS[k]} records (apply_progress)`);
    }
  }
  if (options.expectedTotals) {
    const want = options.expectedTotals;
    if (totals.lessons !== want.lessons || totals.exercises !== want.exercises || totals.writingTasks !== want.writingTasks) {
      errors.push(
        `totals changed: ${totals.lessons} lessons, ${totals.exercises} graded exercises, ${totals.writingTasks} writing tasks ` +
          `(expected ${want.lessons}, ${want.exercises}, ${want.writingTasks}). If the change is intended, update EXPECTED_TOTALS ` +
          `in scripts/validate-content.ts and run npm run build:progress-index.`,
      );
    }
  }
  if (options.progressIndexFile) {
    const problem = progressIndexProblem(lessonsDir, options.progressIndexFile, options.readingDir ?? null);
    if (problem) errors.push(problem);
  }

  // 13. Review cards (docs/plans/review.md, step 2): 0008's id rules, the required text, the
  //     committed catalogue, the published ids and the totals.
  const review = buildReviewFiles([...fullOf.values()], options.reviewFiles?.published ?? "");
  const { totals: reviewTotals } = review.catalogue;
  for (const p of checkCards([...review.catalogue.free, ...review.catalogue.paid])) errors.push(`review cards: ${p}`);
  if (options.reviewFiles) {
    for (const c of review.changes) {
      errors.push(`review ids: ${c}. Published ids are permanent: restore it (see lib/generated/review-published-ids.json).`);
    }
    const stale = staleReviewFiles(review, options.reviewFiles);
    if (stale.length && !review.changes.length) {
      errors.push(`review cards: ${stale.join(", ")} out of date with the lessons. Run: ${REVIEW_REGENERATE_COMMAND}`);
    }
  }
  if (options.expectedReviewTotals) {
    const want = options.expectedReviewTotals;
    if (reviewTotals.vocab !== want.vocab || reviewTotals.eligible !== want.eligible || reviewTotals.cards !== want.cards) {
      errors.push(
        `review totals changed: ${reviewTotals.vocab} vocab items, ${reviewTotals.eligible} eligible, ${reviewTotals.cards} cards ` +
          `(expected ${want.vocab}, ${want.eligible}, ${want.cards}). If the change is intended, update EXPECTED_REVIEW_TOTALS ` +
          `in scripts/validate-content.ts and run ${REVIEW_REGENERATE_COMMAND}.`,
      );
    }
  }

  return { lessonCount: lessons.length, totals, reviewTotals, readingTotals: reading.totals, errors, warnings };
}

// Checks the planned order in a syllabus for the given levels (e.g. ["b2"]): orders run 1..N with
// no gaps or repeats, units are contiguous, every prerequisite is planned and comes earlier, no more
// than six prerequisites (final reviews excepted), and no cycles. Used by test:content to keep the
// B2 order consistent after re-planning; validate:content itself doesn't run it.
export function checkSyllabusOrder(syllabusFile: string, levels: string[]): string[] {
  const errors: string[] = [];
  type Row = { order: number; id: string; level: string; unit: string; pre: string[] };
  const rows: Row[] = [];
  for (const line of fs.readFileSync(syllabusFile, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\|\s*(\d+)\s*\|\s*([abc][12]-[a-z0-9-]+)\s*\|[^|]*\|\s*([^|]*?)\s*\|[^|]*\|\s*([^|]*?)\s*\|/);
    if (!m) continue;
    rows.push({ order: Number(m[1]), id: m[2], level: m[2].slice(0, 2), unit: m[3], pre: m[4].split(",").map((p) => p.trim()).filter((p) => /^[abc][12]-/.test(p)) });
  }
  const byId = new Map(rows.map((r) => [r.id, r]));
  const rank = (lv: string) => ["a1", "a2", "b1", "b2", "c1", "c2"].indexOf(lv);
  for (const level of levels) {
    const lv = rows.filter((r) => r.level === level);
    lv.forEach((r, i) => {
      if (r.order !== i + 1) errors.push(`${r.id}: order ${r.order}, expected ${i + 1} (orders must run 1..N in table order)`);
      if (i > 0 && lv[i - 1].unit !== r.unit && lv.slice(0, i - 1).some((x) => x.unit === r.unit)) errors.push(`${r.id}: unit "${r.unit}" is split by another unit`);
      for (const p of r.pre) {
        const pre = byId.get(p);
        if (!pre) errors.push(`${r.id}: prerequisite ${p} isn't in the syllabus`);
        else if (rank(pre.level) > rank(r.level) || (pre.level === r.level && pre.order >= r.order)) errors.push(`${r.id}: prerequisite ${p} comes later`);
      }
      if (r.pre.length > 6 && !r.id.endsWith("review-final")) errors.push(`${r.id}: ${r.pre.length} prerequisites (max 6)`);
    });
    const state = new Map<string, "visiting" | "done">();
    const visit = (id: string, trail: string[]) => {
      if (state.get(id) === "done") return;
      if (state.get(id) === "visiting") { errors.push(`prerequisite cycle: ${[...trail, id].join(" -> ")}`); return; }
      state.set(id, "visiting");
      for (const p of byId.get(id)?.pre ?? []) if (byId.get(p)?.level === level) visit(p, [...trail, id]);
      state.set(id, "done");
    };
    for (const r of lv) visit(r.id, []);
  }
  return errors;
}

// CLI (skipped when another script imports this file).
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const lessonsDir = path.resolve(process.argv[2] ?? CONTENT_DIR);
  const syllabusFile = path.resolve(process.argv[3] ?? SYLLABUS_FILE);
  // The real content is held to its totals and its committed progress index; other folders aren't.
  const isSiteContent = lessonsDir === path.resolve(CONTENT_DIR);
  const { lessonCount, totals, reviewTotals, readingTotals, errors, warnings } = validateContent(
    lessonsDir,
    syllabusFile,
    isSiteContent
      ? {
          progressIndexFile: PROGRESS_INDEX_FILE,
          expectedTotals: EXPECTED_TOTALS,
          reviewFiles: REVIEW_FILES,
          expectedReviewTotals: EXPECTED_REVIEW_TOTALS,
          readingDir: READING_DIR,
          readingPublishedFile: READING_PUBLISHED_FILE,
          expectedReadingTotals: EXPECTED_READING_TOTALS,
          completeReadingLevels: COMPLETE_READING_LEVELS,
          checkPlanClaims: true,
          mistakesDir: path.join(process.cwd(), "content", "mistakes"),
          dialoguesDir: path.join(process.cwd(), "content", "dialogues"),
          sectionPublishedFile: SECTION_PUBLISHED_FILE,
          placementPublishedFile: PLACEMENT_PUBLISHED_FILE,
          tensesFile: TENSES_FILE,
          tcfDir: path.join(process.cwd(), "content", "tcf"),
          tcfPublishedFile: TCF_PUBLISHED_FILE,
        }
      : {},
  );

  // The proxy's list of existing paths (proxy.ts, lib/known-paths.ts) must match the content.
  if (isSiteContent) {
    const problem = knownPathsProblem();
    if (problem) errors.push(problem);
  }

  const rel = path.relative(process.cwd(), lessonsDir) || ".";
  for (const w of warnings) console.warn(`  warning  ${w}`);
  console.log(`Totals: ${totals.lessons} lessons, ${totals.exercises} graded exercises, ${totals.writingTasks} writing tasks.`);
  console.log(`Review: ${reviewTotals.vocab} vocab items, ${reviewTotals.eligible} eligible, ${reviewTotals.cards} cards.`);
  console.log(`Reading: ${readingTotals.readings} texts, ${readingTotals.questions} questions.`);
  if (isSiteContent) console.log(`Placement: ${PLACEMENT_QUESTIONS.length} questions.`);
  if (errors.length) {
    for (const e of errors) console.error(`  error    ${e}`);
    console.error(`\nContent check failed: ${errors.length} error(s) in ${rel}`);
    process.exit(1);
  }
  console.log(`Content OK: ${lessonCount} lesson(s) in ${rel}${warnings.length ? `, ${warnings.length} warning(s)` : ""}`);
}
