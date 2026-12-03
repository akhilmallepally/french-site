// Reads the C1 tense reference (content/tenses/tenses.json) on the server. All file reading for /tenses
// lives here; the page and the validator call getTenses().
import fs from "node:fs";
import path from "node:path";
import type { Tense } from "./tenses.ts";

export const TENSES_FILE = path.join(process.cwd(), "content", "tenses", "tenses.json");

const cache = new Map<string, Tense[]>();

/** The site's tenses, or those of another file (the validator's tests). */
export function getTenses(file?: string): Tense[] {
  const key = file ?? TENSES_FILE;
  let tenses = cache.get(key);
  if (!tenses) {
    // A literal path for the page, so the build traces only this folder (not the whole project).
    const text = file ? fs.readFileSync(/*turbopackIgnore: true*/ file, "utf8") : fs.readFileSync(path.join(process.cwd(), "content", "tenses", "tenses.json"), "utf8");
    tenses = (JSON.parse(text) as { tenses: Tense[] }).tenses;
    cache.set(key, tenses);
  }
  return tenses;
}
