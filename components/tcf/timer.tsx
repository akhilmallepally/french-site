"use client";
// The simulator's clock card: large figures, the phase, the controls and the optional beep. The clock
// itself is lib/tcf-timer.ts; the state belongs to the simulator, so a new run can reset it.
import { useEffect, useLayoutEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { end, formatClock, isFresh, isRunning, pause, skipPreparation, speakingStage, start, tick, type SpeakingStage, type TimerPhase, type TimerState } from "@/lib/tcf-timer";

const ring = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
export const primaryButton = `min-h-11 rounded-full bg-accent px-6 py-2.5 font-medium text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40 ${ring}`;
export const secondaryButton = `min-h-11 rounded-full border border-border bg-card px-5 py-2.5 font-medium transition hover:border-accent/40 disabled:cursor-not-allowed disabled:opacity-40 ${ring}`;

const PHASE_LABEL: Record<TimerPhase, string> = { preparation: "Preparation", exchange: "Conversation", speaking: "Speaking", done: "Run over" };
const ANNOUNCE: Record<TimerPhase, string> = {
  preparation: "Preparation started. You have 2 minutes.",
  exchange: "The conversation starts now. You have 3 minutes 30.",
  speaking: "Start speaking. You have 4 minutes 30.",
  done: "The run is over.",
};
/** Tâche 3 only. Times are into the answer, with the time left on the clock. */
const MARKERS: { stage: SpeakingStage; text: string }[] = [
  { stage: "opening", text: "Opening: the question in your words, then your view." },
  { stage: "arguments", text: "Around 0:30 in (4:00 left): your arguments." },
  { stage: "conclusion", text: "Around 4:00 in (0:30 left): your conclusion." },
];

/** A short tone. Audio can be missing or blocked: then there is simply no sound. */
function beep(context: AudioContext | null) {
  try {
    if (!context) return;
    const tone = context.createOscillator();
    const volume = context.createGain();
    volume.gain.value = 0.15;
    tone.frequency.value = 880;
    tone.connect(volume).connect(context.destination);
    tone.start();
    tone.stop(context.currentTime + 0.25);
  } catch {}
}

type TimerProps = {
  task?: 2 | 3;
  timer: TimerState;
  setTimer: Dispatch<SetStateAction<TimerState>>;
  onStart: () => void;
  /** The learner has ticked, counted or rated something, so Reset has work to do. */
  marked: boolean;
  /** Clears the whole run, the clock included. */
  onReset: () => void;
};

export function Timer({ task = 2, timer, setTimer, onStart, marked, onReset }: TimerProps) {
  const [sound, setSound] = useState(false);
  const [markers, setMarkers] = useState(true);
  const audio = useRef<AudioContext | null>(null);
  const lastPhase = useRef(timer.phase);
  const running = isRunning(timer);
  const fresh = isFresh(timer);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => setTimer((t) => tick(t, Date.now())), 200);
    return () => window.clearInterval(id);
  }, [running, setTimer]);

  // Leaving the page stops the clock. A layout effect's cleanup also runs when a client-side
  // navigation only hides this page. (The Listen buttons stop the voice the same way.)
  useLayoutEffect(() => {
    const stop = () => setTimer((t) => pause(t, Date.now()));
    window.addEventListener("pagehide", stop);
    return () => {
      window.removeEventListener("pagehide", stop);
      stop();
    };
  }, [setTimer]);

  // One beep on the way into the exchange and one at the end; none on a reset.
  useEffect(() => {
    if (lastPhase.current === timer.phase) return;
    lastPhase.current = timer.phase;
    if (sound && (timer.phase === "exchange" || timer.phase === "done")) beep(audio.current);
  }, [timer.phase, sound]);

  /** Browsers only allow sound after a press, so the context is made or woken in a click handler. */
  function wakeAudio() {
    try {
      audio.current ??= new AudioContext();
      void audio.current.resume();
    } catch {}
  }

  function go(next: (t: TimerState) => TimerState) {
    if (sound) wakeAudio();
    setTimer(next);
  }

  const stage = fresh ? null : speakingStage(timer);
  const toggle = (on: boolean) =>
    `mt-3 inline-flex min-h-10 items-center rounded-full border px-3.5 text-sm font-medium transition-colors ${ring} ${on ? "border-accent/40 bg-accent/10 text-accent" : "border-border bg-background hover:border-accent/40"}`;

  return (
    <div className="rounded-2xl border border-border bg-card p-5 text-center" data-testid="tcf-timer">
      <p className={`text-sm font-semibold uppercase tracking-wide ${fresh ? "text-muted" : "text-accent"}`}>{PHASE_LABEL[timer.phase]}</p>
      <p role="timer" className="mt-1 text-6xl font-semibold tabular-nums">
        {formatClock(timer.remainingMs)}
      </p>
      <p className="sr-only" aria-live="assertive">
        {fresh ? "" : ANNOUNCE[timer.phase]}
      </p>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        {timer.phase !== "done" && (
          <button
            type="button"
            className={primaryButton}
            onClick={() => {
              if (running) return setTimer((t) => pause(t, Date.now()));
              onStart();
              go((t) => start(t, Date.now()));
            }}
          >
            {running ? "Pause" : fresh ? "Start" : "Resume"}
          </button>
        )}
        {timer.phase === "preparation" && (
          <button
            type="button"
            className={secondaryButton}
            onClick={() => {
              onStart();
              go((t) => skipPreparation(t, Date.now()));
            }}
          >
            Skip preparation
          </button>
        )}
        {(timer.phase === "exchange" || (timer.phase === "speaking" && !fresh)) && (
          <button type="button" className={secondaryButton} onClick={() => go(() => end())}>
            End the run
          </button>
        )}
        <button type="button" className={secondaryButton} disabled={fresh && !marked} onClick={onReset}>
          Reset
        </button>
      </div>
      <div className="flex flex-wrap justify-center gap-x-2">
        <button
          type="button"
          role="switch"
          aria-checked={sound}
          onClick={() => {
            if (!sound) wakeAudio();
            setSound(!sound);
          }}
          className={toggle(sound)}
        >
          {task === 3 ? "Beep when time is up" : "Beep between phases"}: {sound ? "on" : "off"}
        </button>
        {task === 3 && (
          <button type="button" role="switch" aria-checked={markers} onClick={() => setMarkers(!markers)} className={toggle(markers)}>
            Time markers: {markers ? "on" : "off"}
          </button>
        )}
      </div>
      {task === 3 && markers && (
        <div className="mt-4 border-t border-border pt-3 text-left text-sm">
          <p className="font-medium">Our advice, not an exam rule</p>
          <ul className="mt-1 space-y-1">
            {MARKERS.map((m) => (
              <li key={m.stage} aria-current={stage === m.stage ? "step" : undefined} className={stage === m.stage ? "font-semibold text-accent" : "text-muted"}>
                {m.text}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
