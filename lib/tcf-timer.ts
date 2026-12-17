// The Tâche 2 simulator's clock (docs/plans/tcf.md, section 5): preparation, then the exchange.
// Pure functions: the caller passes the time in milliseconds. Time is worked out from timestamps, so
// a slowed or delayed tick (a background tab) loses nothing.

export const TASK2_SECONDS = { preparation: 120, exchange: 210 } as const;

export type TimerPhase = "preparation" | "exchange" | "done";
/** `remainingMs` is what the phase had left at `since`; `since` is null while the clock is stopped. */
export type TimerState = { phase: TimerPhase; remainingMs: number; since: number | null };

const PREPARATION_MS = TASK2_SECONDS.preparation * 1000;
const EXCHANGE_MS = TASK2_SECONDS.exchange * 1000;

export const initTimer = (): TimerState => ({ phase: "preparation", remainingMs: PREPARATION_MS, since: null });

const done = (): TimerState => ({ phase: "done", remainingMs: 0, since: null });

export const isRunning = (t: TimerState) => t.since !== null;
/** Nothing has happened yet. */
export const isFresh = (t: TimerState) => t.phase === "preparation" && t.since === null && t.remainingMs === PREPARATION_MS;

/** Brings the clock up to `now`: preparation runs into the exchange, and the exchange ends. */
export function tick(t: TimerState, now: number): TimerState {
  if (t.since === null) return t;
  const left = t.remainingMs - Math.max(0, now - t.since);
  if (left > 0) return { ...t, remainingMs: left, since: now };
  // The time over the end of preparation belongs to the exchange.
  if (t.phase === "preparation") return tick({ phase: "exchange", remainingMs: EXCHANGE_MS, since: now + left }, now);
  return done();
}

/** Starts, or resumes after a pause. */
export function start(t: TimerState, now: number): TimerState {
  return t.phase === "done" || t.since !== null ? t : { ...t, since: now };
}

export function pause(t: TimerState, now: number): TimerState {
  return { ...tick(t, now), since: null };
}

export const reset = (): TimerState => initTimer();

/** Ends preparation now and starts the exchange. Does nothing once the exchange has begun. */
export function skipPreparation(t: TimerState, now: number): TimerState {
  const current = tick(t, now);
  return current.phase === "preparation" ? { phase: "exchange", remainingMs: EXCHANGE_MS, since: now } : current;
}

/** The learner stops the run before the time is up. */
export const end = (): TimerState => done();

/** "2:00", "0:01": a started second counts until it's over. */
export function formatClock(ms: number): string {
  const seconds = Math.ceil(Math.max(0, ms) / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
