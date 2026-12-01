"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { isCompleted, progressStore, type ProgressData } from "@/lib/progress";

/** One text as the list shows it: metadata only, the same as the page shell. */
export type ReadingListItem = { id: string; title: string; href: string; order: number; type: string; length: string; free: boolean };
export type ReadingListLevel = { level: string; name: string; anchor: string; items: ReadingListItem[] };

/**
 * The /reading list. The structure comes from the server (static); this learner's best scores are
 * read from progressStore after mount into slots of fixed width, so nothing shifts. Locks for premium
 * texts stream in from the server (`locks`, by text id), each in a slot of its own fixed size.
 */
export function ReadingList({ levels, locks }: { levels: ReadingListLevel[]; locks: Record<string, ReactNode> }) {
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

  return (
    <div className="mt-8 space-y-10">
      {levels.map((l) => (
        <section key={l.level} id={l.anchor} aria-labelledby={`${l.anchor}-heading`} className="scroll-mt-6">
          <h2 id={`${l.anchor}-heading`} className="font-serif text-2xl font-semibold">
            {l.level} <span className="font-sans text-base font-normal text-muted">· {l.name}</span>
          </h2>
          <ol className="mt-3 divide-y divide-border rounded-2xl border border-border bg-card">
            {l.items.map((item) => {
              const best = data?.lessons[item.id];
              const score = !data ? "" : best ? `${isCompleted(best) ? "✓ " : ""}Meilleur score ${best.bestScore} / ${best.bestTotal}` : "Pas encore lu";
              return (
                <li key={item.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 py-3.5" data-testid="reading-item">
                  <div className="min-w-0">
                    <Link
                      href={item.href}
                      lang="fr"
                      className="font-medium hover:text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                    >
                      {item.title}
                    </Link>
                    <p lang="fr" className="text-sm text-muted">
                      {item.type} · {item.length}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-3 text-sm">
                    {item.free ? (
                      <span className="inline-flex h-6 min-w-[8.5rem] items-center">
                        <span lang="fr" className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-900">
                          Gratuit
                        </span>
                      </span>
                    ) : (
                      locks[item.id]
                    )}
                    <span
                      lang="fr"
                      data-testid="reading-score"
                      className={`inline-block min-w-[11rem] text-right tabular-nums text-muted ${best && isCompleted(best) ? "text-emerald-800" : ""}`}
                    >
                      {score}
                    </span>
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      ))}
    </div>
  );
}
