import type { Metadata } from "next";
import { Suspense } from "react";
import { AccessLock, LockSlot } from "@/components/access-lock";
import { ReadingList, type ReadingListLevel } from "@/components/reading-list";
import { LEVEL_INFO, LEVELS, levelToSlug } from "@/lib/lessons";
import { listReadings } from "@/lib/reading";
import { lengthLine, TEXT_TYPE_LABELS } from "@/lib/reading-labels";
import { READING_SECTION_NAME } from "@/lib/reading-name";

export const metadata: Metadata = {
  title: READING_SECTION_NAME,
  description: "Short original French texts from A1 to C2, ten or more per level, each with six comprehension questions in French.",
  alternates: { canonical: "/reading" },
};

/**
 * Every reading text by level (docs/plans/reading.md, section 4). The list is static metadata; best
 * scores are read in the browser (ReadingList), and only the premium texts' locks read the session.
 */
export default function ReadingPage() {
  const readings = listReadings();
  const levels: ReadingListLevel[] = LEVELS.map((level) => ({
    level,
    name: LEVEL_INFO[level].name,
    anchor: levelToSlug(level),
    items: readings
      .filter((r) => r.level === level)
      .map((r) => ({ id: r.id, title: r.title, href: r.href, order: r.order, type: TEXT_TYPE_LABELS[r.textType], length: lengthLine(r.words), free: r.access === "free" })),
  })).filter((l) => l.items.length > 0);
  const locks = Object.fromEntries(
    readings
      .filter((r) => r.access === "premium")
      .map((r) => [
        r.id,
        <Suspense key={r.id} fallback={<LockSlot subject={r.title} locked={null} />}>
          <AccessLock subject={r.title} />
        </Suspense>,
      ]),
  );

  return (
    <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <h1 className="font-serif text-4xl font-semibold tracking-tight">{READING_SECTION_NAME}</h1>
      <p className="mt-3 max-w-2xl text-muted">
        Short original texts in French, from A1 to C2 (twenty each at A1, A2 and B1, fifteen at B2, ten each at C1 and C2): messages, notices, articles, letters, interviews and stories.
        Each has a short glossary and six questions in French, and your best score is saved like a lesson&apos;s.
      </p>
      <ReadingList levels={levels} locks={locks} />
    </main>
  );
}
