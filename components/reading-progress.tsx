"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { isCompleted, progressStore, type ProgressData } from "@/lib/progress";
import { READING_SECTION_NAME } from "@/lib/reading-name";

/** One text as /progress needs it: metadata only, in level and order. */
export type ReadingCatalogueItem = { id: string; title: string; href: string; level: string };

/**
 * The /progress "Reading" section (docs/plans/reading.md, section 5): per level, texts done (best
 * score of 80% or more, as for lessons) and each best score, plus the next text to read. Readings
 * never count towards a level's lessons. Read from progressStore after mount; until then the rows
 * keep their place with empty slots, so nothing moves.
 */
export function ReadingProgress({ catalogue }: { catalogue: ReadingCatalogueItem[] }) {
  const [data, setData] = useState<ProgressData | null>(null);

  useEffect(() => {
    let active = true;
    const load = () =>
      progressStore.getAll().then((all) => {
        if (active) setData(all);
      });
    void load();
    const unsubscribe = progressStore.subscribe(() => void load());
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const levels = [...new Set(catalogue.map((r) => r.level))];
  const done = (id: string) => isCompleted(data?.lessons[id]);
  // The next text: the first one not done, from the highest level with a text done (or the very first).
  const lastDone = catalogue.reduce((i, r, k) => (done(r.id) ? k : i), -1);
  const next = data ? catalogue.slice(Math.max(0, lastDone)).find((r) => !done(r.id)) ?? catalogue.find((r) => !done(r.id)) : undefined;

  return (
    <section aria-labelledby="reading-progress-heading" className="mt-12" data-testid="reading-progress">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="reading-progress-heading" className="font-serif text-2xl font-semibold">
          {READING_SECTION_NAME}
        </h2>
        <Link href="/reading" className="text-sm font-medium text-accent underline-offset-2 hover:underline">
          All texts →
        </Link>
      </div>
      <p className="mt-1 min-h-6 text-sm text-muted">
        {next ? (
          <>
            Next text:{" "}
            <Link href={next.href} lang="fr" className="font-medium text-foreground hover:text-accent hover:underline">
              {next.title}
            </Link>{" "}
            ({next.level})
          </>
        ) : data ? (
          "You've done every text."
        ) : null}
      </p>
      <ul className="mt-4 divide-y divide-border rounded-2xl border border-border bg-card">
        {levels.map((level) => {
          const texts = catalogue.filter((r) => r.level === level);
          const count = texts.filter((r) => done(r.id)).length;
          return (
            <li key={level} className="px-5 py-3">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                <h3 className="font-semibold">{level}</h3>
                <span className="min-w-[7rem] text-right text-sm tabular-nums text-muted" data-testid={`reading-done-${level}`}>
                  {data ? `${count} of ${texts.length} done` : ""}
                </span>
              </div>
              <ul className="mt-1 grid gap-x-6 gap-y-0.5 text-sm sm:grid-cols-2">
                {texts.map((r) => {
                  const best = data?.lessons[r.id];
                  return (
                    <li key={r.id} className="flex items-baseline justify-between gap-3">
                      <Link href={r.href} lang="fr" className="truncate hover:text-accent hover:underline">
                        {r.title}
                      </Link>
                      <span className={`shrink-0 tabular-nums ${best && isCompleted(best) ? "text-emerald-800" : "text-muted"}`}>
                        {best ? `${isCompleted(best) ? "✓ " : ""}${best.bestScore} / ${best.bestTotal}` : data ? "–" : ""}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
