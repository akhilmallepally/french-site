"use client";
// Sentence frames with fixed choices: pick one for each gap and hear the sentence. The frames arrive
// as props from the server, so this file holds none of the text. Nothing is stored.
import { Fragment, useState } from "react";
import { ListenButton, SlowSwitch } from "@/components/listen";

type Frame = { label: string; text: string; en: string; options: string[][]; optionsEn?: string[][] };

const parts = (text: string) => text.split(/(\{\d+\})/);
const gapOf = (part: string) => (/^\{\d+\}$/.test(part) ? Number(part.slice(1, -1)) - 1 : null);

function OneFrame({ frame }: { frame: Frame }) {
  const [picked, setPicked] = useState<number[]>(() => frame.options.map(() => 0));
  const chosen = (gap: number) => frame.options[gap][picked[gap]];
  const sentence = parts(frame.text)
    .map((p) => (gapOf(p) === null ? p : chosen(gapOf(p)!)))
    .join("");
  const english = frame.optionsEn ? parts(frame.en).map((p) => (gapOf(p) === null ? p : frame.optionsEn![gapOf(p)!][picked[gapOf(p)!]])).join("") : frame.en;
  return (
    <section className="mt-6 rounded-2xl border border-border bg-card p-5">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">{frame.label}</h3>
        <span className="h-10 w-10 shrink-0">
          <ListenButton paragraphs={[sentence]} label={`Listen: ${frame.label}`} />
        </span>
      </div>
      <p lang="fr" className="mt-1 font-serif text-xl leading-relaxed" data-testid="frame-sentence">
        {parts(frame.text).map((p, i) => (
          <Fragment key={i}>{gapOf(p) === null ? p : <span className="text-accent underline decoration-accent/40 underline-offset-4">{chosen(gapOf(p)!)}</span>}</Fragment>
        ))}
      </p>
      <p className="mt-2 text-sm text-muted">{english}</p>
      {frame.options.map((list, gap) => (
        <fieldset key={gap} className="mt-4">
          <legend className="text-xs font-medium text-muted">Choice {gap + 1}</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {list.map((option, i) => (
              <button
                key={option}
                type="button"
                lang="fr"
                aria-pressed={picked[gap] === i}
                onClick={() => setPicked((now) => now.map((n, g) => (g === gap ? i : n)))}
                className={`min-h-10 rounded-full border px-3.5 py-1.5 text-left text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${picked[gap] === i ? "border-accent/40 bg-accent/10 text-accent" : "border-border bg-background hover:border-accent/40"}`}
              >
                {option}
              </button>
            ))}
          </div>
        </fieldset>
      ))}
    </section>
  );
}

/** `slow: false` leaves out the Slow switch, for a page that shows one of its own above several sets of frames. */
export function Frames({ frames, slow = true }: { frames: Frame[]; slow?: boolean }) {
  return (
    <>
      {slow && (
        <div className="mt-4 flex justify-end">
          <SlowSwitch />
        </div>
      )}
      {frames.map((f) => (
        <OneFrame key={f.label} frame={f} />
      ))}
    </>
  );
}
