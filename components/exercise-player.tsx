"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type MouseEvent } from "react";
import { watchHashTarget } from "@/lib/hash-target";
import { paragraphAnchor } from "@/lib/reading-labels";
import { exerciseRecorder } from "@/lib/exercise-recorder";
import { checkAnswer, checkChoice, type AnswerResult, type AnswerStatus } from "@/lib/check-answer";
import { isCompleted, progressStore, type LessonProgress } from "@/lib/progress";
import { isGraded, TYPED_TYPES, type Exercise, type GradedExercise, type WritingTaskExercise } from "@/lib/types";
import { WritingTask } from "./writing-task";

const FRENCH_CHARACTERS = ["é", "è", "ê", "ë", "à", "â", "ç", "î", "ï", "ô", "œ", "ù", "û", "ü"];

/**
 * The player's words. Lessons use English; reading pages use simple French (docs/plans/reading.md,
 * owner's answer 1: buttons, instructions and feedback in French).
 */
const STRINGS = {
  en: {
    heading: "Practice",
    completed: "✓ Completed · ",
    best: (score: number, total: number) => `Best score ${score} / ${total}`,
    loading: "Loading practice…",
    question: (n: number, total: number) => `Question ${n} of ${total}`,
    progressLabel: "Practice progress",
    answerLabel: "Your answer",
    insertGroup: "Insert a French character",
    insert: (c: string) => `Insert ${c}`,
    sentence: "Your sentence",
    tapWords: "Tap the words below to build the sentence.",
    remove: (w: string) => `Remove ${w}`,
    add: (w: string) => `Add ${w}`,
    check: "Check",
    next: "Next",
    results: "See results",
    reset: "Reset",
    correct: "Correct!",
    accents: "Almost: watch the accents. Write: ",
    accentMatters: "Not quite. The accent matters here. Write: ",
    notQuite: "Not quite. Accepted answer: ",
    finished: "Practice finished",
    retryFinished: "Retry finished",
    missed: "Questions you missed",
    accepted: "Accepted answer: ",
    allRight: "You got every question right.",
    retryMissed: "Retry missed questions",
    again: "Practice again",
  },
  fr: {
    heading: "Questions",
    completed: "✓ Terminé · ",
    best: (score: number, total: number) => `Meilleur score ${score} / ${total}`,
    loading: "Chargement des questions…",
    question: (n: number, total: number) => `Question ${n} sur ${total}`,
    progressLabel: "Progression",
    answerLabel: "Votre réponse",
    insertGroup: "Insérer une lettre accentuée",
    insert: (c: string) => `Insérer ${c}`,
    sentence: "Votre phrase",
    tapWords: "Touchez les mots ci-dessous pour faire la phrase.",
    remove: (w: string) => `Enlever ${w}`,
    add: (w: string) => `Ajouter ${w}`,
    check: "Vérifier",
    next: "Question suivante",
    results: "Voir le résultat",
    reset: "Effacer",
    correct: "Bonne réponse !",
    accents: "Presque : attention aux accents. Écrivez : ",
    accentMatters: "Pas tout à fait. Ici, l'accent compte. Écrivez : ",
    notQuite: "Pas tout à fait. Réponse acceptée : ",
    finished: "Questions terminées",
    retryFinished: "Reprise terminée",
    missed: "Questions manquées",
    accepted: "Réponse acceptée : ",
    allRight: "Toutes vos réponses sont justes.",
    retryMissed: "Refaire les questions manquées",
    again: "Recommencer",
  },
} as const;
type Strings = (typeof STRINGS)[keyof typeof STRINGS];


const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const primaryButton = `min-h-11 rounded-full bg-accent px-6 py-2.5 font-medium text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40 ${focusRing}`;
const secondaryButton = `min-h-11 rounded-full border border-border bg-card px-5 py-2.5 font-medium transition hover:border-accent/40 disabled:cursor-not-allowed disabled:opacity-40 ${focusRing}`;

type Chip = { key: number; word: string };
/** One exercise with its display order fixed for this run. */
type Item = { exercise: GradedExercise; options: string[]; chips: Chip[] };
type Run = {
  id: number; // changes on every new run, to reset the question state
  mode: "full" | "retry";
  items: Item[];
  index: number;
  results: Record<string, AnswerStatus>;
  finished: boolean;
};

