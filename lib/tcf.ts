// The "TCF" section (docs/plans/tcf.md): preparation for the TCF speaking test, Tâche 2 and Tâche 3.
// The only place that knows the content lives on disk, in content/tcf/**/*.mdx. Each file is all
// frontmatter: `type` (one of TCF_KINDS) and `items`. A kind may be split over several files; items
// are shown in file path order, then in the order written.
//
// Access:
// - listTcf…() give public metadata only (ids, titles): safe for listings, shells and SEO.
// - loadTcfFree() gives the free items; loadTcfPreview() the public preview of the paid ones.
// - loadTcfFull() gives paid text, and only with a TcfAccess, which only lib/tcf-gate.ts creates.
// Server only: it reads files, so a client component can't import it. Pages reach paid text through
// lib/tcf-access.ts and pass it to client components as props.
//
// Imported by scripts under plain Node (type stripping): no path aliases, no server-only import.
import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import { parseExercises, SLUG_PATTERN } from "./lessons.ts";
import { TCF_LAUNCHED } from "./tcf-launch.ts";
import type { GradedExercise } from "./types.ts";

/**
 * The launch switch lives in lib/tcf-launch.ts (a bare constant, so the header, home, pricing and C1 code can
 * import it without pulling in this file, which reads content from disk). To launch: set it to true, run
 * `npm run build:known-paths`, commit both files. While it's false, a production build answers 404 for
 * every /tcf URL, keeps /tcf out of the sitemap, links nowhere to it and prerenders no TCF text; `next dev`
 * shows the pages. npm run test:tcf-gating flips the file for its launched build and puts it back.
 */
export { TCF_LAUNCHED };
/** Whether the /tcf pages render: once launched, and always in `next dev`. */
export const tcfVisible = () => TCF_LAUNCHED || process.env.NODE_ENV === "development";

export const TCF_KINDS = ["phrase", "template", "dialogue", "scenario", "prompt", "warmup", "checklist", "plan"] as const;
export const TCF_ACCESS_VALUES = ["free", "premium"] as const;
export const TCF_LEVELS = ["B2", "C1", "C2"] as const;

/** What a visitor without access sees of the paid content (owner's decisions, Prompt 157). */
export const TCF_PREVIEW = { phrases: 6, templates: 1, dialogueLines: 4, planDays: 3 } as const;
export const TCF_PLAN_DAYS = 20;

export type TcfKind = (typeof TCF_KINDS)[number];
export type TcfAccessLevel = (typeof TCF_ACCESS_VALUES)[number];
export type TcfLevel = (typeof TCF_LEVELS)[number];
export type TcfTask = 2 | 3;
export type TcfText = { fr: string; en: string };
/** In a model dialogue's French, **…** marks a key move. */

type Base = { id: string; access: TcfAccessLevel };

export type TcfPhrase = Base & {
  task: TcfTask;
  level: TcfLevel;
  category: string;
  fr: string;
  en: string;
  note?: string;
  example?: TcfText;
  /** Tâche 2 phrases say who is addressed (vous, tu); Tâche 3 phrases say how formal they are. */
  register?: "vous" | "tu" | "both" | "formal" | "neutral";
};
/** `text` marks its choices {1}, {2}…; `options[0]` fills {1}. `en` translates the frame. */
export type TcfFrame = { label: string; text: string; en: string; options: string[][]; optionsEn?: string[][] };
export type TcfTemplate = Base & { task: TcfTask; level: TcfLevel; title: string; frames: TcfFrame[] };
export type TcfLine = TcfText & { s: "examiner" | "candidate" };
/** A model dialogue (Tâche 2) or model answer (Tâche 3). `ref` is its scenario or prompt. */
export type TcfDialogue = Base & { task: TcfTask; slug: string; title: string; setting: string; ref?: string; lines: TcfLine[] };
/** A Tâche 2 situation. The English title is public; the rest of a premium one isn't. `model` is the slug of the model dialogue on the same topic. */
export type TcfScenario = Base & { task: 2; title: string; titleFr?: string; model?: string; register: "vous" | "tu"; role: string; situation: TcfText; opening: TcfText; points: TcfText[] };
/** A Tâche 3 opinion question with its follow-up. The title is public; the rest of a premium one isn't. */
export type TcfPrompt = Base & { task: 3; title: string; prompt: TcfText; followUp: TcfText };
/** A keyed item run before a simulation, through the exercise player. Same access as its `ref`. */
export type TcfWarmup = Base & { task: TcfTask; ref: string; exercise: GradedExercise };
/** One line of a task's self-rating checklist, rated 0, 1 or 2 after a simulator run. */
export type TcfChecklistItem = Base & { task: TcfTask; text: string };
/** One day of the combined 20-day plan. */
export type TcfPlanDay = Base & { day: number; title: string; tasks: string[] };

