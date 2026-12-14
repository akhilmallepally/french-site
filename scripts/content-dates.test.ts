// The sitemap's lastModified source (scripts/build-content-dates.ts, lib/generated/content-dates.json).
// Run: npm run test:seo
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { conjugationIndex } from "../lib/conjugation-data.ts";
import { getAllLessons, lessonSourcePath } from "../lib/lessons.ts";
import { listReadings, readingSourcePath } from "../lib/reading.ts";
import { listMistakes, mistakeSourcePath } from "../lib/mistakes.ts";
import { dialogueSourcePath, listDialogues } from "../lib/dialogues.ts";
import { CONTENT_DATES_FILE, contentDates, PAGE_FILES, type ContentDates } from "./build-content-dates.ts";

function tempSite(files: Record<string, string>): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "content-dates-"));
  for (const [f, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true });
    fs.writeFileSync(path.join(root, f), text);
  }
  return root;
}

test("an unchanged file keeps its date; a changed or new file (no git) gets today's; CRLF and LF hash the same", () => {
  const root = tempSite({ "content/lessons/a1/x.mdx": "a\nb\n", "content/reading/a1/y.mdx": "old" });
  try {
    const first = contentDates(root, {}, "2026-01-01");
    assert.deepEqual(Object.keys(first), ["content/lessons/a1/x.mdx", "content/reading/a1/y.mdx"]);
    fs.writeFileSync(path.join(root, "content/lessons/a1/x.mdx"), "a\r\nb\r\n");
    fs.writeFileSync(path.join(root, "content/reading/a1/y.mdx"), "new");
    fs.writeFileSync(path.join(root, "app-only.txt"), "ignored");
    const second = contentDates(root, first, "2026-02-02");
    assert.equal(second["content/lessons/a1/x.mdx"].date, "2026-01-01");
    assert.equal(second["content/reading/a1/y.mdx"].date, "2026-02-02");
    fs.rmSync(path.join(root, "content/reading/a1/y.mdx"));
    assert.deepEqual(Object.keys(contentDates(root, second, "2026-03-03")), ["content/lessons/a1/x.mdx"]);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("the committed file has a date for every sitemap source: lessons, readings, free verbs and static pages", () => {
  const dates = JSON.parse(fs.readFileSync(CONTENT_DATES_FILE, "utf8")) as ContentDates;
  const need = [
    ...getAllLessons().map(lessonSourcePath),
    ...listReadings().map(readingSourcePath),
    ...listMistakes().map(mistakeSourcePath),
    ...listDialogues().map(dialogueSourcePath),
    ...conjugationIndex().verbs.filter((v) => v.free).map((v) => `public/conjugation/verbs/${v.slug}.json`),
    "public/conjugation/index.json",
    ...PAGE_FILES,
  ];
  for (const f of need) {
    assert.ok(dates[f], `${f} has no date: run npm run build:content-dates`);
    assert.match(dates[f].date, /^\d{4}-\d{2}-\d{2}$/, f);
  }
  const sitemap = fs.readFileSync(path.join(process.cwd(), "app", "sitemap.ts"), "utf8");
  assert.ok(!/lastModified:\s*now|new Date\(\)/.test(sitemap), "the sitemap never uses the build time");
});
