// The "common mistakes" and "dialogues" content checks, run by validate:content. The per-file rules
// (lengths, sections, access by order, question counts) are in lib/mistakes.ts and lib/dialogues.ts;
// this adds what needs the whole site: unique ids, real lesson ids, unique order, and published ids
// that never disappear (lib/generated/section-published-ids.json: npm run build:section-ids).
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { LEVELS } from "../lib/lessons.ts";
import { parseMistake, readMistakeSources, type Mistake } from "../lib/mistakes.ts";
import { parseDialogue, readDialogueSources, type Dialogue } from "../lib/dialogues.ts";

export const SECTION_PUBLISHED_FILE = path.join(process.cwd(), "lib", "generated", "section-published-ids.json");
export const SECTION_IDS_COMMAND = "npm run build:section-ids";

export type SectionIds = { pages: string[]; items: string[] };

export type SectionOptions = {
  /** Lesson and reading ids: a page's id must not collide, and lesson links must be real. */
  lessonIds?: Set<string>;
  pageIds?: Set<string>;
  /** Lesson, reading exercise and vocab ids. */
  itemIds?: Set<string>;
  publishedFile?: string;
};

export function sectionIds(mistakes: Mistake[], dialogues: Dialogue[]): SectionIds {
  return {
    pages: [...mistakes.map((m) => m.id), ...dialogues.map((d) => d.meta.id)].sort(),
    items: [...mistakes.flatMap((m) => m.exercises.map((e) => e.id)), ...dialogues.flatMap((d) => [...d.questions.map((q) => q.id), ...d.vocab.map((v) => v.id)])].sort(),
  };
}

export function validateSections(mistakesDir: string | null, dialoguesDir: string | null, options: SectionOptions = {}) {
  const errors: string[] = [];
  const mistakes: Mistake[] = [];
  const dialogues: Dialogue[] = [];
  const lessonIds = options.lessonIds ?? new Set<string>();
  const pages = new Set([...lessonIds, ...(options.pageIds ?? [])]);
  const items = new Set(options.itemIds ?? []);
  const claim = (set: Set<string>, id: string, file: string) => {
    if (set.has(id)) errors.push(`${file}: duplicate id "${id}"`);
    set.add(id);
  };

  const numbers = new Set<number>();
  for (const src of mistakesDir ? readMistakeSources(mistakesDir) : []) {
    const file = `mistakes ${src.file}`;
    const { mistake, errors: fileErrors } = parseMistake(src);
    errors.push(...fileErrors.map((e) => `${file}: ${e}`));
    if (!mistake) continue;
    mistakes.push(mistake);
    claim(pages, mistake.id, file);
    for (const e of mistake.exercises) claim(items, e.id, file);
    if (numbers.has(mistake.number)) errors.push(`${file}: number ${mistake.number} is already used`);
    numbers.add(mistake.number);
    if (mistake.lesson && !lessonIds.has(mistake.lesson)) errors.push(`${file}: "lesson" points to an unknown lesson "${mistake.lesson}"`);
  }

  const orders = new Set<string>();
  for (const src of dialoguesDir ? readDialogueSources(dialoguesDir) : []) {
    const file = `dialogues ${src.file}`;
    const { dialogue, errors: fileErrors } = parseDialogue(src);
    errors.push(...fileErrors.map((e) => `${file}: ${e}`));
    if (!dialogue) continue;
    dialogues.push(dialogue);
    claim(pages, dialogue.meta.id, file);
    for (const x of [...dialogue.questions, ...dialogue.vocab]) claim(items, x.id, file);
    const key = `${dialogue.meta.level} ${dialogue.meta.order}`;
    if (orders.has(key)) errors.push(`${file}: order ${dialogue.meta.order} is already used in ${dialogue.meta.level}`);
    orders.add(key);
    for (const l of dialogue.meta.lessons) if (!lessonIds.has(l)) errors.push(`${file}: "lessons" points to an unknown lesson "${l}"`);
  }

  if (options.publishedFile) {
    const rel = path.relative(process.cwd(), options.publishedFile);
    if (!fs.existsSync(options.publishedFile)) errors.push(`${rel} is missing. Run: ${SECTION_IDS_COMMAND}`);
    else {
      const published = JSON.parse(fs.readFileSync(options.publishedFile, "utf8")) as SectionIds;
      const now = sectionIds(mistakes, dialogues);
      for (const k of ["pages", "items"] as const) {
        const current = new Set(now[k]);
        const listed = new Set(published[k]);
        const gone = published[k].filter((id) => !current.has(id));
        const fresh = now[k].filter((id) => !listed.has(id));
        if (gone.length) errors.push(`${gone.length} published mistake/dialogue id(s) no longer exist (ids are permanent): ${gone.slice(0, 8).join(", ")}`);
        if (fresh.length) errors.push(`${fresh.length} mistake/dialogue id(s) aren't published yet: ${fresh.slice(0, 8).join(", ")}. Run: ${SECTION_IDS_COMMAND}`);
      }
    }
  }
  return { mistakes, dialogues, errors, levels: LEVELS };
}

// CLI: rewrite the published-ids file from the content (ids are only ever added).
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = process.cwd();
  const { mistakes, dialogues } = validateSections(path.join(root, "content", "mistakes"), path.join(root, "content", "dialogues"));
  const now = sectionIds(mistakes, dialogues);
  const old: SectionIds = fs.existsSync(SECTION_PUBLISHED_FILE) ? JSON.parse(fs.readFileSync(SECTION_PUBLISHED_FILE, "utf8")) : { pages: [], items: [] };
  const merged = { pages: [...new Set([...old.pages, ...now.pages])].sort(), items: [...new Set([...old.items, ...now.items])].sort() };
  fs.writeFileSync(SECTION_PUBLISHED_FILE, JSON.stringify(merged, null, 1) + "\n");
  console.log(`Wrote ${path.relative(root, SECTION_PUBLISHED_FILE)}: ${merged.pages.length} pages, ${merged.items.length} items.`);
}