export type TcfContent = {
  phrase: TcfPhrase[];
  template: TcfTemplate[];
  dialogue: TcfDialogue[];
  scenario: TcfScenario[];
  prompt: TcfPrompt[];
  warmup: TcfWarmup[];
  checklist: TcfChecklistItem[];
  plan: TcfPlanDay[];
};

/** Proof that the server allowed this to be read: one item's id, or TCF_ALL. Only lib/tcf-gate.ts creates it. */
export type TcfAccess = { readonly grant: "tcf-access"; readonly scope: string };
/** The scope that stands for the whole paid section. */
export const TCF_ALL = "tcf-all";

export type TcfSource = { file: string; data: Record<string, unknown>; content: string };

/** `dir` overrides the content folder (tests use a temporary one). */
export function readTcfSources(dir?: string): TcfSource[] {
  // The site path is written out literally so the bundler only traces content/tcf.
  const root = dir ? path.resolve(/*turbopackIgnore: true*/ dir) : path.join(process.cwd(), "content", "tcf");
  if (!fs.existsSync(root)) return [];
  const walk = (folder: string): string[] =>
    fs.readdirSync(folder, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(folder, e.name)) : e.name.endsWith(".mdx") ? [path.join(folder, e.name)] : []));
  return walk(root)
    .map((full) => ({ full, file: path.relative(root, full).split(path.sep).join("/") }))
    .sort((a, b) => (a.file < b.file ? -1 : 1))
    .map(({ full, file }) => {
      const { data, content } = matter(fs.readFileSync(full, "utf8"));
      return { file, data, content };
    });
}

type Raw = Record<string, unknown>;

const isText = (v: unknown): v is string => typeof v === "string" && v.trim() !== "";
const isObject = (v: unknown): v is Raw => typeof v === "object" && v !== null && !Array.isArray(v);
const isPair = (v: unknown) => isObject(v) && isText(v.fr) && isText(v.en);
const isTextList = (v: unknown) => Array.isArray(v) && v.length > 0 && v.every(isText);
const oneOf = (list: readonly unknown[], v: unknown) => list.includes(v);

