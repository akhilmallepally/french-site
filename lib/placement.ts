// The placement test's rules (/placement, Prompt 97). Pure, so lib/placement.test.ts can test them,
// and the page runs them in the browser (nothing is sent anywhere while the test is taken).
//
// - Questions come in order, four per level from A1 to C1.
// - A level is passed with at least 3 of its 4 questions right.
// - The test stops early at the learner's ceiling: once 3 answers at one level are wrong, no higher
//   level can count (see below), so nothing after it could change the result.
// - The suggested start is the level after the highest level passed, provided every level below
//   that one had at least 2 of 4 right (so one slip on an easy level doesn't hold a strong learner
//   back, and lucky guesses above a failed level don't push a beginner up).
// - Results: A1, A2, B1, B2, or "C1 or above" (B2 passed; the test has no C2 questions).
import { PLACEMENT_LEVELS, PLACEMENT_QUESTIONS, type PlacementLevel, type PlacementQuestion } from "./placement-questions.ts";
import { PLACEMENT_RESULTS, type PlacementResult } from "./placement-store.ts";

export { PLACEMENT_RESULTS, isPlacementResult, type PlacementResult } from "./placement-store.ts";

export const PASS_MARK = 3;
export const FLOOR_MARK = 2;
export const STOP_WRONG = 3;

/** "C1 or above" for C1+, else the level itself. */
export function resultLabel(r: PlacementResult): string {
  return r === "C1+" ? "C1 or above" : r;
}

/** The lessons page for the result (C1+ goes to C1). Paid levels show their usual page. */
export function resultHref(r: PlacementResult): string {
  return `/lessons/${r === "C1+" ? "c1" : r.toLowerCase()}`;
}

/** One answer per question asked, in order: true when right. */
export type Answers = readonly boolean[];

type LevelScore = { asked: number; right: number };

function levelScores(answers: Answers, questions: readonly PlacementQuestion[]): Map<PlacementLevel, LevelScore> {
  const scores = new Map<PlacementLevel, LevelScore>(PLACEMENT_LEVELS.map((l) => [l, { asked: 0, right: 0 }]));
  answers.forEach((ok, i) => {
    const s = scores.get(questions[i].level)!;
    s.asked += 1;
    if (ok) s.right += 1;
  });
  return scores;
}

/** True when the test is over: every question answered, or 3 wrong at one level. */
export function isFinished(answers: Answers, questions: readonly PlacementQuestion[] = PLACEMENT_QUESTIONS): boolean {
  if (answers.length >= questions.length) return true;
  for (const s of levelScores(answers, questions).values()) if (s.asked - s.right >= STOP_WRONG) return true;
  return false;
}

export type Outcome = {
  result: PlacementResult;
  /** The highest level passed, or null. */
  passed: PlacementLevel | null;
  right: number;
  asked: number;
};

export function scorePlacement(answers: Answers, questions: readonly PlacementQuestion[] = PLACEMENT_QUESTIONS): Outcome {
  const scores = levelScores(answers, questions);
  let highest = -1;
  for (const [i, level] of PLACEMENT_LEVELS.entries()) {
    const s = scores.get(level)!;
    if (s.right >= PASS_MARK) highest = i;
    if (s.right < FLOOR_MARK) break; // nothing above a level with fewer than 2 right counts
  }
  const start = Math.min(highest + 1, PLACEMENT_RESULTS.length - 1);
  return {
    result: PLACEMENT_RESULTS[start],
    passed: highest >= 0 ? PLACEMENT_LEVELS[highest] : null,
    right: answers.filter(Boolean).length,
    asked: answers.length,
  };
}

/** The one-sentence explanation under the result. */
export function explainOutcome(o: Outcome): string {
  const score = `You got ${o.right} of ${o.asked} questions right`;
  if (!o.passed) return `${score}, so A1 is the place to start: it begins with the basics, from greetings to the present tense.`;
  if (o.passed === "C1") return `${score} and passed every level up to C1, so start with the C1 lessons, or go on to C2 if they feel easy.`;
  return `${score} and passed every level up to ${o.passed}, so ${resultLabel(o.result)} is the place to start.`;
}
