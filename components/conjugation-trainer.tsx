"use client";
// The conjugation trainer (/conjugation, docs/plans/conjugation.md). The page is static: the verb list
// and tables are fetched from public/conjugation (index.json, then verbs/<slug>.json on demand), and
// premium verbs and tenses are locked here, in the page only. Results stay on this device
// (lib/conjugation-store.ts); nothing is sent to the server.
//
// Layout stays put: the verb list scrolls inside a box of fixed height, so loading it, searching it and
// its score lines never move the page; what's below changes only when the learner picks something.
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { AccentButtons } from "@/components/accent-buttons";
import { ConjLockBadge, ConjLockPanel, focusRing, useConjugationAccess, type ConjAccess } from "@/components/conjugation-access";
import { ListenButton } from "@/components/listen";
import { FREE_TENSES, PERSONS, TENSES, type ConjugationIndex, type IndexVerb, type Level, type TenseId, type TenseInfo, type VerbFile } from "@/lib/conjugation";
import { askLabel, checkAsked, checkRow, mixedQuestions, rowAnswer, rowCount, tenseInfo, type ConjCheck, type MixedQuestion } from "@/lib/conjugation-check";
import { loadScores, saveScore, type ConjugationScores } from "@/lib/conjugation-store";

const LEVELS: Level[] = ["A1", "A2", "B1", "B2"];
const primaryButton = `inline-flex min-h-11 items-center justify-center rounded-full bg-accent px-6 py-2.5 font-medium text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40 ${focusRing}`;
const secondaryButton = `inline-flex min-h-11 items-center justify-center rounded-full border border-border bg-card px-5 py-2.5 font-medium transition hover:border-accent/40 disabled:cursor-not-allowed disabled:opacity-40 ${focusRing}`;
const inputClass = `w-full min-w-0 rounded-xl border border-border bg-background px-3 py-2 font-serif text-lg ${focusRing}`;

const isFreeTense = (t: TenseId) => FREE_TENSES.includes(t);
const verbOpen = (v: IndexVerb, access: ConjAccess) => v.free || access === "yes";
const tenseOpen = (v: IndexVerb, t: TenseId, access: ConjAccess) => access === "yes" || (v.free && isFreeTense(t));
const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/œ/g, "oe").trim();

/** Fetches verb files once each (a failed fetch is forgotten, so it's tried again next time). */
function useVerbFiles() {
  const cache = useRef(new Map<string, Promise<VerbFile>>());
  const loaded = useRef(new Map<string, VerbFile>());
  const load = useCallback((slug: string) => {
    let p = cache.current.get(slug);
    if (!p) {
      p = fetch(`/conjugation/verbs/${slug}.json`)
        .then((r) => (r.ok ? (r.json() as Promise<VerbFile>) : Promise.reject(new Error(String(r.status)))))
        .then((v) => {
          loaded.current.set(slug, v);
          return v;
        });
      p.catch(() => cache.current.delete(slug));
      cache.current.set(slug, p);
    }
    return p;
  }, []);
  const get = useCallback((slug: string) => loaded.current.get(slug), []);
  return { load, get };
}

