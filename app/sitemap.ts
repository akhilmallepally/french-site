import type { MetadataRoute } from "next";
import { getAllLessons, isFreeLevel, LEVELS, levelToSlug } from "@/lib/lessons";
import { conjugationIndex, verbHref } from "@/lib/conjugation-data";
import { listReadings } from "@/lib/reading";

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = "https://frenchproperly.com";
  const now = new Date();

  const staticRoutes: MetadataRoute.Sitemap = [
    {
      url: `${baseUrl}/`,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 1.0,
    },
    {
      url: `${baseUrl}/lessons`,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 0.9,
    },
    {
      url: `${baseUrl}/practice`,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 0.8,
    },
    {
      url: `${baseUrl}/placement`,
      lastModified: now,
      changeFrequency: "monthly",
      priority: 0.8,
    },
    {
      url: `${baseUrl}/conjugation`,
      lastModified: now,
      changeFrequency: "monthly",
      priority: 0.8,
    },
    {
      url: `${baseUrl}/tenses`,
      lastModified: now,
      changeFrequency: "monthly",
      priority: 0.7,
    },
    {
      url: `${baseUrl}/reading`,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 0.8,
    },
    {
      url: `${baseUrl}/pricing`,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 0.9,
    },
    {
      url: `${baseUrl}/terms`,
      lastModified: now,
      changeFrequency: "monthly",
      priority: 0.3,
    },
    {
      url: `${baseUrl}/privacy`,
      lastModified: now,
      changeFrequency: "monthly",
      priority: 0.3,
    },
    {
      url: `${baseUrl}/refund`,
      lastModified: now,
      changeFrequency: "monthly",
      priority: 0.3,
    },
  ];

  const levelRoutes: MetadataRoute.Sitemap = LEVELS.map((level) => {
    const slug = levelToSlug(level);
    const free = isFreeLevel(level);
    return {
      url: `${baseUrl}/lessons/${slug}`,
      lastModified: now,
      changeFrequency: "weekly",
      priority: free ? 0.8 : 0.7,
    };
  });

  const lessonRoutes: MetadataRoute.Sitemap = getAllLessons().map((lesson) => {
    const free = isFreeLevel(lesson.level);
    return {
      url: `${baseUrl}/lessons/${levelToSlug(lesson.level)}/${lesson.slug}`,
      lastModified: now,
      changeFrequency: "weekly",
      priority: free ? 0.8 : 0.6,
    };
  });

  // Reading texts (docs/plans/reading.md, section 4): free texts are indexable with their text;
  // premium pages are indexable with the shell only (title, description, level, type, length).
  const readingRoutes: MetadataRoute.Sitemap = listReadings().map((r) => ({
    url: `${baseUrl}${r.href}`,
    lastModified: now,
    changeFrequency: "monthly",
    priority: r.access === "free" ? 0.7 : 0.5,
  }));

  // Conjugation: free verbs' pages only (their free tenses); premium verbs' pages aren't indexed.
  const verbRoutes: MetadataRoute.Sitemap = conjugationIndex()
    .verbs.filter((v) => v.free)
    .map((v) => ({ url: `${baseUrl}${verbHref(v.slug)}`, lastModified: now, changeFrequency: "monthly", priority: 0.6 }));

  return [...staticRoutes, ...levelRoutes, ...lessonRoutes, ...readingRoutes, ...verbRoutes];
}
