"use client";
// The Tâche 2 simulator: scenario, clock, points to ask about, counters, self-rating and past runs.
// All text of a scenario arrives as props from the server, so this file holds none. The run is rated
// by the learner; nothing is recorded or graded, and progress stays in this browser.
import { useState } from "react";
import { ListenButton, SlowSwitch } from "@/components/listen";
import { freeBadge, LastRuns, maxScore, picked, Rating, ring, scoreOf, useStopSpeechOnLeave, type Ratings, type SaveState, type SimulatorCheck } from "@/components/tcf/run-results";
import { saveLastScenario, saveRun } from "@/components/tcf/simulator-storage";
import { Timer } from "@/components/tcf/timer";
import { initTimer } from "@/lib/tcf-timer";

type Text = { fr: string; en: string };
export type SimulatorScenario = { id: string; title: string; role: string; situation: Text; opening: Text; points: Text[] };
function Counter({ label, value, onChange }: { label: string; value: number; onChange: (n: number) => void }) {
  const button = `h-11 w-11 shrink-0 rounded-full border border-border bg-background text-xl font-medium transition hover:border-accent/40 disabled:cursor-not-allowed disabled:opacity-40 ${ring}`;
  return (
    <div className="rounded-2xl border border-border bg-card p-4" role="group" aria-label={label}>
      <p className="text-sm font-medium">{label}</p>
      <div className="mt-2 flex items-center justify-between gap-2">
        <button type="button" className={button} aria-label={`One fewer: ${label}`} disabled={value === 0} onClick={() => onChange(value - 1)}>
          −
        </button>
        <span className="text-3xl font-semibold tabular-nums" aria-live="polite">
          {value}
        </span>
        <button type="button" className={button} aria-label={`One more: ${label}`} onClick={() => onChange(value + 1)}>
          +
        </button>
      </div>
    </div>
  );
}

/** `titles` names the scenarios in the list of past runs; the current one is always named. */
export function Simulator({ scenario, checklist, free, titles }: { scenario: SimulatorScenario; checklist: SimulatorCheck[]; free?: boolean; titles?: Record<string, string> }) {
  const [timer, setTimer] = useState(initTimer);
  const [asked, setAsked] = useState<boolean[]>(() => scenario.points.map(() => false));
  const [questions, setQuestions] = useState(0);
  const [followUps, setFollowUps] = useState(0);
  const [ratings, setRatings] = useState<Ratings>({});
  const [saved, setSaved] = useState<SaveState>("no");
  const rated = checklist.filter((c) => ratings[c.id] !== undefined).length;
  /** Something a reset would clear, besides the clock. */
  const marked = asked.some(Boolean) || questions > 0 || followUps > 0 || rated > 0;

  useStopSpeechOnLeave();

  /** A fresh run: everything on screen is cleared. Saved runs stay. */
  function newRun() {
    setTimer(initTimer());
    setAsked(scenario.points.map(() => false));
    setQuestions(0);
    setFollowUps(0);
    setRatings({});
    setSaved("no");
  }

  function save() {
    const ok = saveRun({ date: new Date().toISOString(), task: 2, scenario: scenario.id, score: scoreOf(checklist, ratings), max: maxScore(checklist), questions, followUps });
    setSaved(ok ? "yes" : "failed");
  }

  return (
    <>
      <section aria-labelledby="run-heading" className="mt-10">
        <div className="flex flex-wrap items-center gap-3">
          <h2 id="run-heading" className="font-serif text-2xl font-semibold">
            Your run: {scenario.title}
          </h2>
          {free && <span className={freeBadge}>Free</span>}
        </div>
        <div className="mt-4 rounded-2xl border border-border bg-card p-5">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">The situation</h3>
          <p lang="fr" className="mt-1 font-serif text-lg leading-snug">
            {scenario.situation.fr}
          </p>
          <p className="mt-2 text-sm text-muted">{scenario.situation.en}</p>
          <p className="mt-3 text-sm font-medium">{scenario.role}</p>
        </div>

        <div className="mt-4">
          <Timer timer={timer} setTimer={setTimer} onStart={() => saveLastScenario(scenario.id)} marked={marked} onReset={newRun} />
        </div>

        <div className="mt-4 rounded-2xl border border-border bg-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">The examiner&apos;s opening line</h3>
            <div className="ml-auto flex items-center gap-2">
              <SlowSwitch />
              <span className="h-10 w-10 shrink-0">
                <ListenButton paragraphs={[scenario.opening.fr]} speaker={1} label="Listen to the opening line" />
              </span>
            </div>
          </div>
          <p lang="fr" className="mt-1 font-serif text-lg leading-snug">
            {scenario.opening.fr}
          </p>
          <p className="mt-2 text-sm text-muted">{scenario.opening.en}</p>
        </div>

        <h3 className="mt-6 font-serif text-xl font-semibold">Points to ask about</h3>
        <p className="mt-1 text-sm text-muted">Tap a point once you&apos;ve asked about it.</p>
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
          {scenario.points.map((p, i) => (
            <li key={p.fr} className="flex">
              <button
                type="button"
                aria-pressed={asked[i]}
                onClick={() => setAsked((now) => now.map((v, n) => (n === i ? !v : v)))}
                className={`flex min-h-12 w-full items-start gap-3 rounded-xl border px-4 py-2.5 text-left transition ${ring} ${picked(asked[i])}`}
              >
                <span aria-hidden="true" className="w-4 shrink-0 font-semibold">
                  {asked[i] ? "✓" : "○"}
                </span>
                <span className="min-w-0">
                  <span lang="fr" className="block font-serif text-lg leading-snug">
                    {p.fr}
                  </span>
                  <span className="block text-sm text-muted">{p.en}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Counter label="Questions asked" value={questions} onChange={setQuestions} />
          <Counter label="Follow-up questions" value={followUps} onChange={setFollowUps} />
        </div>
        <p className="mt-2 text-sm text-muted">A follow-up builds on an answer you&apos;ve just heard. A follow-up is also a question, so add it to both counters.</p>
      </section>

      <Rating checklist={checklist} done={timer.phase === "done"} ratings={ratings} setRatings={setRatings} saved={saved} onSave={save} onNewRun={newRun} />
      <LastRuns task={2} titles={{ ...titles, [scenario.id]: scenario.title }} />
    </>
  );
}
