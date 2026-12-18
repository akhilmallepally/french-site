"use client";
// What both simulators share: stopping the voice on the way out, the self-rating checklist and the
// last saved runs. Text arrives as props; progress stays in this browser.
import { useEffect, useMemo, useSyncExternalStore, type Dispatch, type SetStateAction } from "react";
import { readRaw, runsOf, subscribe, type TcfRun } from "@/components/tcf/simulator-storage";
import { primaryButton, secondaryButton } from "@/components/tcf/timer";
import { speechPlayer } from "@/lib/speech-player";

export type SimulatorCheck = { id: string; text: string };
export type Ratings = Record<string, number>;
export type SaveState = "no" | "yes" | "failed";

const RATINGS = ["Not yet", "Partly", "Yes"];
const SHOWN = 5;
export const ring = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
export const picked = (on: boolean) => (on ? "border-accent/40 bg-accent/10 text-accent" : "border-border bg-background hover:border-accent/40");
export const freeBadge = "rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-900";

export const maxScore = (checklist: SimulatorCheck[]) => checklist.length * (RATINGS.length - 1);
export const scoreOf = (checklist: SimulatorCheck[], ratings: Ratings) => checklist.reduce((sum, c) => sum + (ratings[c.id] ?? 0), 0);

// Leaving the page stops the voice. The cleanup runs on unmount and when a client-side navigation
// only hides the page; pagehide covers closing the tab.
export function useStopSpeechOnLeave() {
  useEffect(() => {
    const quiet = () => speechPlayer.stop();
    window.addEventListener("pagehide", quiet);
    return () => {
      window.removeEventListener("pagehide", quiet);
      quiet();
    };
  }, []);
}

type RatingProps = {
  checklist: SimulatorCheck[];
  done: boolean;
  ratings: Ratings;
  setRatings: Dispatch<SetStateAction<Ratings>>;
  saved: SaveState;
  onSave: () => void;
  onNewRun: () => void;
};

export function Rating({ checklist, done, ratings, setRatings, saved, onSave, onNewRun }: RatingProps) {
  const rated = checklist.filter((c) => ratings[c.id] !== undefined).length;
  return (
    <section aria-labelledby="rate-heading" className="mt-10">
      <h2 id="rate-heading" className="font-serif text-2xl font-semibold">
        Rate yourself
      </h2>
      {!done ? (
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
            {rated < checklist.length ? `${rated} of ${checklist.length} lines rated.` : `Your total: ${scoreOf(checklist, ratings)} of ${maxScore(checklist)}.`}
          </p>
          <div className="mt-3 flex flex-wrap gap-3">
            <button type="button" className={primaryButton} disabled={rated < checklist.length || saved === "yes"} onClick={onSave}>
              Save this run
            </button>
            <button type="button" className={secondaryButton} onClick={onNewRun}>
              Start a new run
            </button>
          </div>
          <p className="mt-2 text-sm font-medium" role="status">
            {saved === "yes" ? "Run saved." : saved === "failed" ? "This browser couldn't save the run." : ""}
          </p>
        </>
      )}
    </section>
  );
}

/** The last runs of one task. `titles` maps a scenario's or prompt's id to its title. */
export function LastRuns({ task, titles }: { task: 2 | 3; titles: Record<string, string> }) {
  const raw = useSyncExternalStore(subscribe, readRaw, () => "");
  const runs: TcfRun[] = useMemo(
    () =>
      runsOf(raw)
        .filter((r) => (r.task ?? 2) === task)
        .slice(-SHOWN)
        .reverse(),
    [raw, task],
  );
  return (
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
                {Object.hasOwn(titles, r.scenario) ? `: ${titles[r.scenario]}` : ""}
              </p>
              <p className="text-sm text-muted">
                Checklist {r.score} of {r.max}.{r.questions !== undefined && ` Questions: ${r.questions}.`}
                {r.followUps !== undefined && ` Follow-ups: ${r.followUps}.`}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
