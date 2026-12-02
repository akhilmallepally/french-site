"use client";
// The placement test (/placement, Prompt 97). Everything runs in the browser: answers are checked with
// lib/check-answer.ts and scored with lib/placement.ts, and never leave the page. The result (level
// and time only) is kept in localStorage; it goes to the server only for a signed-in learner, through
// savePlacementAction, with the user taken from the session.
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { getPlacementStatusAction, savePlacementAction, type SavedPlacement } from "@/app/actions/placement";
import { startGoogleSignIn } from "@/components/auth-button";
import { checkAnswer, checkChoice } from "@/lib/check-answer";
import { explainOutcome, isFinished, resultHref, resultLabel, scorePlacement } from "@/lib/placement";
import { needsSaving, readStoredPlacement, rememberSavedAccount, writeStoredPlacement, type PlacementResult } from "@/lib/placement-store";
import { PLACEMENT_QUESTIONS } from "@/lib/placement-questions";
import { sessionUser } from "@/lib/review-access";

const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const primaryButton = `inline-flex min-h-11 items-center justify-center rounded-full bg-accent px-6 py-2.5 font-medium text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40 ${focusRing}`;
const secondaryButton = `inline-flex min-h-11 items-center justify-center rounded-full border border-border bg-card px-5 py-2.5 font-medium transition hover:border-accent/40 disabled:cursor-not-allowed disabled:opacity-40 ${focusRing}`;
const MAX = PLACEMENT_QUESTIONS.length;

/** What the result screen shows. `explanation` only right after the test (it needs the answers). */
type Shown = { result: PlacementResult; takenAt: string; explanation?: string };
/** Where the result lives: this browser only, being saved, saved to the account, or couldn't be saved. */
type Saving = "local" | "saving" | "saved" | "failed";

type Phase = { name: "loading" } | { name: "intro" } | { name: "test"; answers: boolean[] } | { name: "result"; shown: Shown; fresh: boolean };

export function PlacementTest() {
  const [phase, setPhase] = useState<Phase>({ name: "loading" });
  const [saving, setSaving] = useState<Saving>("local");
  const [userId, setUserId] = useState<string | null>(null);
  const [continued, setContinued] = useState(false);

  /** Saves a local result to the signed-in account. A newer result already there wins and is shown. */
  function save(local: { result: PlacementResult; takenAt: string }) {
    setSaving("saving");
    savePlacementAction(local)
      .then((r) => {
        if (r.status !== "saved") return setSaving("failed");
        writeStoredPlacement({ ...local, savedFor: r.userId });
        rememberSavedAccount(r.userId);
        setSaving("saved");
        if (r.saved.result !== local.result || Date.parse(r.saved.takenAt) !== Date.parse(local.takenAt)) {
          setPhase({ name: "result", shown: r.saved, fresh: false });
        }
      })
      .catch(() => setSaving("failed"));
  }

  useEffect(() => {
    let active = true;
    const showLocalOrIntro = (local: ReturnType<typeof readStoredPlacement>) =>
      setPhase(local ? { name: "result", shown: local, fresh: false } : { name: "intro" });
    // After mount (browser storage and cookies), in a microtask so the first render stays the static one.
    void Promise.resolve().then(() => {
      if (!active) return;
      const user = sessionUser();
      const local = readStoredPlacement();
      setUserId(user);
      if (!user) return showLocalOrIntro(local);
      // Signed in: a result taken here before signing in goes to the account first.
      if (needsSaving(local, user)) {
        setPhase({ name: "result", shown: local, fresh: false });
        return save(local);
      }
      getPlacementStatusAction()
        .then((s) => {
          if (!active) return;
          if (!s.signedIn) {
            setUserId(null);
            return showLocalOrIntro(local);
          }
          const saved: SavedPlacement | null = s.saved && s.saved !== "unknown" ? s.saved : null;
          if (!saved) return showLocalOrIntro(local);
          rememberSavedAccount(s.userId);
          setSaving("saved");
          setPhase({ name: "result", shown: saved, fresh: false });
        })
        .catch(() => active && showLocalOrIntro(local));
    });
    return () => {
      active = false;
    };
  }, []);

  function start() {
    setContinued(false);
    setPhase({ name: "test", answers: [] });
  }

  function answer(ok: boolean) {
    if (phase.name !== "test") return;
    const answers = [...phase.answers, ok];
    if (!isFinished(answers)) return setPhase({ name: "test", answers });
    const outcome = scorePlacement(answers);
    const local = { result: outcome.result, takenAt: new Date().toISOString() };
    writeStoredPlacement(local);
    setPhase({ name: "result", shown: { ...local, explanation: explainOutcome(outcome) }, fresh: true });
    const user = sessionUser();
    setUserId(user);
    if (user) save(local);
    else setSaving("local");
  }

  if (phase.name === "loading") return <div className="mt-8 h-64 rounded-2xl border border-border bg-card" aria-busy="true" />;

  if (phase.name === "intro") {
    return (
      <div className="mt-8 rounded-2xl border border-border bg-card p-6 sm:p-8">
        <h2 className="font-serif text-2xl font-semibold">How it works</h2>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-muted">
          <li>Up to {MAX} short questions, from A1 to C1, getting harder as you go. It takes about 10 minutes.</li>
          <li>Instructions are in English and the questions are in French.</li>
          <li>It stops early once the questions are clearly too hard. Choose &ldquo;I don&apos;t know&rdquo; rather than guess.</li>
          <li>You&apos;ll get a suggested starting level. No sign-in needed.</li>
        </ul>
        <button type="button" onClick={start} className={`${primaryButton} mt-6`}>
          Start the test
        </button>
      </div>
    );
  }

  if (phase.name === "test") return <QuestionCard key={phase.answers.length} number={phase.answers.length + 1} onAnswer={answer} />;

  return (
    <ResultCard
      shown={phase.shown}
      fresh={phase.fresh}
      signedIn={!!userId}
      saving={saving}
      continued={continued}
      onContinue={() => setContinued(true)}
      onRetake={start}
    />
  );
}