export function ConjugationTrainer() {
  const { access, retry } = useConjugationAccess();
  const [index, setIndex] = useState<ConjugationIndex | null>(null);
  const [failed, setFailed] = useState(false);
  const [mode, setMode] = useState<"verb" | "mixed">("verb");
  const [scores, setScores] = useState<ConjugationScores>({});
  const [selected, setSelected] = useState<string | null>(null);
  const [tense, setTense] = useState<TenseId | null>(null);
  const files = useVerbFiles();
  const tenseHeading = useRef<HTMLHeadingElement>(null);

  const loadIndex = useCallback(() => {
    setFailed(false);
    fetch("/conjugation/index.json")
      .then((r) => (r.ok ? (r.json() as Promise<ConjugationIndex>) : Promise.reject(new Error(String(r.status)))))
      .then(setIndex)
      .catch(() => setFailed(true));
  }, []);

  useEffect(() => {
    loadIndex();
    setScores(loadScores());
    // /conjugation?verb=etre (the Practise button on a verb's page), optionally with &tense=present.
    const params = new URLSearchParams(window.location.search);
    const verb = params.get("verb");
    if (verb && /^[a-z-]+$/.test(verb)) {
      setSelected(verb);
      const t = params.get("tense");
      if (t && TENSES.some((x) => x.id === t)) setTense(t as TenseId);
      requestAnimationFrame(() => tenseHeading.current?.focus());
    }
  }, [loadIndex]);

  const verb = index?.verbs.find((v) => v.slug === selected) ?? null;

  return (
    <div className="mt-8">
      <div role="group" aria-label="Practice mode" className="grid grid-cols-2 gap-1 rounded-full border border-border bg-card p-1">
        {(
          [
            ["verb", "One verb, one tense"],
            ["mixed", "Mixed drill"],
          ] as const
        ).map(([m, label]) => (
          <button
            key={m}
            type="button"
            aria-pressed={mode === m}
            onClick={() => setMode(m)}
            className={`min-h-11 rounded-full px-3 text-sm font-medium transition ${mode === m ? "bg-accent text-white" : "text-muted hover:text-foreground"} ${focusRing}`}
          >
            {label}
          </button>
        ))}
      </div>

      {failed && (
        <p role="alert" className="mt-4 text-sm text-muted">
          Couldn&apos;t load the verbs.{" "}
          <button type="button" onClick={loadIndex} className={`font-medium text-accent underline underline-offset-2 ${focusRing}`}>
            Try again
          </button>
        </p>
      )}

      {/* Both modes stay mounted, so switching keeps each one's place. */}
      <div hidden={mode !== "verb"}>
        <VerbList
          index={index}
          access={access}
          scores={scores}
          selected={selected}
          onSelect={(slug) => {
            setSelected(slug);
            setTense(null);
          }}
        />
        <section aria-labelledby="conj-tense-heading" className="mt-8">
          <h2 id="conj-tense-heading" ref={tenseHeading} tabIndex={-1} className="font-serif text-2xl font-semibold outline-none">
            {verb ? (
              <>
                <span lang="fr">{verb.inf}</span> <span className="font-sans text-base font-normal text-muted">· {verb.en}</span>
              </>
            ) : (
              "Choose a tense"
            )}
          </h2>
          {!verb ? (
            <p className="mt-2 text-sm text-muted">{selected && !index ? "Loading…" : "Choose a verb above to see its tenses."}</p>
          ) : !verbOpen(verb, access) ? (
            <div className="mt-4">
              <ConjLockPanel access={access as Exclude<ConjAccess, "yes">} retry={retry} what={verb.inf} />
            </div>
          ) : (
            <VerbPractice key={verb.slug} verb={verb} access={access} retry={retry} tense={tense} onTense={setTense} scores={scores} onScores={setScores} files={files} />
          )}
        </section>
      </div>
      <div hidden={mode !== "mixed"}>
        <MixedDrill index={index} access={access} retry={retry} files={files} />
      </div>

      <p className="mt-10 text-xs text-muted">Your scores are kept on this device only.</p>
    </div>
  );
}

// ---------- The verb list ----------

function scoreLine(scores: ConjugationScores, slug: string): string {
  const mine = scores[slug];
  if (!mine) return "";
  return TENSES.filter((t) => mine[t.id])
    .map((t) => `${t.name} ${mine[t.id]!.score}/${mine[t.id]!.total}`)
    .join(" · ");
}

