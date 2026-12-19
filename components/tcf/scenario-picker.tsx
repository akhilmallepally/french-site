"use client";
// The picker for a visitor with access: the list of paid scenarios (Tâche 2) or questions (Tâche 3,
// `kind="question"`), a "Random scenario" / "Random question" button and the chosen run. The runs arrive as server-rendered nodes in `items`; only the chosen
// one is shown, and it starts fresh each time it's chosen. This file holds no scenario text.
import { useState, type ReactNode } from "react";
import { picked, ring } from "@/components/tcf/run-results";

export type PickerItem = { id: string; title: string; titleFr?: string; register?: "vous" | "tu"; node: ReactNode };

const WORDS = {
  scenario: { one: "scenario", many: "scenarios", intro: "Choose a scenario, or let the site choose one for you. Each has an optional warm-up, then the same timed run." },
  question: { one: "question", many: "questions", intro: "Choose a question, or let the site choose one for you. Each has the same timed run, with the follow-up and the checklist." },
} as const;

export function ScenarioPicker({ items, kind = "scenario" }: { items: PickerItem[]; kind?: "scenario" | "question" }) {
  const w = WORDS[kind];
  const [chosen, setChosen] = useState<string | null>(null);
  const current = items.find((i) => i.id === chosen);

  function random() {
    const others = items.filter((i) => i.id !== chosen);
    const pool = others.length ? others : items;
    setChosen(pool[Math.floor(Math.random() * pool.length)].id);
  }

  return (
    <section aria-labelledby="more-heading" className="mt-14 border-t border-border pt-8" data-testid={`tcf-${kind === "question" ? "prompt" : "scenario"}-picker`}>
      <h2 id="more-heading" className="font-serif text-2xl font-semibold">
        {`More ${w.many}`}
      </h2>
      <p className="mt-2 text-muted">{w.intro}</p>
      <div className="mt-4">
        <button
          type="button"
          onClick={random}
          className={`rounded-full border border-accent bg-accent px-5 py-2.5 text-sm font-medium text-white transition hover:opacity-90 ${ring}`}
        >
          {`Random ${w.one}`}
        </button>
      </div>
      <ul className="mt-4 grid gap-2 sm:grid-cols-2">
        {items.map((i) => (
          <li key={i.id} className="flex">
            <button
              type="button"
              aria-pressed={chosen === i.id}
              onClick={() => setChosen(i.id)}
              className={`flex min-h-12 w-full flex-col rounded-xl border px-4 py-2.5 text-left transition ${ring} ${picked(chosen === i.id)}`}
            >
              <span className="font-medium">{i.title}</span>
              {i.titleFr && (
                <span lang="fr" className="text-sm text-muted">
                  {i.titleFr} ({i.register})
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>
      {current ? (
        <div key={current.id} data-testid={`tcf-${kind === "question" ? "prompt" : "scenario"}-run`}>
          {current.node}
        </div>
      ) : (
        <p className="mt-6 text-muted">Nothing chosen yet.</p>
      )}
    </section>
  );
}
