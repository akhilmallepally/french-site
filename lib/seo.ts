// Shared SEO pieces: the site's Open Graph defaults and the JSON-LD (schema.org) each page type
// renders. Pure (type-only imports), so lib/seo.test.ts checks the shapes under plain Node.
import type { Metadata } from "next";

export const SITE_URL = "https://frenchproperly.com";
export const SITE_NAME = "French Properly";

/** app/opengraph-image.tsx, served at /opengraph-image. */
export const OG_IMAGE = { url: "/opengraph-image", width: 1200, height: 630, alt: "French Properly: Learn French properly, from A1 to C2" };

type OpenGraph = NonNullable<Metadata["openGraph"]>;

/**
 * A page's openGraph, merged onto the site's defaults. Next.js replaces a parent's openGraph object
 * instead of merging it, so a page that sets its own would lose siteName, locale and the image.
 */
export function openGraph(page: OpenGraph = {}): OpenGraph {
  return { siteName: SITE_NAME, locale: "en_US", type: "website", images: [OG_IMAGE], ...page } as OpenGraph;
}

/** Title, description, canonical URL and Open Graph for a page, from one place. */
export function pageMetadata(p: { title: string; description: string; path: string; type?: "website" | "article" }): Metadata {
  return {
    title: p.title,
    description: p.description,
    alternates: { canonical: p.path },
    openGraph: openGraph({ title: p.title, description: p.description, url: p.path, ...(p.type ? { type: p.type } : {}) }),
  };
}

const abs = (path: string) => (path.startsWith("http") ? path : `${SITE_URL}${path}`);

const PROVIDER = { "@type": "Organization", name: SITE_NAME, url: SITE_URL } as const;

export type JsonLd = { "@context": "https://schema.org"; "@type": string; [key: string]: unknown };

/** BreadcrumbList from Home down to the current page (the last item may have no path). */
export function breadcrumbList(items: { name: string; path?: string }[]): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [{ name: "Home", path: "/" }, ...items].map((it, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: it.name,
      ...(it.path ? { item: abs(it.path) } : {}),
    })),
  };
}

/** A lesson: taught in English, about French, part of its level's course. */
export function lessonResource(l: {
  title: string;
  description: string;
  level: string;
  type: string;
  path: string;
  free: boolean;
  /** For a paid lesson: the CSS selector of its locked part, marked as not free (hasPart). */
  lockedSelector?: string;
  course: { name: string; path: string };
}): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "LearningResource",
    name: l.title,
    description: l.description,
    url: abs(l.path),
    learningResourceType: `${l.type} lesson`,
    educationalLevel: l.level,
    inLanguage: "en",
    about: { "@type": "Language", name: "French", alternateName: "fr" },
    isAccessibleForFree: l.free,
    ...(l.lockedSelector ? { hasPart: { "@type": "WebPageElement", isAccessibleForFree: false, cssSelector: l.lockedSelector } } : {}),
    isPartOf: { "@type": "Course", name: l.course.name, url: abs(l.course.path) },
    provider: PROVIDER,
  };
}

/** A reading text: written in French, with comprehension questions. */
export function readingResource(r: {
  title: string;
  description: string;
  level: string;
  path: string;
  words: number;
  free: boolean;
  /** For a premium reading text: the CSS selector of its locked part, marked as not free (hasPart). */
  lockedSelector?: string;
}): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "LearningResource",
    name: r.title,
    description: r.description,
    url: abs(r.path),
    learningResourceType: "reading comprehension text",
    educationalLevel: r.level,
    inLanguage: "fr",
    wordCount: r.words,
    isAccessibleForFree: r.free,
    ...(r.lockedSelector ? { hasPart: { "@type": "WebPageElement", isAccessibleForFree: false, cssSelector: r.lockedSelector } } : {}),
    provider: PROVIDER,
  };
}

/** A "common mistake" page: taught in English, about French, always free. */
export function mistakeResource(m: { title: string; description: string; level: string; path: string }): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "LearningResource",
    name: m.title,
    description: m.description,
    url: abs(m.path),
    learningResourceType: "common mistake explanation",
    educationalLevel: m.level,
    inLanguage: "en",
    about: { "@type": "Language", name: "French", alternateName: "fr" },
    isAccessibleForFree: true,
    provider: PROVIDER,
  };
}

/** A dialogue: a French conversation with translation, audio buttons and questions. */
export function dialogueResource(d: {
  title: string;
  description: string;
  level: string;
  path: string;
  free: boolean;
  /** For a paid dialogue: the CSS selector of its locked part, marked as not free (hasPart). */
  lockedSelector?: string;
}): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "LearningResource",
    name: d.title,
    description: d.description,
    url: abs(d.path),
    learningResourceType: "French dialogue",
    educationalLevel: d.level,
    inLanguage: "fr",
    isAccessibleForFree: d.free,
    ...(d.lockedSelector ? { hasPart: { "@type": "WebPageElement", isAccessibleForFree: false, cssSelector: d.lockedSelector } } : {}),
    provider: PROVIDER,
  };
}

/** A level page: one course, its lessons as parts. */
export function levelCourse(c: {
  name: string;
  description: string;
  level: string;
  path: string;
  free: boolean;
  lessons: { title: string; path: string }[];
}): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "Course",
    name: c.name,
    description: c.description,
    url: abs(c.path),
    educationalLevel: c.level,
    inLanguage: "en",
    about: { "@type": "Language", name: "French", alternateName: "fr" },
    isAccessibleForFree: c.free,
    provider: PROVIDER,
    hasPart: c.lessons.map((l) => ({ "@type": "LearningResource", name: l.title, url: abs(l.path) })),
  };
}

/** FAQPage from the questions shown on the page (answers as plain text). */
export function faqPage(items: { question: string; answer: string }[]): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((it) => ({
      "@type": "Question",
      name: it.question,
      acceptedAnswer: { "@type": "Answer", text: it.answer },
    })),
  };
}

/** JSON for a <script type="application/ld+json">, with "<" escaped so no text can close the tag. */
export function jsonLdString(data: JsonLd | JsonLd[]): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
