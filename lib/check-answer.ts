// Compares a learner's answer to the accepted answers. Pure functions, no React.
// Also imported by scripts under plain Node, so keep it free of path aliases.

import { UNGRADED_TYPES, type ExerciseType } from "./types.ts";

export type AnswerStatus = "correct" | "correct-accents" | "incorrect";

/** Writing tasks (C2) are never graded: callers skip them before checkAnswer, and they never count in a score. */
export function isGradedType(type: ExerciseType): boolean {
  return !UNGRADED_TYPES.includes(type);
}

export type AnswerResult = {
  status: AnswerStatus;
  /** The accepted answer that matched, properly accented. If nothing matched, the first accepted answer. */
  expected: string;
  /** Set when the answer only failed on its accents, in a strictAccents exercise. */
  accentMismatch?: boolean;
};

/**
 * Ignores capitals, spacing (including French spaces before ? and !), punctuation
 * and apostrophe style, and treats œ as oe and æ as ae. Accents are kept.
 * Hyphens and inner commas count as punctuation, because lessons don't list those variants.
 */
export function normalizeAnswer(text: string): string {
  return text
    .normalize("NFC")
    .toLowerCase()
    .replace(/[’‘ʼ]/g, "'")
    .replace(/œ/g, "oe")
    .replace(/æ/g, "ae")
    .replace(/[.,;:!?…«»"“”()\-–—]/g, " ")
    .replace(/\s+/g, " ") // \s also covers non-breaking spaces
    .trim()
    .replace(/^'+|'+$/g, ""); // so "j'" and "j" match in a gap like ___'habite
}

export function stripAccents(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").normalize("NFC");
}

/** The language of an exercise's accepted answers. Only "en" changes anything (contractions). */
export type AnswerLanguage = "fr" | "en";

// English contractions with one reading. Applied to normalized text (lowercase, straight apostrophes).
const FIXED_CONTRACTIONS: [RegExp, string][] = [
  [/\bwon't\b/g, "will not"],
  [/\bshan't\b/g, "shall not"],
  [/\bcan't\b/g, "cannot"],
  [/\bcan not\b/g, "cannot"],
  [/\blet's\b/g, "let us"],
  [/(\w)n't\b/g, "$1 not"],
  [/(\w)'m\b/g, "$1 am"],
  [/(\w)'re\b/g, "$1 are"],
  [/(\w)'ve\b/g, "$1 have"],
  [/(\w)'ll\b/g, "$1 will"],
];
// Contractions with more than one reading: every reading is tried ('s can also be a possessive).
const AMBIGUOUS_CONTRACTIONS: [RegExp, string[]][] = [
  [/(\w)'d\b/, ["$1 would", "$1 had"]],
  [/(\w)'s\b/, ["$1 is", "$1 has", "$1\u0000s"]], // \u0000 keeps the possessive from matching again
];
const MAX_READINGS = 64;

/** Every full-form reading of a normalized English answer: "she'd go" → "she would go", "she had go". */
export function englishReadings(normalized: string): string[] {
  let readings = [FIXED_CONTRACTIONS.reduce((t, [re, full]) => t.replace(re, full), normalized)];
  for (const [re, fulls] of AMBIGUOUS_CONTRACTIONS) {
    let changed = true;
    while (changed && readings.length <= MAX_READINGS) {
      changed = false;
      readings = readings.flatMap((r) => {
        if (!re.test(r)) return [r];
        changed = true;
        return fulls.map((full) => r.replace(re, full));
      });
    }
  }
  return readings.map((r) => r.replace(/\u0000/g, "'"));
}

/**
 * Checks typed or built answers. Accent-less input is never reported as an exact match.
 * With strictAccents, an answer that only matches without its accents is incorrect.
 * With language "en", common English contractions count as their full forms (I'm = I am,
 * couldn't = could not, she'd = she would or she had). French answers ("fr") are compared as before.
 */
export function checkAnswer(input: string, answers: string[], strictAccents = false, language: AnswerLanguage = "fr"): AnswerResult {
  const given = normalizeAnswer(input);
  if (given) {
    const forms = (text: string): string[] => (language === "en" ? englishReadings(text) : [text]);
    const givenForms = forms(given);
    const matches = (answer: string, prep: (t: string) => string) => {
      const answerForms = new Set(forms(normalizeAnswer(answer)).map(prep));
      return givenForms.some((g) => answerForms.has(prep(g)));
    };

    const exact = answers.find((a) => matches(a, (t) => t));
    if (exact !== undefined) return { status: "correct", expected: exact };

    const nearly = answers.find((a) => matches(a, stripAccents));
    if (nearly !== undefined) {
      return strictAccents
        ? { status: "incorrect", expected: nearly, accentMismatch: true }
        : { status: "correct-accents", expected: nearly };
    }
  }
  return { status: "incorrect", expected: answers[0] };
}

/** Multiple choice: the chosen option must exactly equal an accepted answer. */
export function checkChoice(chosen: string, answers: string[]): AnswerResult {
  return answers.includes(chosen)
    ? { status: "correct", expected: chosen }
    : { status: "incorrect", expected: answers[0] };
}

function wordList(text: string): string[] {
  return text
    .normalize("NFC")
    .toLowerCase()
    .replace(/[’‘ʼ]/g, "'")
    .replace(/[.,;:!?…«»"“”()]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

/** True if `sentence` uses exactly `words` (same multiset), ignoring capitals and punctuation. */
export function sameWords(words: string[], sentence: string): boolean {
  const a = words.flatMap(wordList).sort();
  const b = wordList(sentence).sort();
  return a.length === b.length && a.every((word, i) => word === b[i]);
}
