// Writes lib/generated/known-paths.json: every lesson, level, reading, mistake, dialogue and verb path that exists, for
// proxy.ts's 404 check (lib/known-paths.ts). Run: npm run build:known-paths (works in PowerShell).
//
// The same content always gives byte-identical output. validate:content fails when the committed file
// is out of date and prints this command.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { CONTENT_DIR, LEVELS, levelToSlug, parseLesson, readLessonSources, type Lesson } from "../lib/lessons.ts";
import type { KnownPaths } from "../lib/known-paths.ts";
import { parseReading, READING_DIR, readReadingSources } from "../lib/reading.ts";
import { parseMistake, readMistakeSources } from "../lib/mistakes.ts";
import { parseDialogue, readDialogueSources } from "../lib/dialogues.ts";
import { TCF_HUB, TCF_LAUNCHED, tcfPaths } from "../lib/tcf.ts";

export const KNOWN_PATHS_FILE = path.join(process.cwd(), "lib", "generated", "known-paths.json");
export const CONJUGATION_INDEX = path.join(process.cwd(), "public", "conjugation", "index.json");
export const KNOWN_PATHS_COMMAND = "npm run build:known-paths";

const sorted = (xs: string[]) => [...new Set(xs)].sort();

/** The paths the site serves, from the same parsing the pages use (lessons and readings with errors are left out). */
export function knownPaths(lessonsDir = CONTENT_DIR, readingDir: string | null = READING_DIR, conjugationIndex: string | null = CONJUGATION_INDEX): KnownPaths {
  const levels = LEVELS.map(levelToSlug);
  const lessons = readLessonSources(lessonsDir)
    .map((src) => parseLesson(src).lesson)
    .filter((l): l is Lesson => !!l);
  const readings = readingDir ? readReadingSources(readingDir).map((src) => parseReading(src).reading?.meta).filter((m) => !!m) : [];
  const verbs = conjugationIndex && fs.existsSync(conjugationIndex) ? (JSON.parse(fs.readFileSync(conjugationIndex, "utf8")) as { verbs: { slug: string }[] }).verbs.map((v) => v.slug) : [];
  const mistakes = readMistakeSources().map((src) => parseMistake(src).mistake?.slug).filter((s): s is string => !!s);
  const dialogues = readDialogueSources().map((src) => parseDialogue(src).dialogue?.meta).filter((m) => !!m);
  return {
    levels,
    lessons: Object.fromEntries(levels.map((lv) => [lv, sorted(lessons.filter((l) => levelToSlug(l.meta.level) === lv).map((l) => l.meta.slug))])),
    readings: Object.fromEntries(levels.map((lv) => [lv, sorted(readings.filter((r) => levelToSlug(r!.level) === lv).map((r) => r!.slug))])),
    mistakes: sorted(mistakes),
    dialogues: Object.fromEntries(levels.map((lv) => [lv, sorted(dialogues.filter((d) => levelToSlug(d!.level) === lv).map((d) => d!.slug))])),
    verbs: sorted(verbs),
    tcf: TCF_LAUNCHED ? sorted([TCF_HUB, ...tcfPaths()]) : [],
  };
}

export const knownPathsText = (paths: KnownPaths = knownPaths()) => JSON.stringify(paths) + "\n";

/** Null when the committed file matches the content, otherwise the reason (line ends compared as LF). */
export function knownPathsProblem(file = KNOWN_PATHS_FILE): string | null {
  const rel = path.relative(process.cwd(), file);
  if (!fs.existsSync(file)) return `${rel} is missing. Run: ${KNOWN_PATHS_COMMAND}`;
  if (fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n") !== knownPathsText()) return `${rel} is out of date with the lessons, readings, mistakes, dialogues or verbs. Run: ${KNOWN_PATHS_COMMAND}`;
  return null;
}

// CLI (skipped when another script imports this file).
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const paths = knownPaths();
  const text = knownPathsText(paths);
  fs.mkdirSync(path.dirname(KNOWN_PATHS_FILE), { recursive: true });
  fs.writeFileSync(KNOWN_PATHS_FILE, text);
  const count = (r: Record<string, string[]>) => Object.values(r).reduce((n, l) => n + l.length, 0);
  console.log(`Wrote ${path.relative(process.cwd(), KNOWN_PATHS_FILE)} (${Buffer.byteLength(text)} bytes): ${count(paths.lessons)} lessons, ${count(paths.readings)} reading texts, ${paths.mistakes.length} mistake pages, ${count(paths.dialogues)} dialogues, ${paths.verbs.length} verbs.`);
}
