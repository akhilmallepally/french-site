import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import Link from "next/link";
import { Suspense } from "react";
import { AccessLock, LockSlot } from "@/components/access-lock";
import { PracticeLevels } from "@/components/practice-levels";
import { getAllLessons, getProgressIndex, isFreeLevel, LEVEL_INFO, LEVELS } from "@/lib/lessons";
import { buildPracticeIndex, type PracticeLesson } from "@/lib/practice";
import { READING_SECTION_NAME } from "@/lib/reading-name";

export const metadata: Metadata = pageMetadata({
  title: "Practice",
  description: "Every unit review and level review of the French course in one place, with your best score on each.",
  path: "/practice",
});

/**
 * An index of the review lessons that already exist, by level and unit, in course order. No new
 * exercises: each entry links to the review lesson's own exercises (#practice). The list is static;
 * best scores are read in the browser (PracticeLevels), and only the paid-level locks read the session.
 */
export default function PracticePage() {
  const index = getProgressIndex();
  const catalogue: PracticeLesson[] = getAllLessons().map((l) => ({
    id: l.id,
    title: l.title,
    href: l.href,
    level: l.level,
    unit: l.unit,
    type: l.type,
    free: isFreeLevel(l.level),
    exercises: index.lessons[l.id]?.exercises.length ?? 0,
  }));
  const levels = buildPracticeIndex(catalogue);
  const levelNames = Object.fromEntries(LEVELS.map((level) => [level, LEVEL_INFO[level].name]));
  const locks = Object.fromEntries(
    levels
      .filter((l) => !l.free)
      .map((l) => [
        l.level,
        <Suspense key={l.level} fallback={<LockSlot subject={l.level} locked={null} />}>
          <AccessLock subject={l.level} />
        </Suspense>,
      ]),
  );

  return (
    <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <h1 className="font-serif text-4xl font-semibold tracking-tight">Practice</h1>
      <p className="mt-3 max-w-2xl text-muted">
        Every unit review and level review in one place, with your best score. Each review mixes the exercises of its unit; open one
        to practise on its own page.
      </p>
      <PracticeLevels levels={levels} levelNames={levelNames} locks={locks} />
      <section aria-labelledby="practice-conjugation-heading" className="mt-10 rounded-2xl border border-border bg-card p-5">
        <h2 id="practice-conjugation-heading" className="font-serif text-xl font-semibold">
          Conjugation
        </h2>
        <p className="mt-1 text-sm text-muted">
          Type the forms of the 100 most common verbs in 13 tenses, or take a mixed drill. The first 20 verbs are free in the présent and the passé composé.
        </p>
        <Link
          href="/conjugation"
          className="mt-3 inline-block text-sm font-medium text-accent underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          Go to Conjugation →
        </Link>
      </section>
      <section aria-labelledby="practice-reading-heading" className="mt-4 rounded-2xl border border-border bg-card p-5">
        <h2 id="practice-reading-heading" className="font-serif text-xl font-semibold">
          {READING_SECTION_NAME}
        </h2>
        <p className="mt-1 text-sm text-muted">Short original texts in French, from A1 to C2, each with six questions and your best score.</p>
        <Link
          href="/reading"
          className="mt-3 inline-block text-sm font-medium text-accent underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          Go to {READING_SECTION_NAME} →
        </Link>
      </section>
    </main>
  );
}
