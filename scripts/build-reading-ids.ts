// Adds the reading ids in content/reading to lib/generated/reading-published-ids.json (docs/plans/reading.md).
// Run: npm run build:reading-ids     (after adding texts; commit the file with them)
//
// Ids are only ever added: once a reading, question or glossary id is published it stays in the file,
// and validate:content fails if it disappears from the content (ids are permanent, like vocab ids).
// To retire an id on purpose, remove it from the file by hand, with a note in docs/progress-log.md.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parseReading, READING_DIR, readReadingSources, type Reading } from "../lib/reading.ts";
import { readingIds, readPublishedReadingIds, type PublishedReadingIds } from "./validate-reading.ts";
import { READING_PUBLISHED_FILE } from "./validate-content.ts";

/** The published ids plus the content's, sorted, as file text (two-space JSON, LF, one trailing newline). */
export function publishedReadingIdsText(readingDir: string, publishedFile: string): string {
  const readings = readReadingSources(readingDir).map((s) => parseReading(s).reading).filter((r): r is Reading => !!r);
  const now = readingIds(readings);
  const before: PublishedReadingIds = readPublishedReadingIds(publishedFile) ?? { readings: [], questions: [], glossary: [] };
  const merged: PublishedReadingIds = {
    readings: [...new Set([...before.readings, ...now.readings])].sort(),
    questions: [...new Set([...before.questions, ...now.questions])].sort(),
    glossary: [...new Set([...before.glossary, ...now.glossary])].sort(),
  };
  return JSON.stringify(merged, null, 2) + "\n";
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const text = publishedReadingIdsText(READING_DIR, READING_PUBLISHED_FILE);
  fs.mkdirSync(path.dirname(READING_PUBLISHED_FILE), { recursive: true });
  fs.writeFileSync(READING_PUBLISHED_FILE, text);
  const ids = JSON.parse(text) as PublishedReadingIds;
  console.log(`Wrote ${path.relative(process.cwd(), READING_PUBLISHED_FILE)}: ${ids.readings.length} texts, ${ids.questions.length} questions, ${ids.glossary.length} glossary words.`);
}
