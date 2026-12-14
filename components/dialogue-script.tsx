"use client";
// A dialogue's lines: speaker, French, a Listen button and the English, with "play whole dialogue" and
// a "Hide text" switch that hides both languages (for listening practice). The lines arrive as props
// from the server, only when the learner may read them; nothing is stored.
import { useState } from "react";
import { ListenButton, PlayDialogueButton, SlowSwitch } from "@/components/listen";

type Line = { speaker: number; fr: string; en: string };

export function DialogueScript({ lines, speakers }: { lines: Line[]; speakers: string[] }) {
  const [hidden, setHidden] = useState(false);
  const hide = hidden ? "invisible" : "";
  return (
    <>
      <div className="mt-8 flex min-h-10 flex-wrap items-center justify-between gap-2">
        <PlayDialogueButton lines={lines} />
        <div className="ml-auto flex items-center gap-2">
          <SlowSwitch />
          <button
            type="button"
            role="switch"
            aria-checked={hidden}
            onClick={() => setHidden((h) => !h)}
            className={`inline-flex min-h-10 items-center rounded-full border px-3.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${hidden ? "border-accent/40 bg-accent/10 text-accent" : "border-border bg-card hover:border-accent/40"}`}
          >
            Hide text
          </button>
        </div>
      </div>
      <ol aria-label="Dialogue" className="mt-4 space-y-3" data-testid="dialogue-lines">
        {lines.map((l, i) => (
          <li key={i} className="flex items-start gap-3 rounded-2xl border border-border bg-card px-4 py-3">
            <div className="min-w-0 flex-1">
              <p className={`text-xs font-semibold uppercase tracking-wide ${l.speaker % 2 ? "text-accent" : "text-muted"}`}>{speakers[l.speaker]}</p>
              <p lang="fr" className={`mt-1 font-serif text-lg leading-snug ${hide}`}>
                {l.fr}
              </p>
              <p className={`mt-0.5 text-sm text-muted ${hide}`}>{l.en}</p>
            </div>
            <span className="h-10 w-10 shrink-0">
              <ListenButton paragraphs={[l.fr]} speaker={l.speaker} label={`Listen to line ${i + 1}`} />
            </span>
          </li>
        ))}
      </ol>
    </>
  );
}
