// Checks one typed conjugation form against lib/conjugation.ts's answerKey (agreement, elision and
// reflexive pronouns are part of every stored form). Pure: no React, no storage. Imported by the
// trainer (components/conjugation-trainer.tsx) and by lib/conjugation-check.test.ts under plain Node.
//
// Rules:
// - The learner may type the whole form ("j'ai", "que je sois", "je me lève") or leave out the
//   subject pronoun and que ("ai", "sois", "me lève"). The reflexive pronoun is never optional.
// - Capitals, extra spaces, final punctuation, apostrophe style and hyphens (lève toi) don't matter,
//   as in the lesson checker (lib/check-answer.ts normalizeAnswer).
// - Accents do: an answer that's right except for its accents is wrong, with a note.
// - je ai (no elision) is wrong, with a note.
// - il/elle/on share a row: the subject typed decides which agreement is expected (elle est allée);
//   with no subject typed, any of the three is accepted. The same for ils/elles.
import { normalizeAnswer, stripAccents } from "./check-answer.ts";
import { answerKey, TENSES, type Subject, type TenseId, type VerbFile } from "./conjugation.ts";

export type ConjResult = "right" | "hint" | "wrong";
/** `correct`: the form to show (the one matched, or the usual one); `note`: a short English hint. */
export type ConjCheck = { result: ConjResult; correct: string; note: string | null };

/** The fixed subject of each row; rows 2 and 5 are il/elle/on and ils/elles. */
const ROW_SUBJECTS: Subject[][] = [["je"], ["tu"], ["il", "elle", "on"], ["nous"], ["vous"], ["ils", "elles"]];

