"use client";
// The C1 tense reference (/tenses, Prompt 102): pick a tense (within a category), read its rule, C1
// usage and example, and its forms for -ER, -IR and key irregular verbs. Verb cards open in a dialog.
// A reference to read: no quiz, no search. The content is French (lang="fr"); English bits are marked.
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { ListenButton, SlowSwitch } from "@/components/listen";
import { auTense, CATEGORIES, countLabel, spokenRow, splitEnding, type Category, type Tense, type TenseRow, type VerbCard } from "@/lib/tenses";

const ring = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const chip = (on: boolean) =>
  `inline-flex min-h-10 items-center rounded-full border px-3.5 text-sm font-medium transition-colors ${on ? "border-accent bg-accent/5 text-accent" : "border-border bg-card hover:border-accent/40"} ${ring}`;
const label = "text-xs font-semibold uppercase tracking-wide text-muted";

type ColumnKey = "er" | "ir" | "irr";
const COLUMNS: { key: ColumnKey; name: string }[] = [
  { key: "er", name: "-ER" },
  { key: "ir", name: "-IR" },
  { key: "irr", name: "Irréguliers" },
];

/** Keeps the Listen button's 40 px slot whether or not a French voice is available. */
function Listen({ text, rows }: { text?: string; rows?: readonly TenseRow[] }) {
  const paragraphs = useMemo(() => rows?.map(spokenRow).filter((s): s is string => !!s), [rows]);
  return (
    <div className="h-10 w-10 shrink-0">
      {paragraphs ? (
        <ListenButton paragraphs={paragraphs} label="Écouter le tableau" stopLabel="Arrêter" />
      ) : (
        <ListenButton text={text} label="Écouter" stopLabel="Arrêter" />
      )}
    </div>
  );
}

