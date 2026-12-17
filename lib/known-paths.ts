// Which /lessons, /reading, /mistakes, /dialogues and /conjugation paths exist (Prompt 101). proxy.ts uses it to answer a
// real 404 for any other path under those routes, before the page renders. Pure: no imports, so the
// proxy bundle stays small, and lib/known-paths.test.ts checks it under plain Node.
//
// Why the proxy and not `dynamicParams = false`: with cacheComponents on, that export fails the build
// ("Route segment config "dynamicParams" is not compatible with nextConfig.cacheComponents"), and an
// unlisted path otherwise streams its shell with status 200 before notFound() runs (a soft 404).
//
// The list is lib/generated/known-paths.json, written by npm run build:known-paths from the lesson and
// reading files and public/conjugation/index.json; validate:content fails when it's out of date.

export type KnownPaths = {
  /** Level slugs: a1 … c2. */
  levels: string[];
  /** Level slug → lesson slugs. */
  lessons: Record<string, string[]>;
  /** Level slug → reading text slugs. */
  readings: Record<string, string[]>;
  /** Common-mistake page slugs. */
  mistakes: string[];
  /** Level slug → dialogue slugs. */
  dialogues: Record<string, string[]>;
  /** Verb slugs (the conjugation pages). */
  verbs: string[];
  /** Whole /tcf paths. Empty until the TCF section is launched (TCF_LAUNCHED, lib/tcf.ts). */
  tcf?: string[];
};

/** Dialogues are offered (menu link, pricing bullets, /dialogues pages) only once one exists. */
export const hasDialogues = (known: KnownPaths) => Object.values(known.dialogues).some((slugs) => slugs.length > 0);

/** Files in public/conjugation one level down, served before any route: never judged as verbs. */
const CONJUGATION_FILES = new Set(["index.json"]);

/**
 * True only for a path that one of these routes would answer with notFound():
 * /lessons/<level>, /lessons/<level>/<slug>, /reading/<level>/<slug>, /mistakes/<slug>,
 * /dialogues/<level>, /dialogues/<level>/<slug>, /conjugation/<slug>, /tcf/… and anything below /tenses.
 * Every other path (other routes, deeper paths, the routes' own index pages) is left alone, except
 * that every /dialogues path is unknown while there are no dialogues.
 */
export function isUnknownPath(pathname: string, known: KnownPaths): boolean {
  const parts = pathname.replace(/\/$/, "").split("/").slice(1);
  const [route, a, b] = parts;
  const has = (list: readonly string[] | undefined, x: string) => Array.isArray(list) && list.includes(x);
  // Own keys only: "/lessons/constructor/x" must not read Object.prototype.
  const at = (rec: Record<string, string[]>, k: string) => (Object.hasOwn(rec, k) ? rec[k] : undefined);
  if (route === "lessons") {
    if (parts.length === 2) return !has(known.levels, a);
    if (parts.length === 3) return !has(at(known.lessons, a), b);
    return false;
  }
  if (route === "reading" && parts.length === 3) return !has(at(known.readings, a), b);
  if (route === "mistakes" && parts.length === 2) return !has(known.mistakes, a);
  if (route === "dialogues") {
    if (!hasDialogues(known)) return true; // nothing to show yet: the whole section is a 404
    if (parts.length === 2) return !has(known.levels, a);
    if (parts.length === 3) return !has(at(known.dialogues, a), b);
    return false;
  }
  if (route === "conjugation" && parts.length === 2) return !CONJUGATION_FILES.has(a) && !has(known.verbs, a);
  // The TCF section: every path is unknown until it's launched (the list is empty). `next dev` lets
  // them all through, so the pages can be checked before launch; the pages 404 unknown slugs.
  if (route === "tcf") return process.env.NODE_ENV !== "development" && !has(known.tcf, `/${parts.join("/")}`);
  // /tenses (the C1 tense reference) is a single page: nothing exists below it.
  if (route === "tenses") return parts.length > 1;
  return false;
}