function QuestionCard({ number, onAnswer }: { number: number; onAnswer: (ok: boolean) => void }) {
  const q = PLACEMENT_QUESTIONS[number - 1];
  const [picked, setPicked] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const headingRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (number > 1) headingRef.current?.focus();
  }, [number]);

  const ready = q.type === "multiple-choice" ? picked !== null : typed.trim() !== "";
  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!ready) return;
    const r = q.type === "multiple-choice" ? checkChoice(picked!, q.answers) : checkAnswer(typed, q.answers, false);
    onAnswer(r.status !== "incorrect");
  }
  const [before, ...rest] = q.prompt.split("___");
  const inputClass = `rounded-xl border border-border bg-background px-3 py-2 font-serif text-lg ${focusRing}`;

  return (
    <form onSubmit={submit} className="mt-8 rounded-2xl border border-border bg-card p-5 sm:p-7" aria-labelledby="placement-question">
      <div className="flex items-center justify-between gap-3 text-sm text-muted">
        <p ref={headingRef} tabIndex={-1} className="outline-none">
          Question {number} <span className="text-muted/80">of up to {MAX}</span>
        </p>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-background" aria-hidden="true">
        <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${((number - 1) / MAX) * 100}%` }} />
      </div>
      <p className="mt-5 text-sm font-medium">{q.instruction}</p>
      {q.type === "fill-in" ? (
        <p id="placement-question" lang="fr" className="mt-3 font-serif text-xl leading-loose font-semibold sm:text-2xl">
          {before}
          <input
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            aria-label="Your answer"
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            lang="fr"
            className={`${inputClass} mx-1 w-40 max-w-full`}
          />
          {rest.join("___")}
        </p>
      ) : (
        <>
          <p id="placement-question" lang="fr" className="mt-3 font-serif text-xl leading-snug font-semibold sm:text-2xl">
            {q.prompt}
          </p>
          <div className="mt-4 grid gap-2" role="radiogroup" aria-labelledby="placement-question">
            {q.options!.map((option) => (
              <label
                key={option}
                lang="fr"
                className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border px-4 py-2.5 transition has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent ${
                  picked === option ? "border-accent bg-accent/5" : "border-border bg-background hover:border-accent/40"
                }`}
              >
                <input type="radio" name={q.id} value={option} checked={picked === option} onChange={() => setPicked(option)} className="accent-accent" />
                {option}
              </label>
            ))}
          </div>
        </>
      )}
      <div className="mt-6 flex flex-wrap gap-3">
        <button type="submit" disabled={!ready} className={primaryButton}>
          Next
        </button>
        <button type="button" onClick={() => onAnswer(false)} className={secondaryButton}>
          I don&apos;t know
        </button>
      </div>
    </form>
  );
}

function ResultCard(props: {
  shown: Shown;
  fresh: boolean;
  signedIn: boolean;
  saving: Saving;
  continued: boolean;
  onContinue: () => void;
  onRetake: () => void;
}) {
  const { shown, fresh, signedIn, saving, continued } = props;
  const label = resultLabel(shown.result);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (fresh) headingRef.current?.focus();
  }, [fresh]);
  const date = new Date(shown.takenAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

  return (
    <section className="mt-8 rounded-2xl border border-border bg-card p-6 sm:p-8" aria-labelledby="placement-result">
      <h2 id="placement-result" ref={headingRef} tabIndex={-1} className="text-sm font-medium uppercase tracking-widest text-muted outline-none">
        Your suggested starting level
      </h2>
      <p className="mt-2 font-serif text-5xl font-semibold text-accent" data-placement-result={shown.result}>
        {label}
      </p>
      <p className="mt-3 max-w-xl text-muted">
        {shown.explanation ?? `From the placement test you took on ${date}.`}
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        <Link href={resultHref(shown.result)} className={primaryButton}>
          Go to the {shown.result === "C1+" ? "C1" : label} lessons
        </Link>
        {!fresh && (
          <button type="button" onClick={props.onRetake} className={secondaryButton}>
            Take it again
          </button>
        )}
      </div>

      <div className="mt-6 border-t border-border pt-5 text-sm" aria-live="polite">
        {signedIn ? (
          <p className="text-muted">
            {saving === "saving" && "Saving to your account…"}
            {saving === "saved" && "Saved to your account."}
            {saving === "failed" && "Couldn't save to your account just now. It's kept on this browser and will be saved next time."}
            {saving === "local" && "Kept on this browser."}
          </p>
        ) : fresh && !continued ? (
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={() => startGoogleSignIn("/placement").catch(() => {})} className={primaryButton}>
              Sign in to save your result
            </button>
            <button type="button" onClick={props.onContinue} className={secondaryButton}>
              Continue without signing in
            </button>
          </div>
        ) : (
          <p className="text-muted">
            Kept on this browser only. If you sign in here later, it&apos;s saved to your account.{" "}
            <button
              type="button"
              onClick={() => startGoogleSignIn("/placement").catch(() => {})}
              className={`font-medium text-accent underline underline-offset-4 hover:no-underline ${focusRing}`}
            >
              Sign in to save your result
            </button>
          </p>
        )}
        {fresh && (
          <button type="button" onClick={props.onRetake} className={`mt-4 text-muted underline underline-offset-4 hover:text-accent ${focusRing}`}>
            Take it again
          </button>
        )}
      </div>
    </section>
  );
}
