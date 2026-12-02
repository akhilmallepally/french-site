// The conjugation trainer's results on this device only (localStorage, wrapped in try/catch): the best
// score per verb and tense. Nothing is sent to the server, and nothing is synced to the account.
import { TENSES, type TenseId } from "./conjugation.ts";

export const CONJUGATION_KEY = "parlons-conjugation-v1";

export type BestScore = { score: number; total: number };
/** slug → tense → best score. */
export type ConjugationScores = Record<string, Partial<Record<TenseId, BestScore>>>;

const TENSE_IDS = new Set<string>(TENSES.map((t) => t.id));
const SLUG = /^[a-z][a-z-]{0,40}$/;

/** Reads a stored value, keeping only well-formed entries (anything else is dropped, never thrown). */
export function parseScores(raw: string | null): ConjugationScores {
  let data: unknown;
  try {
    data = JSON.parse(raw ?? "null");
  } catch {
    return {};
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) return {};
  const out: ConjugationScores = {};
  for (const [slug, tenses] of Object.entries(data as Record<string, unknown>)) {
    if (!SLUG.test(slug) || !tenses || typeof tenses !== "object" || Array.isArray(tenses)) continue;
    for (const [tense, best] of Object.entries(tenses as Record<string, unknown>)) {
      if (!TENSE_IDS.has(tense) || !best || typeof best !== "object") continue;
      const { score, total } = best as Record<string, unknown>;
      if (!Number.isInteger(score) || !Number.isInteger(total) || (total as number) < 1 || (total as number) > 6 || (score as number) < 0 || (score as number) > (total as number)) continue;
      (out[slug] ??= {})[tense as TenseId] = { score: score as number, total: total as number };
    }
  }
  return out;
}

/** The scores with this run added: kept only when it's better than the stored best (by ratio). */
export function withScore(scores: ConjugationScores, slug: string, tense: TenseId, score: number, total: number): ConjugationScores {
  const old = scores[slug]?.[tense];
  if (old && old.score / old.total >= score / total) return scores;
  return { ...scores, [slug]: { ...scores[slug], [tense]: { score, total } } };
}

export function loadScores(): ConjugationScores {
  try {
    return parseScores(window.localStorage.getItem(CONJUGATION_KEY));
  } catch {
    return {};
  }
}

/** Saves a run and returns the scores now stored (or kept in memory when storage is blocked). */
export function saveScore(slug: string, tense: TenseId, score: number, total: number): ConjugationScores {
  const next = withScore(loadScores(), slug, tense, score, total);
  try {
    window.localStorage.setItem(CONJUGATION_KEY, JSON.stringify(next));
  } catch {
    // Storage blocked: the score shows on this page only.
  }
  return next;
}