/** The required fields of each kind (beyond id and access), and the optional ones it may check. */
function checkItem(kind: TcfKind, item: Raw, errors: string[]) {
  const need = (ok: boolean, what: string) => {
    if (!ok) errors.push(what);
  };
  const text = (...keys: string[]) => keys.forEach((k) => need(isText(item[k]), `"${k}" is missing or empty`));
  const pair = (...keys: string[]) => keys.forEach((k) => need(isPair(item[k]), `"${k}" needs "fr" and "en"`));
  if (kind !== "plan") need(item.task === 2 || item.task === 3, `"task" must be 2 or 3`);
  if (item.level !== undefined || kind === "phrase" || kind === "template") {
    need(oneOf(TCF_LEVELS, item.level), `"level" must be one of ${TCF_LEVELS.join(", ")} (got ${JSON.stringify(item.level)})`);
  }

  if (kind === "phrase") {
    text("category", "fr", "en");
    if (item.note !== undefined) text("note");
    if (item.example !== undefined) pair("example");
    if (item.register !== undefined) need(oneOf(["vous", "tu", "both", "formal", "neutral"], item.register), `"register" must be "vous", "tu", "both", "formal" or "neutral"`);
  } else if (kind === "template") {
    text("title");
    const frames = Array.isArray(item.frames) ? (item.frames as unknown[]) : [];
    need(frames.length > 0, `"frames" needs at least one frame`);
    frames.forEach((f, i) => {
      if (!isObject(f) || !isText(f.label) || !isText(f.text) || !isText(f.en) || !Array.isArray(f.options) || !f.options.every(isTextList)) {
        errors.push(`frames[${i}]: needs "label", "text", "en" and "options" (a list of choices for each gap)`);
        return;
      }
      const gaps = [...new Set([...(f.text as string).matchAll(/\{(\d+)\}/g)].map((m) => Number(m[1])))].sort((a, b) => a - b);
      need(gaps.length === f.options.length && gaps.every((g, n) => g === n + 1), `frames[${i}]: "text" must mark exactly ${f.options.length} gap(s), {1} upwards`);
      if (f.optionsEn !== undefined) {
        const en = f.optionsEn;
        const same = Array.isArray(en) && en.length === f.options.length && en.every((list, n) => isTextList(list) && (list as unknown[]).length === ((f.options as unknown[][])[n] ?? []).length);
        need(same, `frames[${i}]: "optionsEn" must translate every option, in the same order`);
      }
    });
  } else if (kind === "dialogue") {
    text("slug", "title", "setting");
    if (isText(item.slug)) need(SLUG_PATTERN.test(item.slug), `"slug" must be lowercase letters, digits and hyphens`);
    const lines = Array.isArray(item.lines) ? (item.lines as unknown[]) : [];
    need(lines.length > TCF_PREVIEW.dialogueLines, `"lines" needs more than ${TCF_PREVIEW.dialogueLines} lines (the preview shows ${TCF_PREVIEW.dialogueLines})`);
    lines.forEach((l, i) => need(isPair(l) && oneOf(["examiner", "candidate"], (l as Raw).s), `lines[${i}]: needs "s" ("examiner" or "candidate"), "fr" and "en"`));
  } else if (kind === "scenario") {
    need(item.task === 2, `scenarios are Tâche 2`);
    text("title", "role");
    for (const k of ["titleFr", "model"]) if (item[k] !== undefined) text(k);
    need(oneOf(["vous", "tu"], item.register), `"register" must be "vous" or "tu"`);
    pair("situation", "opening");
    need(Array.isArray(item.points) && item.points.length >= 3 && item.points.every(isPair), `"points" needs at least 3 entries, each with "fr" and "en"`);
  } else if (kind === "prompt") {
    need(item.task === 3, `prompts are Tâche 3`);
    text("title");
    pair("prompt", "followUp");
  } else if (kind === "checklist") {
    text("text");
  } else if (kind === "warmup") {
    text("ref");
    // The exercise takes the item's id; C1 allows every graded type and no writing task.
    if (!isObject(item.exercise)) errors.push(`"exercise" is missing`);
    else parseExercises([{ ...item.exercise, id: item.id }], errors, "C1");
  } else {
    need(Number.isInteger(item.day) && (item.day as number) >= 1 && (item.day as number) <= TCF_PLAN_DAYS, `"day" must be a whole number from 1 to ${TCF_PLAN_DAYS}`);
    text("title");
    need(isTextList(item.tasks), `"tasks" needs at least one task`);
  }
}

/** tcf-t2-phrase-001; plan days have no task: tcf-plan-001. */
const idPattern = (kind: TcfKind, task: unknown) => new RegExp(`^tcf-${kind === "plan" ? "" : `t${String(task)}-`}${kind}-\\d{3}$`);

