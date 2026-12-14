// The bullets on the pricing cards (Prompt 95), in one place so the pricing page shows them and
// validate:content checks their numbers against the real content: "220+" must be at or below the
// B1–C2 lesson count, and "110" must equal the number of reading texts (checkPlanClaims below).
// Pure: no I/O, so pages and scripts can import it.

// The two dialogue bullets show only once a dialogue exists (introductoryFeatures, paidFeatures).
const FREE_DIALOGUES_FEATURE = "Free dialogues at every level";
const PAID_DIALOGUES_FEATURE = "Listening dialogues at every level, A1 to C2";

export const INTRODUCTORY_FEATURES = [
  "Beginner lessons (A1 & A2)",
  "Plus one free sample lesson at B1, B2, C1 and C2",
  "Free reading texts from A1 to B2",
  FREE_DIALOGUES_FEATURE,
  "Exercises with instant feedback",
] as const;

/** The paid card's lead-in, shown in bold above its bullets. */
export const PAID_LEAD_IN = "Everything in Introductory, plus:";

/** The paid card's bullets, in order; the last one follows the offer (PAID_LAST_FEATURE). */
export const PAID_FEATURES = [
  "220+ lessons from B1 to C2, from everyday conversation to literary mastery",
  "All 110 reading texts with comprehension questions, A1 to C2",
  PAID_DIALOGUES_FEATURE,
  "Listen to the vocabulary, example sentences and every reading text",
  "Daily review to lock in the words you've learned",
] as const;

/** The free card's bullets as shown. */
export const introductoryFeatures = (dialogues: boolean): string[] => INTRODUCTORY_FEATURES.filter((f) => dialogues || f !== FREE_DIALOGUES_FEATURE);
/** The paid card's bullets as shown. */
export const paidFeatures = (dialogues: boolean): string[] => PAID_FEATURES.filter((f) => dialogues || f !== PAID_DIALOGUES_FEATURE);

/** The paid card's last bullet: the founding offer, the yearly plan after the switch, or "coming soon". */
export const PAID_LAST_FEATURE = {
  founder: "Pay once, keep it forever (founding offer)",
  yearly: "Renews yearly; cancel any time",
  soon: "A new yearly plan is coming soon",
} as const;

/**
 * The numbers the bullets claim, read from the wording itself, against the real counts. Returns the
 * problems found (empty when the claims hold).
 */
export function checkPlanClaims(counts: { paidLessons: number; readingTexts: number }): string[] {
  const errors: string[] = [];
  const all = [...INTRODUCTORY_FEATURES, PAID_LEAD_IN, ...PAID_FEATURES, ...Object.values(PAID_LAST_FEATURE)];
  const lessons = all.map((f) => /^(\d+)\+ lessons from B1 to C2\b/.exec(f)).filter((m) => m !== null);
  const texts = all.map((f) => /\bAll (\d+) reading texts\b/.exec(f)).filter((m) => m !== null);
  if (lessons.length !== 1) errors.push(`pricing card: expected one "N+ lessons from B1 to C2" bullet, found ${lessons.length}`);
  else if (Number(lessons[0][1]) > counts.paidLessons) {
    errors.push(`pricing card says "${lessons[0][1]}+ lessons from B1 to C2", but B1 to C2 has ${counts.paidLessons} lessons (lib/plan-features.ts)`);
  }
  if (texts.length !== 1) errors.push(`pricing card: expected one "All N reading texts" bullet, found ${texts.length}`);
  else if (Number(texts[0][1]) !== counts.readingTexts) {
    errors.push(`pricing card says "All ${texts[0][1]} reading texts", but the site has ${counts.readingTexts} (lib/plan-features.ts)`);
  }
  return errors;
}
