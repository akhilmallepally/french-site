// Metadata and structured data for the /tcf pages. While the section isn't visible they give nothing,
// so no TCF title reaches the prerendered 404.
import type { Metadata } from "next";
import { pageMetadata, SITE_NAME, SITE_URL, type JsonLd } from "@/lib/seo";
import { tcfVisible } from "@/lib/tcf";

const EXAMS = "TCF Canada and TCF tout public";

export function tcfMetadata(title: string, description: string, path: string): Metadata {
  return tcfVisible() ? pageMetadata({ title: `${title}: ${EXAMS}`, description, path }) : {};
}

/** A free TCF page, marked as free. With `lockedSelector` (a page whose end is paid) the page is marked as not free, like a paid lesson, and that part is named (hasPart). */
export function tcfResource(name: string, description: string, path: string, lockedSelector?: string): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "LearningResource",
    name,
    description,
    url: `${SITE_URL}${path}`,
    learningResourceType: "speaking test preparation",
    inLanguage: "en",
    about: { "@type": "Language", name: "French", alternateName: "fr" },
    isAccessibleForFree: !lockedSelector,
    ...(lockedSelector ? { hasPart: { "@type": "WebPageElement", isAccessibleForFree: false, cssSelector: lockedSelector } } : {}),
    provider: { "@type": "Organization", name: SITE_NAME, url: SITE_URL },
  };
}