/** Everything in content/tcf, with what's wrong. An item with an error is left out of `content`. */
export function parseTcf(dir?: string): { content: TcfContent; errors: string[] } {
  const content: TcfContent = { phrase: [], template: [], dialogue: [], scenario: [], prompt: [], warmup: [], checklist: [], plan: [] };
  const errors: string[] = [];
  const ids = new Set<string>();
  const slugs = new Set<string>();
  const days = new Set<number>();

  for (const src of readTcfSources(dir)) {
    const kind = src.data.type as TcfKind;
    if (!TCF_KINDS.includes(kind)) {
      errors.push(`${src.file}: "type" must be one of ${TCF_KINDS.join(", ")}`);
      continue;
    }
    if (src.content.trim()) errors.push(`${src.file}: the body must be empty: everything goes in the frontmatter`);
    if (!Array.isArray(src.data.items) || !src.data.items.length) {
      errors.push(`${src.file}: "items" needs at least one item`);
      continue;
    }
    (src.data.items as unknown[]).forEach((value, i) => {
      const item = isObject(value) ? value : {};
      const where = `${src.file}: items[${i}]${isText(item.id) ? ` (${item.id})` : ""}`;
      const found: string[] = [];
      checkItem(kind, item, found);
      if (!isText(item.id)) found.push(`"id" is missing or empty`);
      else {
        if (!idPattern(kind, item.task).test(item.id)) found.push(`"id" should look like "tcf-${kind === "plan" ? "" : "t2-"}${kind}-001", matching its task`);
        if (ids.has(item.id)) found.push(`duplicate id "${item.id}"`);
        ids.add(item.id);
      }
      if (!oneOf(TCF_ACCESS_VALUES, item.access)) found.push(`"access" must be "free" or "premium" (got ${JSON.stringify(item.access)})`);
      if (kind === "dialogue" && isText(item.slug)) {
        const key = `${String(item.task)} ${item.slug}`;
        if (slugs.has(key)) found.push(`slug "${item.slug}" is already used for this task`);
        slugs.add(key);
      }
      if (kind === "plan" && Number.isInteger(item.day)) {
        if (days.has(item.day as number)) found.push(`day ${String(item.day)} is already used`);
        days.add(item.day as number);
      }
      if (found.length) errors.push(...found.map((e) => `${where}: ${e}`));
      else {
        const parsed = kind === "warmup" ? { ...item, exercise: { ...(item.exercise as Raw), id: item.id } } : item;
        (content[kind] as unknown[]).push(parsed);
      }
    });
  }

  content.plan.sort((a, b) => a.day - b.day);

  // A warm-up or model points at a scenario or prompt of its own task. A free item and what it points
  // at must be equally open: a free warm-up of a paid scenario would give the scenario away.
  const targets = new Map<string, TcfScenario | TcfPrompt>([...content.scenario, ...content.prompt].map((x) => [x.id, x]));
  for (const x of [...content.warmup, ...content.dialogue]) {
    if (x.ref === undefined) continue;
    const target = targets.get(x.ref);
    if (!target) errors.push(`${x.id}: "ref" points to an unknown scenario or prompt "${x.ref}"`);
    else if (target.task !== x.task) errors.push(`${x.id}: "ref" ${x.ref} is for the other task`);
    else if (target.access !== x.access) errors.push(`${x.id}: access must be "${target.access}", like ${x.ref}`);
  }
  // A scenario's model is a dialogue of the same task and access.
  for (const s of content.scenario) {
    if (s.model === undefined) continue;
    const d = content.dialogue.find((x) => x.task === 2 && x.slug === s.model);
    if (!d) errors.push(`${s.id}: "model" ${s.model} is not a Tâche 2 dialogue slug`);
    else if (d.access === "premium" && s.access === "free") errors.push(`${s.id}: a free scenario can't link to a paid model`);
  }
  return { content, errors };
}

let cached: TcfContent | null = null;