function VerbList({ index, access, scores, selected, onSelect }: { index: ConjugationIndex | null; access: ConjAccess; scores: ConjugationScores; selected: string | null; onSelect: (slug: string) => void }) {
  const [query, setQuery] = useState("");
  const shown = useMemo(() => {
    if (!index) return [];
    const q = fold(query).replace(/^to /, "");
    if (!q) return index.verbs;
    return index.verbs.filter((v) => {
      const inf = fold(v.inf);
      return inf.includes(q) || inf.replace(/^(se |s')/, "").startsWith(q) || fold(v.en).replace(/^to /, "").includes(q);
    });
  }, [index, query]);

  return (
    <section aria-labelledby="conj-verbs-heading" className="mt-8">
      <h2 id="conj-verbs-heading" className="font-serif text-2xl font-semibold">
        Choose a verb
      </h2>
      <label htmlFor="conj-search" className="mt-3 block text-sm font-medium">
        Search in French or English
      </label>
      <input
        id="conj-search"
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="être, to go…"
        autoComplete="off"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        className={`mt-1 ${inputClass} font-sans text-base`}
      />
      <div className="mt-3 h-80 overflow-y-auto overscroll-contain rounded-2xl border border-border bg-card" data-testid="verb-list">
        {!index ? (
          <p className="px-4 py-3 text-sm text-muted">Loading the verbs…</p>
        ) : shown.length === 0 ? (
          <p className="px-4 py-3 text-sm text-muted">No verb matches &quot;{query}&quot;.</p>
        ) : (
          <ul className="divide-y divide-border">
            {shown.map((v) => {
              const line = scoreLine(scores, v.slug);
              return (
                <li key={v.slug}>
                  <button
                    type="button"
                    aria-pressed={selected === v.slug}
                    onClick={() => onSelect(v.slug)}
                    data-testid="verb-item"
                    data-slug={v.slug}
                    className={`flex w-full items-start justify-between gap-3 px-4 py-2.5 text-left transition ${selected === v.slug ? "bg-accent/5" : "hover:bg-background"} focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent`}
                  >
                    <span className="min-w-0">
                      <span lang="fr" className={`font-medium ${selected === v.slug ? "text-accent" : ""}`}>
                        {v.inf}
                      </span>{" "}
                      <span className="text-sm text-muted">{v.en}</span>
                      {line && (
                        <span lang="fr" className="block text-xs text-emerald-800" data-testid="verb-score">
                          {line}
                        </span>
                      )}
                    </span>
                    <span className="shrink-0 pt-0.5">
                      {v.free ? (
                        <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-900">Free</span>
                      ) : access === "no" ? (
                        <ConjLockBadge subject={v.inf} />
                      ) : null}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <p className="mt-2 text-xs text-muted">
        The 100 most common verbs. Free: the first 20 in the présent and the passé composé.
      </p>
    </section>
  );
}

// ---------- One verb, one tense ----------

type Files = ReturnType<typeof useVerbFiles>;

function VerbPractice(props: {
  verb: IndexVerb;
  access: ConjAccess;
  retry: () => void;
  tense: TenseId | null;
  onTense: (t: TenseId) => void;
  scores: ConjugationScores;
  onScores: (s: ConjugationScores) => void;
  files: Files;
}) {
  const { verb, access, tense, scores, files } = props;
  const [file, setFile] = useState<VerbFile | null>(null);
  const [failed, setFailed] = useState(false);
  const practiceRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    files
      .load(verb.slug)
      .then((f) => active && setFile(f))
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, [verb.slug, files]);

  const choose = (t: TenseId) => {
    props.onTense(t);
    requestAnimationFrame(() => practiceRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
  };

  return (
    <>
      <div className="mt-4 space-y-4">
        {LEVELS.map((level) => (
          <fieldset key={level}>
            <legend className="text-sm font-semibold text-muted">{level}</legend>
            <div className="mt-1.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {TENSES.filter((t) => t.level === level).map((t) => (
                <TenseButton
                  key={t.id}
                  info={t}
                  open={tenseOpen(verb, t.id, access)}
                  access={access}
                  missing={file?.tenses[t.id] === null}
                  pressed={tense === t.id}
                  best={scores[verb.slug]?.[t.id]}
                  onClick={() => choose(t.id)}
                />
              ))}
            </div>
          </fieldset>
        ))}
      </div>
      {verb.free && (
        <p className="mt-3 text-sm">
          <Link href={`/conjugation/${verb.slug}`} className={`font-medium text-accent underline-offset-2 hover:underline ${focusRing}`}>
            See the table for <span lang="fr">{verb.inf}</span> →
          </Link>
        </p>
      )}
      <div ref={practiceRef} className="mt-6 scroll-mt-4">
        {!tense ? null : !tenseOpen(verb, tense, access) ? (
          <ConjLockPanel access={access as Exclude<ConjAccess, "yes">} retry={props.retry} what={`The ${tenseInfo(tense).name}`} />
        ) : failed ? (
          <p className="text-sm text-muted">Couldn&apos;t load this verb. Please try again in a moment.</p>
        ) : !file ? (
          <p className="text-sm text-muted">Loading…</p>
        ) : file.tenses[tense] === null ? (
          <p className="text-sm text-muted">
            <span lang="fr">{file.inf}</span> has no {tenseInfo(tense).name}.
          </p>
        ) : (
          <TenseForm key={tense} verb={file} tense={tense} onScore={(score, total) => props.onScores(saveScore(verb.slug, tense, score, total))} />
        )}
      </div>
    </>
  );
}

function TenseButton({ info, open, access, missing, pressed, best, onClick }: { info: TenseInfo; open: boolean; access: ConjAccess; missing: boolean; pressed: boolean; best?: { score: number; total: number }; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      disabled={missing}
      data-testid="tense-button"
      data-tense={info.id}
      className={`flex min-h-12 items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-left transition disabled:opacity-50 ${pressed ? "border-accent bg-accent/5" : "border-border bg-card hover:border-accent/40"} ${focusRing}`}
    >
      <span className="min-w-0">
        <span lang="fr" className="block font-medium">
          {info.name}
        </span>
        <span className="block text-xs text-muted">{missing ? "not used with this verb" : info.en}</span>
      </span>
      <span className="shrink-0 text-xs">
        {!open && access === "no" ? (
          <ConjLockBadge subject={info.name} />
        ) : best ? (
          <span className="tabular-nums text-emerald-800" data-testid="tense-best">
            Best {best.score}/{best.total}
          </span>
        ) : null}
      </span>
    </button>
  );
}

/** The row labels: je … ils/elles, with que in the subjonctif; (tu), (nous), (vous) in the impératif. */
function rowLabel(tense: TenseId, row: number): string {
  if (tense === "imperatif") return `(${["tu", "nous", "vous"][row]})`;
  const p = PERSONS[row];
  if (!tense.startsWith("subjonctif")) return p;
  return p.startsWith("i") ? `qu'${p}` : `que ${p}`;
}

function TenseForm({ verb, tense, onScore }: { verb: VerbFile; tense: TenseId; onScore: (score: number, total: number) => void }) {
  const n = rowCount(tense);
  const [values, setValues] = useState<string[]>(() => Array(n).fill(""));
  const [checked, setChecked] = useState<ConjCheck[] | null>(null);
  const inputs = useRef<(HTMLInputElement | null)[]>([]);
  const last = useRef<HTMLInputElement | null>(null);
  const scoreRef = useRef<HTMLParagraphElement>(null);
  const info = tenseInfo(tense);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const results = values.map((v, row) => checkRow(verb, tense, row, v));
    setChecked(results);
    onScore(results.filter((r) => r.result !== "wrong").length, n);
    requestAnimationFrame(() => scoreRef.current?.focus());
  };
  const again = () => {
    setValues(Array(n).fill(""));
    setChecked(null);
    requestAnimationFrame(() => inputs.current[0]?.focus());
  };
  // Enter moves to the next box; on the last one it checks.
  const onKey = (row: number) => (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter" || row === n - 1) return;
    e.preventDefault();
    inputs.current[row + 1]?.focus();
  };
  const score = checked ? checked.filter((r) => r.result !== "wrong").length : 0;

  return (
    <form onSubmit={submit} className="rounded-2xl border border-border bg-card p-4 sm:p-6" aria-labelledby="conj-form-heading" data-testid="tense-form">
      <h3 id="conj-form-heading" className="font-serif text-xl font-semibold">
        <span lang="fr">{verb.inf}</span> · <span lang="fr">{info.name}</span>
      </h3>
      <p className="mt-1 text-sm text-muted">
        Type each form{tense === "imperatif" ? "" : ", with or without its subject"}. {verb.pronominal ? "Keep the reflexive pronoun. " : ""}Accents count.
      </p>
      <ol className="mt-4 space-y-3">
        {values.map((value, row) => {
          const r = checked?.[row];
          const label = rowLabel(tense, row);
          const id = `conj-row-${row}`;
          return (
            <li key={row} className="grid grid-cols-[5.5rem_minmax(0,1fr)] items-start gap-x-3 sm:grid-cols-[7rem_minmax(0,1fr)]" data-testid="conj-row">
              <label htmlFor={id} lang="fr" className="pt-2.5 text-sm font-medium text-muted">
                {label}
              </label>
              <div className="min-w-0">
                <input
                  id={id}
                  ref={(el) => {
                    inputs.current[row] = el;
                  }}
                  value={value}
                  onChange={(e) => setValues((vs) => vs.map((v, i) => (i === row ? e.target.value : v)))}
                  onFocus={(e) => (last.current = e.currentTarget)}
                  onKeyDown={onKey(row)}
                  readOnly={!!checked}
                  autoComplete="off"
                  autoCapitalize="off"
                  autoCorrect="off"
                  spellCheck={false}
                  enterKeyHint={row === n - 1 ? "done" : "next"}
                  lang="fr"
                  aria-describedby={r ? `${id}-result` : undefined}
                  className={`${inputClass} ${r ? (r.result === "wrong" ? "border-red-300 bg-red-50/40" : "border-emerald-300 bg-emerald-50/40") : ""}`}
                />
                {r && <RowResult id={`${id}-result`} check={r} fallback={rowAnswer(verb, tense, row)} />}
              </div>
            </li>
          );
        })}
      </ol>
      {!checked && (
        <AccentButtons
          target={last}
          onInsert={(input, value) => {
            const row = inputs.current.indexOf(input);
            if (row >= 0) setValues((vs) => vs.map((v, i) => (i === row ? value : v)));
          }}
        />
      )}
      <div className="mt-5 flex flex-wrap items-center gap-3">
        {!checked ? (
          <button key="check" type="submit" className={primaryButton}>
            Check
          </button>
        ) : (
          <>
            <p ref={scoreRef} tabIndex={-1} className="font-medium outline-none" data-testid="conj-score" aria-live="polite">
              Score {score} / {n}
            </p>
            <button key="again" type="button" onClick={again} className={secondaryButton}>
              Try again
            </button>
          </>
        )}
      </div>
    </form>
  );
}

function RowResult({ id, check, fallback }: { id: string; check: ConjCheck; fallback: string }) {
  const form = check.correct || fallback;
  const ok = check.result !== "wrong";
  return (
    <div id={id} className="mt-1 text-sm" data-testid="row-result" data-result={check.result}>
      <div className="flex min-h-10 items-center gap-1">
        <span className={`shrink-0 font-medium ${ok ? "text-emerald-800" : "text-red-700"}`}>{ok ? "✓ Right" : "✗ Answer:"}</span>
        <span lang="fr" className="min-w-0 break-words font-serif text-base" data-testid="row-correct">
          {form}
        </span>
        <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center">
          <ListenButton text={form} lang="fr" label={`Listen to ${form}`} />
        </span>
      </div>
      {check.note && <p className="text-xs text-muted">{check.note}</p>}
    </div>
  );
}

// ---------- The Mixed drill ----------

const DRILL_LENGTH = 10;
type Drill = { phase: "setup" } | { phase: "loading" } | { phase: "failed" } | { phase: "asking"; questions: MixedQuestion[]; n: number; right: number; check: ConjCheck | null } | { phase: "done"; right: number; total: number };

function MixedDrill({ index, access, retry, files }: { index: ConjugationIndex | null; access: ConjAccess; retry: () => void; files: Files }) {
  const [level, setLevel] = useState<Level | "all">("all");
  const [drill, setDrill] = useState<Drill>({ phase: "setup" });
  const [typed, setTyped] = useState("");
  const input = useRef<HTMLInputElement | null>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const headingRef = useRef<HTMLParagraphElement>(null);

  const verbs = (index?.verbs ?? []).filter((v) => verbOpen(v, access));
  const tensesFor = (l: Level | "all") => TENSES.filter((t) => (l === "all" || t.level === l) && (access === "yes" || isFreeTense(t.id))).map((t) => t.id);
  const tenses = tensesFor(level);

  const start = async () => {
    if (!verbs.length || !tenses.length) return;
    setDrill({ phase: "loading" });
    const slugs = [...new Set(Array.from({ length: DRILL_LENGTH }, () => verbs[Math.floor(Math.random() * verbs.length)].slug))];
    try {
      await Promise.all(slugs.map(files.load));
    } catch {
      setDrill({ phase: "failed" });
      return;
    }
    const questions = mixedQuestions(slugs, tenses, files.get, DRILL_LENGTH, Math.random);
    setTyped("");
    setDrill({ phase: "asking", questions, n: 0, right: 0, check: null });
    requestAnimationFrame(() => input.current?.focus());
  };

  if (drill.phase === "asking") {
    const q = drill.questions[drill.n];
    const verb = files.get(q.slug)!;
    const last = drill.n === drill.questions.length - 1;
    const submit = (e: FormEvent) => {
      e.preventDefault();
      if (drill.check) return;
      const check = checkAsked(verb, q.tense, q.ask, typed);
      setDrill({ ...drill, check, right: drill.right + (check.result === "wrong" ? 0 : 1) });
      requestAnimationFrame(() => nextRef.current?.focus());
    };
    const next = () => {
      if (last) {
        setDrill({ phase: "done", right: drill.right, total: drill.questions.length });
        requestAnimationFrame(() => headingRef.current?.focus());
        return;
      }
      setTyped("");
      setDrill({ ...drill, n: drill.n + 1, check: null });
      requestAnimationFrame(() => input.current?.focus());
    };
    return (
      <form onSubmit={submit} className="mt-8 rounded-2xl border border-border bg-card p-4 sm:p-6" data-testid="mixed-question">
        <p className="text-sm text-muted">
          Question {drill.n + 1} of {drill.questions.length}
        </p>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-background" aria-hidden="true">
          <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${(drill.n / drill.questions.length) * 100}%` }} />
        </div>
        <p id="mixed-prompt" lang="fr" className="mt-4 font-serif text-2xl font-semibold" data-testid="mixed-prompt">
          {verb.inf} <span className="font-sans text-base font-normal text-muted">· {tenseInfo(q.tense).name}</span>
        </p>
        <p className="mt-1 text-sm text-muted">
          Subject: <span lang="fr" className="font-medium text-foreground" data-testid="mixed-subject">{askLabel(q.ask)}</span>
          {q.ask.subject === null && " (impératif)"}
        </p>
        <input
          ref={input}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          readOnly={!!drill.check}
          aria-label="Your answer"
          aria-describedby="mixed-prompt"
          autoComplete="off"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="done"
          lang="fr"
          className={`mt-3 ${inputClass} ${drill.check ? (drill.check.result === "wrong" ? "border-red-300 bg-red-50/40" : "border-emerald-300 bg-emerald-50/40") : ""}`}
        />
        {drill.check ? <RowResult id="mixed-result" check={drill.check} fallback="" /> : <AccentButtons target={input} onInsert={(_el, value) => setTyped(value)} />}
        <div className="mt-5 flex flex-wrap gap-3">
          {/* Distinct keys: a reused element would turn into the submit button during the click and submit the next question. */}
          {!drill.check ? (
            <button key="check" type="submit" className={primaryButton}>
              Check
            </button>
          ) : (
            <button key="next" ref={nextRef} type="button" onClick={next} className={primaryButton}>
              {last ? "See the score" : "Next"}
            </button>
          )}
        </div>
      </form>
    );
  }

  return (
    <section aria-labelledby="mixed-heading" className="mt-8">
      <h2 id="mixed-heading" className="font-serif text-2xl font-semibold">
        Mixed drill
      </h2>
      <p className="mt-2 text-sm text-muted">
        {DRILL_LENGTH} quick questions, each a random verb, tense and person{access === "yes" ? "" : " from the free verbs and tenses"}.
      </p>
      {drill.phase === "done" && (
        <p ref={headingRef} tabIndex={-1} className="mt-4 rounded-2xl border border-border bg-card px-4 py-3 font-medium outline-none" data-testid="mixed-score" aria-live="polite">
          Score {drill.right} / {drill.total}
        </p>
      )}
      <fieldset className="mt-4">
        <legend className="text-sm font-medium">Level (optional)</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {(["all", ...LEVELS] as const).map((l) => {
            const empty = tensesFor(l).length === 0;
            return (
              <button
                key={l}
                type="button"
                aria-pressed={level === l}
                disabled={empty}
                onClick={() => setLevel(l)}
                data-testid="level-filter"
                className={`inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm font-medium transition disabled:cursor-not-allowed ${level === l ? "border-accent bg-accent/5 text-accent" : "border-border bg-card hover:border-accent/40"} ${focusRing}`}
              >
                {l === "all" ? "All levels" : l}
                {empty && access === "no" && <ConjLockBadge subject={`${l} tenses`} />}
              </button>
            );
          })}
        </div>
      </fieldset>
      {access === "unknown" && (
        <div className="mt-4">
          <ConjLockPanel access="unknown" retry={retry} what="" />
        </div>
      )}
      {drill.phase === "failed" && <p className="mt-4 text-sm text-muted">Couldn&apos;t load the verbs. Please try again in a moment.</p>}
      <div className="mt-5">
        <button type="button" onClick={start} disabled={!index || drill.phase === "loading" || !tenses.length} className={primaryButton}>
          {drill.phase === "loading" ? "Loading…" : drill.phase === "done" ? "Start again" : "Start"}
        </button>
      </div>
    </section>
  );
}
