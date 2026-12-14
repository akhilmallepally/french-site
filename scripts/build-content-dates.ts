// Writes lib/generated/content-dates.json: the date each sitemap source file last changed, for
// app/sitemap.ts's lastModified. Run: npm run build:content-dates (works in PowerShell). It also runs
// before every build (prebuild), so the file heals itself.
//
// Why a committed file and not git at build time: Vercel builds have no git history, and a fresh
// checkout gives every file the same modification time, so both would report the build date.
//
// For each file: if its content (line ends read as LF) still matches the stored hash, the stored date
// stays. Otherwise the date is its last commit date when the file has no uncommitted changes, or
// today when it has (or when git isn't available).
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const CONTENT_DATES_FILE = path.join(process.cwd(), "lib", "generated", "content-dates.json");

/** Folders whose files are tracked (all files below them), and single files. Paths use "/". */
const FOLDERS = ["content/lessons", "content/reading", "content/mistakes", "content/dialogues", "content/tenses", "public/conjugation"];
export const PAGE_FILES = [
  "app/page.tsx",
  "app/lessons/page.tsx",
  "app/practice/page.tsx",
  "app/placement/page.tsx",
  "app/conjugation/page.tsx",
  "app/tenses/page.tsx",
  "app/reading/page.tsx",
  "app/mistakes/page.tsx",
  "app/dialogues/page.tsx",
  "app/pricing/page.tsx",
  "app/terms/page.tsx",
  "app/privacy/page.tsx",
  "app/refund/page.tsx",
];

type Entry = { hash: string; date: string };
export type ContentDates = Record<string, Entry>;

function listFiles(root: string): string[] {
  const out: string[] = [];
  const walk = (rel: string) => {
    for (const d of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
      const child = `${rel}/${d.name}`;
      if (d.isDirectory()) walk(child);
      else if (d.isFile()) out.push(child);
    }
  };
  for (const f of FOLDERS) if (fs.existsSync(path.join(root, f))) walk(f);
  for (const f of PAGE_FILES) if (fs.existsSync(path.join(root, f))) out.push(f);
  return out.sort();
}

const hashOf = (file: string) =>
  crypto.createHash("sha1").update(fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n")).digest("hex").slice(0, 16);

function git(root: string, args: string[]): string | null {
  try {
    return execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 64 * 1024 * 1024 });
  } catch {
    return null;
  }
}

/** Last commit date (YYYY-MM-DD) per file, newest first, from one git log; null without git. */
function gitDates(root: string): Map<string, string> | null {
  const log = git(root, ["log", "--format=@%cs", "--name-only", "--", ...FOLDERS, ...PAGE_FILES]);
  if (log === null) return null;
  const dates = new Map<string, string>();
  let current = "";
  for (const line of log.split("\n")) {
    if (line.startsWith("@")) current = line.slice(1).trim();
    else if (line.trim() && !dates.has(line.trim())) dates.set(line.trim(), current);
  }
  return dates;
}

/** Files with uncommitted changes (modified, added or untracked). */
function dirtyFiles(root: string): Set<string> {
  const status = git(root, ["status", "--porcelain", "--untracked-files=all", "--", ...FOLDERS, ...PAGE_FILES]) ?? "";
  return new Set(status.split("\n").filter(Boolean).map((l) => l.slice(3).replace(/^"|"$/g, "")));
}

export function contentDates(root = process.cwd(), previous: ContentDates = {}, today = new Date().toISOString().slice(0, 10)): ContentDates {
  const hashes = new Map(listFiles(root).map((f) => [f, hashOf(path.join(root, f))]));
  const changed = [...hashes].some(([f, hash]) => previous[f]?.hash !== hash);
  const dates = changed ? gitDates(root) : null;
  const dirty = dates ? dirtyFiles(root) : new Set<string>();
  const out: ContentDates = {};
  for (const [f, hash] of hashes) {
    if (previous[f]?.hash === hash) out[f] = previous[f];
    else out[f] = { hash, date: (!dirty.has(f) && dates?.get(f)) || today };
  }
  return out;
}

// CLI (skipped when another script imports this file).
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const previous: ContentDates = fs.existsSync(CONTENT_DATES_FILE) ? JSON.parse(fs.readFileSync(CONTENT_DATES_FILE, "utf8")) : {};
  const next = contentDates(process.cwd(), previous);
  const text = JSON.stringify(next, null, 0).replace(/\},"/g, '},\n"').replace(/^\{/, "{\n").replace(/\}$/, "\n}") + "\n";
  const updated = Object.keys(next).filter((f) => previous[f]?.hash !== next[f].hash).length;
  if (fs.existsSync(CONTENT_DATES_FILE) && fs.readFileSync(CONTENT_DATES_FILE, "utf8").replace(/\r\n/g, "\n") === text) {
    console.log(`${path.relative(process.cwd(), CONTENT_DATES_FILE)} is up to date (${Object.keys(next).length} files).`);
  } else {
    fs.mkdirSync(path.dirname(CONTENT_DATES_FILE), { recursive: true });
    fs.writeFileSync(CONTENT_DATES_FILE, text);
    console.log(`Wrote ${path.relative(process.cwd(), CONTENT_DATES_FILE)}: ${Object.keys(next).length} files, ${updated} new or changed.`);
  }
}
