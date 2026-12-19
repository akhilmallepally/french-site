"use client";
// The 20-day plan: days grouped by phase, each with a checkbox. Ticked days are saved in this browser
// only (localStorage key fp-tcf-v1, components/tcf/simulator-storage.ts), never sent anywhere. The days
// arrive as props from the server, so a visitor without access gets only the days they are given.
import Link from "next/link";
import { useMemo, useSyncExternalStore } from "react";
import type { PlanDayView, PlanStep } from "@/components/tcf/plan-steps";
import { ring } from "@/components/tcf/run-results";
import { clearPlanDays, planDaysOf, readRaw, setPlanDay, subscribe } from "@/components/tcf/simulator-storage";

export type PlanPhaseView = { title: string; days: PlanDayView[] };

function Step({ step }: { step: PlanStep }) {
  return (
    <li className="flex items-start gap-3">
      <span className="mt-0.5 w-14 shrink-0 rounded-full border border-border bg-background px-2 py-0.5 text-center text-xs font-medium text-muted">{step.minutes} min</span>
      <span className="min-w-0 flex-1 break-words">
        {step.parts.map((p, i) =>
          typeof p === "string" ? (
            p
          ) : (
            <Link key={i} href={p.href} className="text-accent underline underline-offset-2">
              {p.text}
            </Link>
          ),
        )}
      </span>
    </li>
  );
}

export function PlanList({ phases, total }: { phases: PlanPhaseView[]; total: number }) {
  const raw = useSyncExternalStore(subscribe, readRaw, () => "");
  const done = useMemo(() => new Set(planDaysOf(raw)), [raw]);
  return (
    <div data-testid="tcf-plan">
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <p aria-live="polite" data-testid="tcf-plan-progress" className="font-medium">
          {done.size} of {total} days done
        </p>
        <button
          type="button"
          onClick={() => clearPlanDays()}
          disabled={done.size === 0}
          className={`rounded-full border border-border px-4 py-2 text-sm font-medium transition hover:border-accent/40 disabled:opacity-50 ${ring}`}
        >
          Clear ticks
        </button>
      </div>
      {phases.map((phase, n) => (
        <section key={phase.title} aria-labelledby={`phase-${n + 1}`} className="mt-10">
          <h2 id={`phase-${n + 1}`} className="font-serif text-2xl font-semibold">
            {phase.title}
          </h2>
          <ol className="mt-4 space-y-3">
            {phase.days.map((d) => (
              <li key={d.day} className="rounded-2xl border border-border bg-card p-4" data-testid="tcf-plan-day">
                <div className="flex items-start gap-3">
                  <input
                    type="checkbox"
                    id={`plan-day-${d.day}`}
                    checked={done.has(d.day)}
                    onChange={(e) => setPlanDay(d.day, e.target.checked)}
                    className={`mt-1 h-5 w-5 shrink-0 accent-accent ${ring}`}
                  />
                  <label htmlFor={`plan-day-${d.day}`} className="min-w-0 flex-1 font-serif text-lg font-semibold leading-snug break-words">
                    Day {d.day}: {d.title}
                  </label>
                </div>
                <ul className="mt-3 space-y-2 pl-8 text-sm">
                  {d.steps.map((s, i) => (
                    <Step key={i} step={s} />
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        </section>
      ))}
    </div>
  );
}
