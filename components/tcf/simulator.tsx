"use client";
// The Tâche 2 simulator: scenario, clock, points to ask about, counters, self-rating and past runs.
// All text of a scenario arrives as props from the server, so this file holds none. The run is rated
// by the learner; nothing is recorded or graded, and progress stays in this browser.
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { ListenButton, SlowSwitch } from "@/components/listen";
import { readRaw, runsOf, saveLastScenario, saveRun, subscribe } from "@/components/tcf/simulator-storage";
import { primaryButton, secondaryButton, Timer } from "@/components/tcf/timer";
import { speechPlayer } from "@/lib/speech-player";
import { initTimer } from "@/lib/tcf-timer";

type Text = { fr: string; en: string };
export type SimulatorScenario = { id: string; title: string; role: string; situation: Text; opening: Text; points: Text[] };
export type SimulatorCheck = { id: string; text: string };

const RATINGS = ["Not yet", "Partly", "Yes"];
const SHOWN = 5;
const ring = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const picked = (on: boolean) => (on ? "border-accent/40 bg-accent/10 text-accent" : "border-border bg-background hover:border-accent/40");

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

export function Simulator({ scenario, checklist, free }: { scenario: SimulatorScenario; checklist: SimulatorCheck[]; free?: boolean }) {
  const [timer, setTimer] = useState(initTimer);
  const [asked, setAsked] = useState<boolean[]>(() => scenario.points.map(() => false));
  const [questions, setQuestions] = useState(0);
  const [followUps, setFollowUps] = useState(0);
  const [ratings, setRatings] = useState<Record<string, number>>({});
  const [saved, setSaved] = useState<"no" | "yes" | "failed">("no");
  const raw = useSyncExternalStore(subscribe, readRaw, () => "");
  const runs = useMemo(() => runsOf(raw).slice(-SHOWN).reverse(), [raw]);

  const max = checklist.length * (RATINGS.length - 1);
  const rated = checklist.filter((c) => ratings[c.id] !== undefined).length;
  const score = checklist.reduce((sum, c) => sum + (ratings[c.id] ?? 0), 0);
  /** Something a reset would clear, besides the clock. */
  const marked = asked.some(Boolean) || questions > 0 || followUps > 0 || rated > 0;

  // Leaving the page stops the voice. The cleanup runs on unmount and when a client-side
  // navigation only hides this page; pagehide covers closing the tab.
  useEffect(() => {
    const quiet = () => speechPlayer.stop();
    window.addEventListener("pagehide", quiet);
    return () => {
      window.removeEventListener("pagehide", quiet);
      quiet();
    };
  }, []);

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
    const ok = saveRun({ date: new Date().toISOString(), scenario: scenario.id, score, max, questions, followUps });
    setSaved(ok ? "yes" : "failed");
  }

  return (
    <>
      <section aria-labelledby="run-heading" className="mt-10">
        <div className="flex flex-wrap items-center gap-3">
          <h2 id="run-heading" className="font-serif text-2xl font-semibold">
            Your run: {scenario.title}
          </h2>
          {free && <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-900">Free</span>}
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

      <section aria-labelledby="rate-heading" className="mt-10">
        <h2 id="rate-heading" className="font-serif text-2xl font-semibold">
          Rate yourself
        </h2>
        {timer.phase !== "done" ? (
          <p className="mt-2 text-muted">The checklist appears when the time is up or when you end the run.</p>
        ) : (
          <>
            <p className="mt-2 text-muted">For each line: 0 for not yet, 1 for partly, 2 for yes. This is practice advice, not how the test is marked.</p>
            <ol className="mt-4 space-y-3">
              {checklist.map((c) => (
                <li key={c.id} className="rounded-2xl border border-border bg-card px-4 py-3">
                  <fieldset disabled={saved === "yes"}>
                    <legend className="float-left w-full">{c.text}</legend>
                    <div className="clear-both flex flex-wrap gap-2 pt-2">
                      {RATINGS.map((word, value) => (
                        <button
                          key={word}
                          type="button"
                          aria-pressed={ratings[c.id] === value}
                          onClick={() => setRatings((now) => ({ ...now, [c.id]: value }))}
                          className={`min-h-10 rounded-full border px-3.5 py-1.5 text-sm transition-colors ${ring} ${picked(ratings[c.id] === value)}`}
                        >
                          {value} · {word}
                        </button>
                      ))}
                    </div>
                  </fieldset>
                </li>
              ))}
            </ol>
            <p className="mt-4 font-medium" aria-live="polite">
              {rated < checklist.length ? `${rated} of ${checklist.length} lines rated.` : `Your total: ${score} of ${max}.`}
            </p>
            <div className="mt-3 flex flex-wrap gap-3">
              <button type="button" className={primaryButton} disabled={rated < checklist.length || saved === "yes"} onClick={save}>
                Save this run
              </button>
              <button type="button" className={secondaryButton} onClick={newRun}>
                Start a new run
              </button>
            </div>
            <p className="mt-2 text-sm font-medium" role="status">
              {saved === "yes" ? "Run saved." : saved === "failed" ? "This browser couldn't save the run." : ""}
            </p>
          </>
        )}
      </section>

      <section aria-labelledby="runs-heading" className="mt-10">
        <h2 id="runs-heading" className="font-serif text-2xl font-semibold">
          Your last runs
        </h2>
        <p className="mt-2 text-sm text-muted">Your progress stays on this device, in this browser. It is lost if you clear your browser data.</p>
        {runs.length === 0 ? (
          <p className="mt-3 text-muted">No saved runs yet.</p>
        ) : (
          <ul className="mt-3 space-y-2" data-testid="tcf-runs">
            {runs.map((r) => (
              <li key={r.date} className="rounded-2xl border border-border bg-card px-4 py-3">
                <p className="font-medium">
                  {new Date(r.date).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}
                  {r.scenario === scenario.id ? `: ${scenario.title}` : ""}
                </p>
                <p className="text-sm text-muted">
                  Checklist {r.score} of {r.max}. Questions: {r.questions}. Follow-ups: {r.followUps}.
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