function FormTable({ rows }: { rows: readonly TenseRow[] }) {
  if (rows.every((r) => r.p === "(note)")) {
    return <p className="mt-3 rounded-lg bg-background px-3 py-2 text-sm italic text-muted">{rows.map((r) => r.f).join(" ; ")}</p>;
  }
  return (
    <table className="mt-3 w-full text-[0.95rem]">
      <tbody>
        {rows.map((r, i) => {
          const [stem, end] = splitEnding(r);
          return (
            <tr key={i} className="border-t border-border first:border-t-0">
              <td className="w-[42%] py-1.5 pr-3 align-top text-sm text-muted">{r.p}</td>
              <td className="py-1.5 font-medium">
                {stem}
                {end && <span className="text-accent">{end}</span>}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function Cards({ title, cards, onOpen }: { title: string; cards: readonly VerbCard[]; onOpen: (c: VerbCard) => void }) {
  return (
    <div className="mt-5">
      <h4 className={label}>{title}</h4>
      <ul className="mt-2 flex flex-wrap gap-2">
        {cards.map((c) => (
          <li key={c.verb}>
            <button type="button" onClick={() => onOpen(c)} className={chip(false)} aria-haspopup="dialog">
              {c.verb}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

const box = (shown: boolean) => `${shown ? "block" : "hidden"} rounded-xl border border-border bg-card p-4 sm:p-5 lg:block`;

function RegularColumn({ name, col, shown, onOpen }: { name: string; col: Tense["er"]; shown: boolean; onOpen: (c: VerbCard) => void }) {
  return (
    <section className={box(shown)} aria-label={`${name} : ${col.verb}`}>
      <div className="flex items-start justify-between gap-2">
        <h3 className="font-serif text-lg font-semibold">
          {name} <span className="text-base font-normal text-muted">· {col.verb}</span>
        </h3>
        <Listen rows={col.rows} />
      </div>
      <FormTable rows={col.rows} />
      <p className="mt-2 text-xs text-muted">{countLabel(col.rows)}</p>
      <Cards title="Verbes C1" cards={col.cards} onOpen={onOpen} />
    </section>
  );
}

function IrregularColumn({ tense, shown, onOpen }: { tense: Tense; shown: boolean; onOpen: (c: VerbCard) => void }) {
  const { verbs, cards } = tense.irregular;
  const [index, setIndex] = useState(0);
  const verb = verbs[Math.min(index, verbs.length - 1)];
  const count = countLabel(verb.rows);
  return (
    <section className={box(shown)} aria-label="Verbes irréguliers">
      <h3 className="font-serif text-lg font-semibold">Irréguliers</h3>
      <div role="group" aria-label="Verbe irrégulier" className="mt-3 flex flex-wrap gap-1.5">
        {verbs.map((v, i) => (
          <button key={v.verb} type="button" aria-pressed={v === verb} onClick={() => setIndex(i)} className={`${chip(v === verb)} min-h-9 px-3`}>
            {v.verb}
          </button>
        ))}
      </div>
      <div className="mt-4 flex items-start justify-between gap-2">
        <div>
          <p className="font-serif text-lg font-semibold">{verb.verb}</p>
          <p className="text-sm text-muted">{verb.meaning}</p>
          {verb.note && <p className="mt-1 inline-block rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-900">{verb.note}</p>}
        </div>
        <Listen rows={verb.rows} />
      </div>
      <FormTable rows={verb.rows} />
      {count && <p className="mt-2 text-xs text-muted">{count}</p>}
      <Cards title="Autres verbes irréguliers" cards={cards} onOpen={onOpen} />
    </section>
  );
}

function VerbDialog({ open, tense, onClose }: { open: VerbCard | null; tense: Tense; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    // Esc closes a modal <dialog> natively (its close event calls onClose); a click on the backdrop
    // lands on the <dialog> itself, since the inner box fills it.
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && ref.current?.close()}
      aria-labelledby="verb-card-title"
      className="m-auto w-[min(32rem,calc(100%-2rem))] rounded-2xl border border-border bg-card p-0 text-foreground shadow-xl backdrop:bg-black/40"
    >
      {open && (
        <div className="p-6">
          <p className="text-xs text-muted">Contexte {auTense(tense)}</p>
          <div className="mt-1 flex items-center gap-2">
            <h2 id="verb-card-title" className="font-serif text-3xl font-semibold">
              {open.verb}
            </h2>
            <Listen text={open.verb} />
          </div>
          <p lang="en" className="text-sm text-muted">
            {open.en}
          </p>
          {open.context && (
            <div className="mt-4">
              <p className={label}>Registre et nuance</p>
              <p className="mt-1 leading-relaxed">{open.context}</p>
            </div>
          )}
          {open.example && (
            <div className="mt-4 rounded-xl border border-border bg-background py-3 pl-4 pr-2">
              <p className={label}>Exemple</p>
              <div className="mt-1 flex items-start gap-2">
                <p className="min-w-0 flex-1 pt-0.5 font-serif text-lg">{open.example}</p>
                <div className="-my-1.5">
                  <Listen text={open.example} />
                </div>
              </div>
            </div>
          )}
          <div className="mt-6 flex justify-end">
            <button type="button" autoFocus onClick={() => ref.current?.close()} className={`${chip(false)} px-5`}>
              Fermer
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}

export function TenseReference({ tenses }: { tenses: Tense[] }) {
  const [category, setCategory] = useState<Category | null>(null);
  const [tenseId, setTenseId] = useState(tenses[0].id);
  const [column, setColumn] = useState<ColumnKey>("er");
  const [card, setCard] = useState<VerbCard | null>(null);
  const tabRefs = useRef(new Map<string, HTMLButtonElement>());
  const listRef = useRef<HTMLDivElement>(null);
  const first = useRef(true);

  const visible = useMemo(() => (category ? tenses.filter((t) => t.category === category) : tenses), [tenses, category]);
  const tense = visible.find((t) => t.id === tenseId) ?? visible[0];
  const at = visible.indexOf(tense);

  // Scroll the active tab into view inside its row (horizontally only: the page doesn't jump).
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const tab = tabRefs.current.get(tense.id);
    const list = listRef.current;
    if (tab && list) list.scrollTo({ left: tab.offsetLeft - (list.clientWidth - tab.offsetWidth) / 2, behavior: "smooth" });
  }, [tense.id]);

  const pickCategory = (c: Category | null) => {
    setCategory(c);
    setTenseId((c ? tenses.find((t) => t.category === c)! : tenses[0]).id);
  };
  const go = (step: number, focus = false) => {
    const next = visible[(at + step + visible.length) % visible.length];
    setTenseId(next.id);
    if (focus) tabRefs.current.get(next.id)?.focus();
  };
  const onTabKey = (e: KeyboardEvent) => {
    const moves: Record<string, () => void> = {
      ArrowRight: () => go(1, true),
      ArrowLeft: () => go(-1, true),
      Home: () => go(-at, true),
      End: () => go(visible.length - 1 - at, true),
    };
    if (!moves[e.key]) return;
    e.preventDefault();
    moves[e.key]();
  };

  return (
    <div lang="fr" className="mt-8">
      <div role="group" aria-label="Catégorie" className="flex flex-wrap gap-2">
        <button type="button" aria-pressed={category === null} onClick={() => pickCategory(null)} className={chip(category === null)}>
          Tous ({tenses.length})
        </button>
        {CATEGORIES.map((c) => (
          <button key={c} type="button" aria-pressed={category === c} onClick={() => pickCategory(c)} className={chip(category === c)}>
            {c} ({tenses.filter((t) => t.category === c).length})
          </button>
        ))}
      </div>

      <div className="mt-5 flex items-center gap-2">
        <button type="button" onClick={() => go(-1)} aria-label="Temps précédent" className={`${chip(false)} w-10 justify-center px-0`}>
          ‹
        </button>
        <div ref={listRef} role="tablist" aria-label="Temps" onKeyDown={onTabKey} className="relative flex min-w-0 flex-1 gap-2 overflow-x-auto py-1">
          {visible.map((t) => (
            <button
              key={t.id}
              ref={(el) => {
                if (el) tabRefs.current.set(t.id, el);
                else tabRefs.current.delete(t.id);
              }}
              type="button"
              role="tab"
              id={`tab-${t.id}`}
              aria-selected={t === tense}
              aria-controls={`tense-panel-${t.id}`}
              tabIndex={t === tense ? 0 : -1}
              onClick={() => setTenseId(t.id)}
              className={`${chip(t === tense)} shrink-0 whitespace-nowrap`}
            >
              {t.name}
            </button>
          ))}
        </div>
        <button type="button" onClick={() => go(1)} aria-label="Temps suivant" className={`${chip(false)} w-10 justify-center px-0`}>
          ›
        </button>
      </div>
      <p className="mt-1 text-xs text-muted" aria-live="polite">
        {at + 1} / {visible.length}
      </p>

      {tenses.map((panelTense) => {
        const active = panelTense.id === tense.id;
        return (
          <div
            key={panelTense.id}
            id={`tense-panel-${panelTense.id}`}
            role="tabpanel"
            aria-labelledby={`tab-${panelTense.id}`}
            className={active ? "mt-6 block" : "mt-6 hidden"}
          >
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-sm text-muted">
                  {panelTense.category} · <span lang="en">{panelTense.en}</span>
                </p>
                <h2 className="font-serif text-3xl font-semibold tracking-tight">{panelTense.name}</h2>
              </div>
              <SlowSwitch label="Lent" lang="fr" />
            </div>

            <div className="mt-4 grid gap-4 md:grid-cols-2">
              <div className="rounded-xl border border-border bg-card p-4 sm:p-5">
                <h3 className={label}>Règle</h3>
                <p className="mt-2 leading-relaxed">{panelTense.formula}</p>
                {panelTense.memo && (
                  <p className="mt-3 text-sm text-muted">
                    <span className="font-semibold text-foreground">Aide-mémoire :</span> {panelTense.memo}
                  </p>
                )}
              </div>
              <div className="rounded-xl border border-border bg-card p-4 sm:p-5">
                <h3 className={label}>Usage au niveau C1</h3>
                <p className="mt-2 leading-relaxed">{panelTense.usage}</p>
                {panelTense.register && (
                  <p className="mt-3 text-sm text-muted">
                    <span className="font-semibold text-foreground">Registre :</span> {panelTense.register}
                  </p>
                )}
              </div>
            </div>

            <div className="mt-4 rounded-xl border border-border bg-card py-4 pl-5 pr-2">
              <h3 className={label}>Exemple</h3>
              <div className="mt-1 flex items-start gap-2">
                <p className="min-w-0 flex-1 pt-0.5 font-serif text-xl">{panelTense.example.fr}</p>
                <div className="-my-1.5">
                  <Listen text={panelTense.example.fr} />
                </div>
              </div>
              <p lang="en" className="mt-1 pr-3 text-sm text-muted">
                {panelTense.example.en}
              </p>
            </div>

            <div role="group" aria-label="Colonne" className="mt-6 grid grid-cols-3 gap-1 rounded-full border border-border bg-card p-1 lg:hidden">
              {COLUMNS.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  aria-pressed={column === c.key}
                  onClick={() => setColumn(c.key)}
                  className={`min-h-10 rounded-full text-sm font-medium transition-colors ${column === c.key ? "bg-accent text-white" : "text-muted hover:text-foreground"} ${ring}`}
                >
                  {c.name}
                </button>
              ))}
            </div>
            <div className="mt-4 grid gap-4 lg:mt-6 lg:grid-cols-3">
              <RegularColumn name="-ER" col={panelTense.er} shown={column === "er"} onOpen={setCard} />
              <RegularColumn name="-IR" col={panelTense.ir} shown={column === "ir"} onOpen={setCard} />
              <IrregularColumn tense={panelTense} shown={column === "irr"} onOpen={setCard} />
            </div>
          </div>
        );
      })}

      <VerbDialog open={card} tense={tense} onClose={() => setCard(null)} />
    </div>
  );
}
