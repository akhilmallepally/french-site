import type { MetadataRoute } from "next";
import contentDates from "@/lib/generated/content-dates.json";
import { getAllLessons, isFreeLevel, lessonSourcePath, LEVELS, levelToSlug } from "@/lib/lessons";
import { conjugationIndex, verbHref } from "@/lib/conjugation-data";
import { listReadings, readingSourcePath } from "@/lib/reading";
import { listMistakes, mistakeSourcePath } from "@/lib/mistakes";
import { dialogueSourcePath, listDialogues } from "@/lib/dialogues";
import { SITE_URL } from "@/lib/seo";
import { TCF_LAUNCHED, tcfPaths } from "@/lib/tcf";

// lastModified is the day the page's source file last changed (lib/generated/content-dates.json,
// written by npm run build:content-dates before every build), never the build time. A listing page
// takes the latest date of the files it lists.
const DATES = contentDates as Record<string, { hash: string; date: string }>;

function dateOf(...files: string[]): Date | undefined {
  const days = files.map((f) => DATES[f]?.date).filter((d): d is string => !!d);
  return days.length ? new Date(days.sort().at(-1)!) : undefined;
}

export default function sitemap(): MetadataRoute.Sitemap {
  const lessons = getAllLessons();
  const readings = listReadings();
  const verbs = conjugationIndex().verbs.filter((v) => v.free);
  const lessonFile = lessonSourcePath;
  const readingFile = readingSourcePath;
  const verbFile = (slug: string) => `public/conjugation/verbs/${slug}.json`;
  const tensesFiles = Object.keys(DATES).filter((f) => f.startsWith("content/tenses/"));

  const route = (path: string, files: string[], changeFrequency: "weekly" | "monthly", priority: number) => ({
    url: `${SITE_URL}${path}`,
    lastModified: dateOf(...files),
    changeFrequency,
    priority,
  });

  const staticRoutes: MetadataRoute.Sitemap = [
    route("/", ["app/page.tsx"], "weekly", 1.0),
    route("/lessons", ["app/lessons/page.tsx", ...lessons.map(lessonFile)], "weekly", 0.9),
    route("/practice", ["app/practice/page.tsx", ...lessons.map(lessonFile)], "weekly", 0.8),
    route("/placement", ["app/placement/page.tsx"], "monthly", 0.8),
    route("/conjugation", ["app/conjugation/page.tsx", "public/conjugation/index.json"], "monthly", 0.8),
    route("/tenses", ["app/tenses/page.tsx", ...tensesFiles], "monthly", 0.7),
    route("/reading", ["app/reading/page.tsx", ...readings.map(readingFile)], "weekly", 0.8),
    route("/pricing", ["app/pricing/page.tsx"], "weekly", 0.9),
    route("/terms", ["app/terms/page.tsx"], "monthly", 0.3),
    route("/privacy", ["app/privacy/page.tsx"], "monthly", 0.3),
    route("/refund", ["app/refund/page.tsx"], "monthly", 0.3),
  ];

  const levelRoutes: MetadataRoute.Sitemap = LEVELS.map((level) =>
    route(`/lessons/${levelToSlug(level)}`, lessons.filter((l) => l.level === level).map(lessonFile), "weekly", isFreeLevel(level) ? 0.8 : 0.7),
  );

  const lessonRoutes: MetadataRoute.Sitemap = lessons.map((lesson) =>
    route(`/lessons/${levelToSlug(lesson.level)}/${lesson.slug}`, [lessonFile(lesson)], "weekly", isFreeLevel(lesson.level) ? 0.8 : 0.6),
  );

  // Reading texts (docs/plans/reading.md, section 4): free texts are indexable with their text;
  // premium pages are indexable with the shell only (title, description, level, type, length).
  const readingRoutes: MetadataRoute.Sitemap = readings.map((r) =>
    route(r.href, [readingFile(r)], "monthly", r.access === "free" ? 0.7 : 0.5),
  );

  // Conjugation: free verbs' pages only (their free tenses); premium verbs' pages aren't indexed.
  const verbRoutes: MetadataRoute.Sitemap = verbs.map((v) => route(verbHref(v.slug), [verbFile(v.slug)], "monthly", 0.6));

  // Common mistakes (all free) and dialogues. A page with nothing on it yet (no dialogues, or none at
  // a level) is noindex, so it isn't listed here either.
  const mistakes = listMistakes();
  const dialogues = listDialogues();
  const mistakeRoutes: MetadataRoute.Sitemap = [
    route("/mistakes", ["app/mistakes/page.tsx", ...mistakes.map(mistakeSourcePath)], "weekly", 0.8),
    ...mistakes.map((m) => route(m.href, [mistakeSourcePath(m)], "monthly", 0.7)),
  ];
  const dialogueRoutes: MetadataRoute.Sitemap = [
    ...(dialogues.length ? [route("/dialogues", ["app/dialogues/page.tsx", ...dialogues.map(dialogueSourcePath)], "weekly", 0.8)] : []),
    ...LEVELS.map((level) => ({ level, list: dialogues.filter((d) => d.level === level) }))
      .filter((l) => l.list.length > 0)
      .map((l) => route(`/dialogues/${levelToSlug(l.level)}`, l.list.map(dialogueSourcePath), "weekly", 0.7)),
    ...dialogues.map((d) => route(d.href, [dialogueSourcePath(d)], "monthly", d.access === "free" ? 0.7 : 0.5)),
  ];

  // The TCF section: listed only once launched.
  const tcfRoutes: MetadataRoute.Sitemap = TCF_LAUNCHED ? tcfPaths().map((p) => route(p, [], "monthly", 0.7)) : [];

  return [...staticRoutes, ...levelRoutes, ...lessonRoutes, ...readingRoutes, ...mistakeRoutes, ...dialogueRoutes, ...verbRoutes, ...tcfRoutes];
}