function shuffle<T>(values: T[]): T[] {
  const result = [...values];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function shuffledChips(words: string[]): Chip[] {
  const chips = words.map((word, key) => ({ key, word }));
  // Avoid handing the learner the solved sentence.
  for (let tries = 0; tries < 5; tries++) {
    const candidate = shuffle(chips);
    if (candidate.map((c) => c.word).join(" ") !== words.join(" ")) return candidate;
  }
  return shuffle(chips);
}

// Shuffles use Math.random, so runs are only ever created after mount, never during render.
function createRun(exercises: GradedExercise[], id: number, mode: Run["mode"]): Run {
  return {
    id,
    mode,
    index: 0,
    results: {},
    finished: false,
    items: exercises.map((exercise) => ({
      exercise,
      options: exercise.type === "multiple-choice" || exercise.type === "connector-choice" ? shuffle(exercise.options) : [],
      chips: exercise.type === "reorder" ? shuffledChips(exercise.words) : [],
    })),
  };
}

const scoreOf = (run: Run) => run.items.filter((i) => run.results[i.exercise.id] !== "incorrect").length;

/** `record` false: scores are kept on screen only, never saved or synced (common mistakes, dialogues). */
export function ExercisePlayer({ lessonId, exercises: allExercises, lang = "en", record = true, heading }: { lessonId: string; exercises: Exercise[]; lang?: "en" | "fr"; record?: boolean; heading?: string }) {
  const t = STRINGS[lang];
  const recorder = useMemo(() => exerciseRecorder(record, progressStore, lessonId), [record, lessonId]);
  // Writing tasks (C2) are never graded: they stay out of the run and the score, and render on their own.
  const exercises = useMemo(() => allExercises.filter(isGraded), [allExercises]);
  const writingTasks = useMemo(() => allExercises.filter((e): e is WritingTaskExercise => !isGraded(e)), [allExercises]);
  const [run, setRun] = useState<Run | null>(null);
  const [best, setBest] = useState<LessonProgress | null>(null);

  // The exercises never wait for progress: the run starts at once (after mount, because shuffling
  // uses Math.random). Keep a run in progress when a preserved route becomes visible again.
  useEffect(() => {
    setRun((current) => current ?? createRun(exercises, 1, "full"));
  }, [exercises]);

  // A link to #practice (or #writing-task) lands here: on a full load, after a client-side
  // navigation and on a same-page hash change. Focus goes to the "Practice" heading.
  useEffect(() => watchHashTarget(["practice", "writing-task"], (id) => (id === "practice" ? "practice-heading" : undefined)), []);

  // The best score fills in when it's read, and again whenever the stored copy changes (the
  // server's copy arriving, an import, another account signing in).
  useEffect(() => recorder.watch(setBest), [recorder]);

  if (exercises.length === 0 && writingTasks.length === 0) return null;

  function handleAnswered(exerciseId: string, status: AnswerStatus) {
    recorder.attempt(exerciseId, status);
    setRun((r) => r && { ...r, results: { ...r.results, [exerciseId]: status } });
  }

  function handleNext() {
    if (!run) return;
    if (run.index < run.items.length - 1) {
      setRun({ ...run, index: run.index + 1 });
      return;
    }
    setRun({ ...run, finished: true });
    // Only a full run counts towards the best score.
    if (run.mode === "full") recorder.run(scoreOf(run), run.items.length).then(setBest);
  }

  return (
    <section id="practice" lang={lang === "fr" ? "fr" : undefined} aria-labelledby="practice-heading" className="mt-16 scroll-mt-6 border-t border-border pt-10">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="practice-heading" className="font-serif text-3xl font-semibold tracking-tight">
          {heading ?? t.heading}
        </h2>
        {/* Always rendered with its height reserved, so a best score arriving later shifts nothing. */}
        <p className={`min-h-5 basis-full text-sm font-medium text-muted sm:basis-auto ${record ? "" : "hidden"}`}>
          {best && (
            <>
              {isCompleted(best) && <span className="text-emerald-800">{t.completed}</span>}
              {t.best(best.bestScore, best.bestTotal)}
            </>
          )}
        </p>
      </div>

      {exercises.length > 0 && (
      <div className="mt-5 rounded-2xl border border-border bg-card p-5 sm:p-7">
        {!run ? (
          <p className="py-10 text-center text-muted">{t.loading}</p>
        ) : run.finished ? (
          <EndScreen
            t={t}
            run={run}
            onRetry={() => {
              const missed = run.items.filter((i) => run.results[i.exercise.id] === "incorrect").map((i) => i.exercise);
              setRun(createRun(missed, run.id + 1, "retry"));
            }}
            onRestart={() => setRun(createRun(exercises, run.id + 1, "full"))}
          />
        ) : (
          <Question
            t={t}
            key={`${run.id}-${run.index}`}
            item={run.items[run.index]}
            number={run.index + 1}
            total={run.items.length}
            takeFocus={run.index > 0 || run.id > 1}
            onAnswered={handleAnswered}
            onNext={handleNext}
          />
        )}
      </div>
      )}
      {writingTasks.map((task) => (
        <WritingTask key={task.id} exercise={task} />
      ))}
    </section>
  );
}

function Question({
  t,
  item,
  number,
  total,
  takeFocus,
  onAnswered,
  onNext,
}: {
  t: Strings;
  item: Item;
  number: number;
  total: number;
  takeFocus: boolean; // false on page load, so the page doesn't jump down to the exercise
  onAnswered: (exerciseId: string, status: AnswerStatus) => void;
  onNext: () => void;
}) {
  const { exercise } = item;
  const [text, setText] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const [placed, setPlaced] = useState<Chip[]>([]);
  const [result, setResult] = useState<AnswerResult | null>(null);

  const rootRef = useRef<HTMLFormElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const caret = useRef<{ position: number; refocus: boolean } | null>(null);

  // B2 types: reformulation, register-shift and error-correction are typed like translate;
  // connector-choice picks from options like multiple-choice.
  const hasOptions = exercise.type === "multiple-choice" || exercise.type === "connector-choice";
  const textBox = TYPED_TYPES.includes(exercise.type);
  const typed = exercise.type === "fill-in" || textBox;
  const checked = result !== null;
  const canCheck = hasOptions ? picked !== null : exercise.type === "reorder" ? placed.length > 0 : text.trim() !== "";

  useEffect(() => {
    if (takeFocus) rootRef.current?.querySelector<HTMLElement>("input, button:not([disabled])")?.focus();
    // Only when this question first appears.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Move to Next once checked: the input is disabled now, and Enter must still advance.
  useEffect(() => {
    if (result) nextRef.current?.focus();
  }, [result]);

  // Restore the caret after an accent button changes the text.
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el || !caret.current) return;
    if (caret.current.refocus) el.focus();
    el.setSelectionRange(caret.current.position, caret.current.position);
    caret.current = null;
  }, [text]);

  function check(choice: string | null = picked) {
    if (checked) return;
    let outcome: AnswerResult;
    if (hasOptions) {
      if (choice === null) return;
      outcome = checkChoice(choice, exercise.answers);
    } else if (exercise.type === "reorder") {
      outcome = checkAnswer(placed.map((c) => c.word).join(" "), exercise.answers, exercise.strictAccents);
    } else {
      outcome = checkAnswer(text, exercise.answers, exercise.strictAccents, exercise.answerLanguage);
    }
    setResult(outcome);
    onAnswered(exercise.id, outcome.status);
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (checked) onNext();
    else if (canCheck) check();
  }

  function insertCharacter(character: string, event: MouseEvent) {
    const el = inputRef.current;
    const start = el?.selectionStart ?? text.length;
    const end = el?.selectionEnd ?? text.length;
    // event.detail is 0 for keyboard clicks: leave focus on the button so people can type several.
    caret.current = { position: start + character.length, refocus: event.detail !== 0 };
    setText(text.slice(0, start) + character + text.slice(end));
  }

  /** After a chip moves, its button is gone: keep keyboard users in the word bank. */
  function refocusAfterChip() {
    requestAnimationFrame(() => {
      const root = rootRef.current;
      root?.querySelector<HTMLElement>("[data-word-bank] button, button[type=submit]")?.focus();
    });
  }

  const inputProps = {
    ref: inputRef,
    value: text,
    onChange: (e: { target: { value: string } }) => setText(e.target.value),
    disabled: checked,
    lang: "fr",
    autoCapitalize: "off",
    autoCorrect: "off",
    autoComplete: "off",
    spellCheck: false,
  } as const;
  const inputClass = `rounded-xl border border-border bg-background px-3 py-2 font-serif text-lg disabled:opacity-70 ${focusRing}`;

  const available = item.chips.filter((chip) => !placed.some((p) => p.key === chip.key));

  return (
    <form ref={rootRef} onSubmit={handleSubmit}>
      <div className="flex items-center justify-between gap-3 text-sm text-muted">
        <span>{t.question(number, total)}</span>
      </div>
      <div
        role="progressbar"
        aria-label={t.progressLabel}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={number}
        className="mt-2 h-1.5 overflow-hidden rounded-full bg-background"
      >
        <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${(number / total) * 100}%` }} />
      </div>

      {exercise.type === "fill-in" ? (
        <FillInPrompt prompt={exercise.prompt} input={<input {...inputProps} aria-label={t.answerLabel} className={`${inputClass} w-36 max-w-full`} />} />
      ) : (
        <p className="mt-6 font-serif text-xl leading-snug font-semibold sm:text-2xl">{exercise.prompt}</p>
      )}

      {textBox && (
        <input {...inputProps} aria-label={t.answerLabel} className={`${inputClass} mt-4 w-full`} />
      )}

      {typed && (
        <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label={t.insertGroup}>
          {FRENCH_CHARACTERS.map((character) => (
            <button
              key={character}
              type="button"
              disabled={checked}
              aria-label={t.insert(character)}
              // Keeps the input focused, so the caret position survives a mouse or touch press.
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => insertCharacter(character, e)}
              className={`h-11 w-11 rounded-lg border border-border bg-background font-serif text-lg transition hover:border-accent/40 disabled:opacity-40 ${focusRing}`}
            >
              {character}
            </button>
          ))}
        </div>
      )}

      {hasOptions && (
        <div className="mt-4 grid gap-2">
          {item.options.map((option) => {
            const isPicked = picked === option;
            const isRight = checked && exercise.answers.includes(option);
            const isWrong = checked && isPicked && !isRight;
            return (
              <button
                key={option}
                type="button"
                disabled={checked}
                aria-pressed={isPicked}
                // Selecting an already selected option checks it, so Enter, Enter works from the keyboard.
                onClick={() => (isPicked ? check(option) : setPicked(option))}
                className={`min-h-12 rounded-xl border px-4 py-2.5 text-left transition ${focusRing} ${
                  isRight
                    ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                    : isWrong
                      ? "border-rose-300 bg-rose-50 text-rose-900"
                      : isPicked
                        ? "border-accent bg-accent/5"
                        : "border-border bg-background hover:border-accent/40"
                }`}
              >
                {option}
              </button>
            );
          })}
        </div>
      )}

      {exercise.type === "reorder" && (
        <div className="mt-4">
          <p className="sr-only">{t.sentence}</p>
          <div className="flex min-h-16 flex-wrap items-center gap-2 rounded-xl border border-dashed border-border bg-background p-3">
            {placed.length === 0 && <span className="text-sm text-muted">{t.tapWords}</span>}
            {placed.map((chip) => (
              <button
                key={chip.key}
                type="button"
                lang="fr"
                disabled={checked}
                aria-label={t.remove(chip.word)}
                onClick={() => {
                  setPlaced(placed.filter((p) => p.key !== chip.key));
                  refocusAfterChip();
                }}
                className={`min-h-11 rounded-lg border border-accent/40 bg-card px-3 py-1.5 font-serif text-lg disabled:opacity-70 ${focusRing}`}
              >
                {chip.word}
              </button>
            ))}
          </div>
          <div data-word-bank className="mt-3 flex min-h-11 flex-wrap gap-2">
            {available.map((chip) => (
              <button
                key={chip.key}
                type="button"
                lang="fr"
                disabled={checked}
                aria-label={t.add(chip.word)}
                onClick={() => {
                  setPlaced([...placed, chip]);
                  refocusAfterChip();
                }}
                className={`min-h-11 rounded-lg border border-border bg-background px-3 py-1.5 font-serif text-lg transition hover:border-accent/40 disabled:opacity-70 ${focusRing}`}
              >
                {chip.word}
              </button>
            ))}
          </div>
        </div>
      )}

      <div aria-live="polite">
        {result && <Feedback t={t} result={result} explanation={exercise.explanation} paragraph={(exercise as { paragraph?: number }).paragraph} />}
      </div>

      <div className="mt-5 flex flex-wrap gap-3">
        {checked ? (
          <button ref={nextRef} type="submit" className={primaryButton}>
            {number === total ? t.results : t.next}
          </button>
        ) : (
          <button type="submit" disabled={!canCheck} className={primaryButton}>
            {t.check}
          </button>
        )}
        {exercise.type === "reorder" && !checked && (
          <button type="button" disabled={placed.length === 0} onClick={() => setPlaced([])} className={secondaryButton}>
            {t.reset}
          </button>
        )}
      </div>
    </form>
  );
}

function FillInPrompt({ prompt, input }: { prompt: string; input: React.ReactNode }) {
  const [before, ...rest] = prompt.split("___");
  return (
    <p className="mt-6 font-serif text-xl leading-loose font-semibold sm:text-2xl">
      {before}
      {input}
      {rest.join("___")}
    </p>
  );
}

function Feedback({ t, result, explanation, paragraph }: { t: Strings; result: AnswerResult; explanation: string; paragraph?: number }) {
  const wrong = result.status === "incorrect";
  return (
    <div
      className={`mt-5 rounded-xl border px-4 py-3 ${
        wrong ? "border-rose-200 bg-rose-50 text-rose-950" : "border-emerald-200 bg-emerald-50 text-emerald-950"
      }`}
    >
      <p className="font-semibold">
        {result.status === "correct" && t.correct}
        {result.status === "correct-accents" && (
          <>
            {t.accents}
            <span lang="fr">{result.expected}</span>
          </>
        )}
        {wrong && (
          <>
            {result.accentMismatch ? t.accentMatters : t.notQuite}
            <span lang="fr">{result.expected}</span>
          </>
        )}
      </p>
      <p className="mt-1 text-[0.95rem] leading-relaxed">{explanation}</p>
      {paragraph !== undefined && <ParagraphLink n={paragraph} />}
    </div>
  );
}

/** "Voir le §N" (reading pages): scrolls to the paragraph and moves focus there, so keyboard and screen-reader users land on it. */
function ParagraphLink({ n }: { n: number }) {
  const id = paragraphAnchor(n);
  return (
    <a
      href={`#${id}`}
      lang="fr"
      onClick={(e) => {
        const target = document.getElementById(id);
        if (!target) return;
        e.preventDefault();
        history.replaceState(null, "", `#${id}`);
        target.scrollIntoView({ block: "center" });
        target.focus({ preventScroll: true });
      }}
      className={`mt-2 inline-block text-sm font-medium underline underline-offset-2 hover:opacity-80 ${focusRing}`}
    >
      Voir le §{n}
    </a>
  );
}