function all(dir?: string): TcfContent {
  if (!dir && cached) return cached;
  const { content, errors } = parseTcf(dir);
  if (errors.length) throw new Error(`Invalid TCF files (run npm run validate:content):\n${errors.map((e) => `  ${e}`).join("\n")}`);
  if (!dir && process.env.NODE_ENV === "production") cached = content;
  return content;
}

const ofTask = <T extends { task: TcfTask }>(items: T[], task?: TcfTask) => (task ? items.filter((x) => x.task === task) : items);

export const listTcfScenarios = (dir?: string) => all(dir).scenario.map(({ id, access, task, title }) => ({ id, access, task, title }));
export const listTcfPrompts = (dir?: string) => all(dir).prompt.map(({ id, access, task, title }) => ({ id, access, task, title }));
export const listTcfDialogues = (task?: TcfTask, dir?: string) =>
  ofTask(all(dir).dialogue, task).map(({ id, access, task: t, slug, title }) => ({ id, access, task: t, slug, title, href: `${TCF_SPEAKING}/tache-${t}/dialogues/${slug}` }));

/** Redirects to TCF_SPEAKING (app/tcf/page.tsx); a hub once a writing section exists. */
export const TCF_HUB = "/tcf";
export const TCF_SPEAKING = "/tcf/speaking";
/** The combined 20-day plan for both tasks. */
export const TCF_PLAN = "/tcf/speaking/plan";

/** Every TCF page with content of its own: the overview, each task's pages and simulator, one page per model dialogue, and the plan. */
export function tcfPaths(dir?: string): string[] {
  const task = (t: TcfTask) => {
    const base = `${TCF_SPEAKING}/tache-${t}`;
    return [base, `${base}/phrasebook`, `${base}/templates`, `${base}/simulator`, `${base}/dialogues`, ...listTcfDialogues(t, dir).map((d) => d.href)];
  };
  return [TCF_SPEAKING, ...task(2), ...task(3), TCF_PLAN];
}

/** The free items of one kind. */
export function loadTcfFree<K extends TcfKind>(kind: K, dir?: string): TcfContent[K] {
  return (all(dir)[kind] as Base[]).filter((x) => x.access === "free") as TcfContent[K];
}

/**
 * What a visitor without access sees of the paid content, besides the free items: the first paid
 * phrases of each task, the first template of each task, a paid dialogue's first lines and the first
 * plan days. Nothing of scenarios, prompts or warm-ups (their titles come from the lists above).
 */
export function loadTcfPreview(dir?: string): { phrase: TcfPhrase[]; template: TcfTemplate[]; dialogue: TcfDialogue[]; plan: TcfPlanDay[] } {
  const c = all(dir);
  const paid = <T extends Base>(items: T[]) => items.filter((x) => x.access === "premium");
  return {
    phrase: ([2, 3] as const).flatMap((t) => paid(ofTask(c.phrase, t)).slice(0, TCF_PREVIEW.phrases)),
    // The first template of the task, free or not: when it's the free one, nothing paid is shown.
    template: ([2, 3] as const).flatMap((t) => ofTask(c.template, t).slice(0, TCF_PREVIEW.templates)),
    dialogue: paid(c.dialogue).map((d) => ({ ...d, lines: d.lines.slice(0, TCF_PREVIEW.dialogueLines) })),
    plan: paid(c.plan).filter((d) => d.day <= TCF_PREVIEW.planDays),
  };
}

/** One kind in full. TCF_ALL gives every item; a free item's grant gives that item only. */
export function loadTcfFull<K extends TcfKind>(access: TcfAccess, kind: K, dir?: string): TcfContent[K] {
  if (access?.grant !== "tcf-access" || typeof access.scope !== "string") throw new Error("loadTcfFull needs a TcfAccess");
  const items = all(dir)[kind] as Base[];
  return (access.scope === TCF_ALL ? items : items.filter((x) => x.id === access.scope)) as TcfContent[K];
}
