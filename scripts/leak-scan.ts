// Finds text that must stay private (paid review card text, premium reading text) in build output and
// public files. Shared by scripts/review-bundle.test.ts and scripts/reading-bundle.test.ts.
//
// A string is "in" a file when it is a whole string literal there (minified code keeps text as
// literals, JSON inside a literal included) or, in a non-code file, a whole-word match in its text.
// A needle leaks when its French is in a file and is two or more words, when its English is and is
// three or more words, or when both its French and its (different) English are.
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();

/** `list`: set on a short glossary entry (see isShortEntry) to the text it belongs to. */
export type Needle = { id: string; fr: string | null; en: string | null; list?: string };

/**
 * A glossary entry whose French, without its article, is one or two words ("la directrice", "le
 * couloir"): everyday vocabulary that public lessons use too. On its own it isn't a leak. It counts
 * only as part of the glossary list: LIST_SIZE of one text's short entries, French and English, in one
 * file (both of them when a text has just two). Longer entries, sentences and prompts count alone.
 */
export const isShortEntry = (fr: string) => words(fr.replace(/^(?:(?:une|un|les|le|la|des|du|de)\s+|l['’])/i, "")) <= 2;
export const LIST_SIZE = 3;

const words = (s: string) => s.trim().split(/\s+/).length;
export const isPhrase = (s: string) => words(s) >= 2;
const alone = (n: Needle, k: "fr" | "en") => words(n[k]!) >= (k === "fr" ? 2 : 3);
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const LITERAL = /"((?:[^"\\\n]|\\.)*)"|'((?:[^'\\\n]|\\.)*)'|`((?:[^`\\]|\\.)*)`/g;

/** Every string literal in a piece of code, decoded, plus the literals inside those (one level). */
export function stringLiterals(code: string, depth = 0): Set<string> {
  const out = new Set<string>();
  for (const m of code.matchAll(LITERAL)) {
    const raw = m[1] ?? m[2] ?? m[3] ?? "";
    let value: string;
    try {
      value = JSON.parse(`"${raw.replace(/\\'/g, "'").replace(/\\`/g, "`").replace(/(?<!\\)"/g, '\\"')}"`);
    } catch {
      value = raw;
    }
    out.add(value);
    if (depth === 0 && /["'`]/.test(value)) for (const inner of stringLiterals(value, 1)) out.add(inner);
  }
  return out;
}

/**
 * The only folder the scans skip: public/conjugation. Conjugation tables are public data, locked in the
 * page only (owner's decision, docs/plans/conjugation.md), and common verb forms match paid vocab cards
 * (*envoyer*, *j'irais*). scripts/conjugation-format.ts keeps the folder to verb tables, so no other
 * content can hide there. Every other public file, client bundle and prerendered page is still scanned.
 */
export const SCAN_EXEMPT_DIRS = [path.join(root, "public", "conjugation")];
export const isScanExempt = (file: string) => SCAN_EXEMPT_DIRS.some((d) => path.resolve(file).startsWith(d + path.sep));

export function walk(d: string): string[] {
  if (!fs.existsSync(d)) return [];
  return fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
}

/** Leaks in every file under `dirs`: "file: card id fields". */
export function findLeaks(dirs: string[], needles: Needle[]): string[] {
  const leaks: string[] = [];
  // Whole-word patterns for non-code files, compiled once (not per file).
  const words = new Map<string, RegExp>();
  const wordRe = (s: string) => {
    let re = words.get(s);
    if (!re) words.set(s, (re = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(s)}(?![\\p{L}\\p{N}])`, "u")));
    return re;
  };
  const listSizes = new Map<string, number>();
  for (const n of needles) if (n.list) listSizes.set(n.list, (listSizes.get(n.list) ?? 0) + 1);
  for (const file of dirs.flatMap(walk)) {
    if (/\.(png|jpe?g|gif|webp|avif|ico|woff2?|ttf|otf|map)$/i.test(file) || isScanExempt(file)) continue;
    const text = fs.readFileSync(file, "utf8");
    const literals = /\.(js|mjs|cjs)$/.test(file) ? stringLiterals(text) : null;
    // A plain substring test first: most needles aren't in the file at all.
    const has = (s: string | null) => s !== null && (literals ? literals.has(s) : text.includes(s) && wordRe(s).test(text));
    const listed = new Map<string, string[]>(); // this file's short glossary entries, by text
    for (const n of needles) {
      const fr = has(n.fr);
      const en = has(n.en);
      if (n.list) {
        if (fr && en) listed.set(n.list, [...(listed.get(n.list) ?? []), n.id]);
        continue;
      }
      if ((fr && en && n.fr !== n.en) || (fr && alone(n, "fr")) || (en && alone(n, "en"))) {
        leaks.push(`${path.relative(root, file)}: ${n.id} ${[fr && "fr", en && "en"].filter(Boolean).join("+")}`);
      }
    }
    for (const [list, ids] of listed) {
      if (ids.length >= Math.max(2, Math.min(LIST_SIZE, listSizes.get(list)!))) {
        leaks.push(...ids.map((id) => `${path.relative(root, file)}: ${id} fr+en (glossary list)`));
      }
    }
  }
  return leaks;
}
