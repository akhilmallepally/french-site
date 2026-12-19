"use client";
// The Tâche 3 simulator: the question, the clock, the examiner's follow-up, self-rating and past
// runs. The text arrives as props from the server. Nothing is recorded or graded.
import { useState } from "react";
import { ListenButton, SlowSwitch } from "@/components/listen";
import { freeBadge, LastRuns, maxScore, Rating, scoreOf, useStopSpeechOnLeave, type Ratings, type SaveState, type SimulatorCheck } from "@/components/tcf/run-results";
import { saveLastScenario, saveRun } from "@/components/tcf/simulator-storage";
import { secondaryButton, Timer } from "@/components/tcf/timer";
import { paragraphChunks } from "@/lib/speech";
import { speechPlayer } from "@/lib/speech-player";
import { initTimer } from "@/lib/tcf-timer";

type Text = { fr: string; en: string };
export type SimulatorPrompt = { id: string; title: string; prompt: Text; followUp: Text };

/** The player's id for the follow-up read on request (the Listen button beside it has its own). */
const FOLLOW_UP = "tcf-follow-up";

function Spoken({ heading, text, label }: { heading: string; text: Text; label: string }) {
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">{heading}</h3>
        <div className="ml-auto flex items-center gap-2">
          <SlowSwitch />
          <span className="h-10 w-10 shrink-0">
            <ListenButton paragraphs={[text.fr]} speaker={1} label={label} />
          </span>
        </div>
      </div>
      <p lang="fr" className="mt-1 font-serif text-lg leading-snug">
        {text.fr}
      </p>
      <p className="mt-2 text-sm text-muted">{text.en}</p>
    </>
  );
}

/** `titles` names saved runs (public titles of every prompt); without it only this prompt's title is known. */
export function SimulatorTask3({ prompt, checklist, free, titles }: { prompt: SimulatorPrompt; checklist: SimulatorCheck[]; free?: boolean; titles?: Record<string, string> }) {
  const [timer, setTimer] = useState(() => initTimer(3));
  const [asked, setAsked] = useState(false);
  const [ratings, setRatings] = useState<Ratings>({});
  const [saved, setSaved] = useState<SaveState>("no");
  const marked = asked || Object.keys(ratings).length > 0;

  useStopSpeechOnLeave();

  /** Shows the follow-up and reads it (with no French voice, it's only shown). */
  function askFollowUp() {
    setAsked(true);
    speechPlayer.stop();
    speechPlayer.toggle(FOLLOW_UP, paragraphChunks([prompt.followUp.fr]).map((c) => ({ ...c, speaker: 1 })));
  }

  /** A fresh run: everything on screen is cleared. Saved runs stay. */
  function newRun() {
    speechPlayer.stop();
    setTimer(initTimer(3));
    setAsked(false);
    setRatings({});
    setSaved("no");
  }

  function save() {
    const ok = saveRun({ date: new Date().toISOString(), task: 3, scenario: prompt.id, score: scoreOf(checklist, ratings), max: maxScore(checklist) });
    setSaved(ok ? "yes" : "failed");
  }

  return (
    <>
      <section aria-labelledby="run-heading" className="mt-10">
        <div className="flex flex-wrap items-center gap-3">
          <h2 id="run-heading" className="font-serif text-2xl font-semibold">
            Your run: {prompt.title}
          </h2>
          {free && <span className={freeBadge}>Free</span>}
        </div>
        <div className="mt-4 rounded-2xl border border-border bg-card p-5">
          <Spoken heading="The examiner's question" text={prompt.prompt} label="Listen to the question" />
        </div>

        <div className="mt-4">
          <Timer task={3} timer={timer} setTimer={setTimer} onStart={() => saveLastScenario(prompt.id)} marked={marked} onReset={newRun} />
        </div>

        <div className="mt-4 rounded-2xl border border-border bg-card p-5">
          <p className="text-sm text-muted">When you&apos;ve given your opinion, ask for the follow-up question and answer it.</p>
          <button type="button" className={`mt-3 ${secondaryButton}`} onClick={askFollowUp}>
            Follow-up question
          </button>
          <div aria-live="polite">
            {asked && (
              <div className="mt-4">
                <Spoken heading="The follow-up" text={prompt.followUp} label="Listen to the follow-up" />
              </div>
            )}
          </div>
        </div>
      </section>

      <Rating checklist={checklist} done={timer.phase === "done"} ratings={ratings} setRatings={setRatings} saved={saved} onSave={save} onNewRun={newRun} />
      <LastRuns task={3} titles={titles ?? { [prompt.id]: prompt.title }} />
    </>
  );
}
