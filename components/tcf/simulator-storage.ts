// The simulator's progress, in this browser only: one localStorage key, never sent anywhere
// (docs/plans/tcf.md, section 5). Storage can be blocked or full, so every read and write is wrapped.
const KEY = "fp-tcf-v1";
const KEEP = 50;

/** `scenario` is the scenario's or prompt's id. Runs saved without `task` are Tâche 2; only those count questions. */
export type TcfRun = { date: string; task?: 2 | 3; scenario: string; score: number; max: number; questions?: number; followUps?: number };
type Stored = { runs?: TcfRun[]; lastScenario?: string; planDays?: number[] };

const listeners = new Set<() => void>();

/** The raw stored text: a string, so useSyncExternalStore can compare snapshots. */
export function readRaw(): string {
  try {
    return window.localStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
}

export function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

function parse(raw: string): Stored {
  try {
    const value: unknown = JSON.parse(raw);
    return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Stored) : {};
  } catch {
    return {};
  }
}

const isRun = (r: unknown): r is TcfRun => {
  const x = r as TcfRun;
  return !!x && typeof x.date === "string" && typeof x.scenario === "string" && [x.score, x.max].every((n) => typeof n === "number") && [x.questions, x.followUps].every((n) => n === undefined || typeof n === "number");
};

/** The saved runs, oldest first. */
export function runsOf(raw: string): TcfRun[] {
  const { runs } = parse(raw);
  return Array.isArray(runs) ? runs.filter(isRun) : [];
}

/** False when the browser wouldn't store it. Keys this file doesn't know are kept. */
function write(change: (old: Stored) => Stored): boolean {
  try {
    const old = parse(readRaw());
    window.localStorage.setItem(KEY, JSON.stringify({ ...old, ...change(old) }));
    listeners.forEach((l) => l());
    return true;
  } catch {
    return false;
  }
}

export const saveLastScenario = (scenario: string) => write(() => ({ lastScenario: scenario }));

export const saveRun = (run: TcfRun) => write((old) => ({ runs: [...(Array.isArray(old.runs) ? old.runs : []), run].slice(-KEEP), lastScenario: run.scenario }));

/** The ticked days of the 20-day plan, in order. */
export function planDaysOf(raw: string): number[] {
  const { planDays } = parse(raw);
  const days = Array.isArray(planDays) ? planDays.filter((d): d is number => Number.isInteger(d) && d >= 1 && d <= 20) : [];
  return [...new Set(days)].sort((a, b) => a - b);
}

/** Ticks or unticks one day. False when the browser wouldn't store it. */
export const setPlanDay = (day: number, done: boolean) => write((old) => ({ planDays: [...new Set([...planDaysOf(JSON.stringify(old)).filter((d) => d !== day), ...(done ? [day] : [])])].sort((a, b) => a - b) }));

/** Removes every tick; runs and the rest are kept. */
export const clearPlanDays = () => write(() => ({ planDays: [] }));