const norm = (s: string) => normalizeAnswer(s).replace(/' +/g, "'");

const SUBJECT_PREFIX = /^(?:je |j'|tu |il |elle |on |nous |vous |ils |elles )/;

/** The ways a stored form may be typed: whole, without que, and without the subject (and que). */
function typings(form: string): string[] {
  const whole = norm(form);
  const noQue = whole.replace(/^(?:que |qu')/, "");
  const bare = noQue.replace(SUBJECT_PREFIX, "");
  return [...new Set([whole, noQue, bare].filter(Boolean))];
}

/** The form without its subject (and que): where a reflexive pronoun may come first. */
const bareOf = (form: string) => norm(form).replace(/^(?:que |qu')/, "").replace(SUBJECT_PREFIX, "");

/** The subject the learner typed first (after que), if it's one of `allowed`. */
function typedSubject(typed: string, allowed: Subject[]): Subject | null {
  const first = norm(typed).replace(/^(?:que |qu')/, "").split(/[ ']/)[0];
  const s = (first === "j" ? "je" : first) as Subject;
  return allowed.includes(s) ? s : null;
}

const ELIDABLE: Record<string, string> = { je: "j'", me: "m'", te: "t'", se: "s'", que: "qu'", de: "d'" };

/** "je ai" → "j'ai", "il se est" → "il s'est": what the typed answer would be with elision. */
function elide(s: string): string {
  return s.replace(/(^| )(je|me|te|se|que|de) (?=[aeiouyhâàéèêëîïôûùœ])/g, (_m, start: string, w: string) => start + ELIDABLE[w]);
}

const REFLEXIVE = new Set(["me", "m'", "te", "t'", "se", "s'", "nous", "vous", "toi"]);

/** A form with one reflexive pronoun left out: what a learner who forgot it would type. */
function withoutReflexive(form: string): string[] {
  const out: string[] = [];
  // In the whole form the first word is the subject; in the bare form it may be the reflexive pronoun.
  for (const [text, from] of [[norm(form), 1], [bareOf(form), 0]] as const) {
    const tokens = text.replace(/'/g, "' ").split(" ");
    tokens.forEach((t, i) => {
      if (i >= from && REFLEXIVE.has(t)) out.push(tokens.filter((_, j) => j !== i).join(" ").replace(/' /g, "'"));
    });
  }
  return out;
}

type Candidate = { subject: Subject | null; expected: string[]; withHint: string[] };

function judge(verb: VerbFile, candidates: Candidate[], typed: string, fallback: string): ConjCheck {
  const given = norm(typed);
  if (!given) return { result: "wrong", correct: fallback, note: null };
  for (const c of candidates) {
    const right = c.expected.find((f) => typings(f).includes(given));
    if (right) return { result: "right", correct: right, note: null };
  }
  for (const c of candidates) {
    const hinted = c.withHint.find((f) => typings(f).includes(given));
    if (hinted) {
      const better = c.expected[0] ?? hinted;
      return { result: "hint", correct: better, note: `Accepted. With ${c.subject}, the past participle agrees with the subject: ${better}.` };
    }
  }
  const all = candidates.flatMap((c) => c.expected);
  const bare = stripAccents(given);
  const accents = [...all, ...candidates.flatMap((c) => c.withHint)].find((f) => typings(f).some((t) => stripAccents(t) === bare));
  if (accents) {
    const shown = all.includes(accents) ? accents : (candidates.find((c) => c.withHint.includes(accents))?.expected[0] ?? accents);
    return { result: "wrong", correct: shown, note: "Check the accents." };
  }
  const elided = all.find((f) => given !== elide(given) && typings(f).includes(elide(given)));
  if (elided) return { result: "wrong", correct: elided, note: "Elision: je, me, te, se and que drop their vowel before a vowel or a silent h (j'ai, je m'appelle)." };
  if (verb.pronominal) {
    const missing = all.find((f) => withoutReflexive(f).includes(given));
    if (missing) return { result: "wrong", correct: missing, note: "Don't forget the reflexive pronoun." };
  }
  return { result: "wrong", correct: fallback, note: null };
}

function candidate(verb: VerbFile, tense: TenseId, subject: Subject): Candidate {
  return { subject, ...answerKey(verb, tense, subject) };
}

/**
 * One row of the "one verb, one tense" table: row 0 to 5 (je … ils/elles), or 0 to 2 for the impératif
 * (tu, nous, vous).
 */
export function checkRow(verb: VerbFile, tense: TenseId, row: number, typed: string): ConjCheck {
  if (tense === "imperatif") {
    const key = answerKey(verb, tense, null, row);
    return judge(verb, [{ subject: null, ...key }], typed, key.expected[0] ?? "");
  }
  const allowed = ROW_SUBJECTS[row];
  const chosen = typedSubject(typed, allowed);
  const candidates = (chosen ? [chosen] : allowed).map((s) => candidate(verb, tense, s));
  const fallback = candidates[0].expected[0] ?? "";
  return judge(verb, candidates, typed, fallback);
}

/** One question of the Mixed drill: a given subject (or an impératif person, subject null). */
export function checkAsked(verb: VerbFile, tense: TenseId, ask: MixedAsk, typed: string): ConjCheck {
  if (ask.subject === null) return checkRow(verb, tense, ask.row, typed);
  const c = candidate(verb, tense, ask.subject);
  return judge(verb, [c], typed, c.expected[0] ?? "");
}

/** The forms to show for a row once checked: the usual form of the row's first subject. */
export function rowAnswer(verb: VerbFile, tense: TenseId, row: number): string {
  if (tense === "imperatif") return answerKey(verb, tense, null, row).expected[0] ?? "";
  return answerKey(verb, tense, ROW_SUBJECTS[row][0]).expected[0] ?? "";
}

export const rowCount = (tense: TenseId) => (tense === "imperatif" ? 3 : 6);
export const tenseInfo = (id: TenseId) => TENSES.find((t) => t.id === id)!;

// ---------- The Mixed drill ----------

/** subject null: an impératif person (row 0 to 2 = tu, nous, vous). */
export type MixedAsk = { subject: Subject | null; row: number };
export type MixedQuestion = { slug: string; tense: TenseId; ask: MixedAsk };

const ALL_SUBJECTS: Subject[] = ["je", "tu", "il", "elle", "on", "nous", "vous", "ils", "elles"];
const SUBJECT_ROW: Record<Subject, number> = { je: 0, tu: 1, il: 2, elle: 2, on: 2, nous: 3, vous: 4, ils: 5, elles: 5 };

/**
 * `count` questions, each a random verb from `slugs`, then a random tense from `tenses` that the verb
 * has, then a random subject. `load` gives the verb files (already fetched). `rand` returns [0, 1).
 */
export function mixedQuestions(slugs: string[], tenses: TenseId[], load: (slug: string) => VerbFile | undefined, count: number, rand: () => number): MixedQuestion[] {
  const pick = <T,>(list: readonly T[]) => list[Math.floor(rand() * list.length)];
  const out: MixedQuestion[] = [];
  for (let tries = 0; out.length < count && tries < count * 20; tries++) {
    const slug = pick(slugs);
    const verb = load(slug);
    if (!verb) continue;
    const usable = tenses.filter((t) => verb.tenses[t]);
    if (!usable.length) continue;
    const tense = pick(usable);
    // Avoid asking the same verb, tense and subject twice in a row.
    const ask: MixedAsk = tense === "imperatif" ? { subject: null, row: Math.floor(rand() * 3) } : (() => {
      const subject = pick(ALL_SUBJECTS);
      return { subject, row: SUBJECT_ROW[subject] };
    })();
    const prev = out[out.length - 1];
    if (prev && prev.slug === slug && prev.tense === tense && prev.ask.row === ask.row) continue;
    out.push({ slug, tense, ask });
  }
  return out;
}

/** How a Mixed question names its person: "elle", or "tu (impératif)". */
export function askLabel(ask: MixedAsk): string {
  if (ask.subject !== null) return ask.subject;
  return ["tu", "nous", "vous"][ask.row];
}