function EndScreen({ t, run, onRetry, onRestart }: { t: Strings; run: Run; onRetry: () => void; onRestart: () => void }) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const missed = run.items.filter((i) => run.results[i.exercise.id] === "incorrect");

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  return (
    <div>
      <h3 ref={headingRef} tabIndex={-1} className="font-serif text-2xl font-semibold outline-none">
        {run.mode === "retry" ? t.retryFinished : t.finished}
      </h3>
      <p className="mt-2 font-serif text-5xl font-semibold text-accent">
        {scoreOf(run)} / {run.items.length}
      </p>

      {missed.length > 0 ? (
        <>
          <h4 className="mt-6 text-sm font-semibold">{t.missed}</h4>
          <ul className="mt-2 space-y-2">
            {missed.map(({ exercise }) => (
              <li key={exercise.id} className="rounded-xl border border-border bg-background px-4 py-3">
                <p>{exercise.prompt}</p>
                <p className="mt-0.5 text-sm text-muted">
                  {t.accepted}
                  <span lang="fr">{exercise.answers[0]}</span>
                </p>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="mt-3 text-muted">{t.allRight}</p>
      )}

      <div className="mt-6 flex flex-wrap gap-3">
        {missed.length > 0 && (
          <button type="button" onClick={onRetry} className={primaryButton}>
            {t.retryMissed}
          </button>
        )}
        <button type="button" onClick={onRestart} className={secondaryButton}>
          {t.again}
        </button>
      </div>
    </div>
  );
}
