"use client";
// A model dialogue: like components/dialogue-script.tsx, plus bold key moves (**…** in the French)
// and a switch that hides only the learner's own lines, to try them out loud. The lines and speaker
// names arrive as props from the server; nothing is stored.
import { useMemo, useState } from "react";
import { ListenButton, PlayDialogueButton, SlowSwitch } from "@/components/listen";

type Line = { speaker: number; fr: string; en: string };

const plain = (fr: string) => fr.replace(/\*\*/g, "");

export function ModelDialogue({ lines, speakers, ownSpeaker }: { lines: Line[]; speakers: string[]; ownSpeaker: number }) {
  const [hidden, setHidden] = useState(false);
  const spoken = useMemo(() => lines.map((l) => ({ speaker: l.speaker, fr: plain(l.fr) })), [lines]);
  return (
    <>
      <div className="mt-8 flex min-h-10 flex-wrap items-center justify-between gap-2">
        <PlayDialogueButton lines={spoken} />
        <div className="ml-auto flex items-center gap-2">
          <SlowSwitch />
          <button
            type="button"
            role="switch"
            aria-checked={hidden}
            onClick={() => setHidden((h) => !h)}
            className={`inline-flex min-h-10 items-center rounded-full border px-3.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${hidden ? "border-accent/40 bg-accent/10 text-accent" : "border-border bg-card hover:border-accent/40"}`}
          >
            Hide your lines
          </button>
        </div>
      </div>
      <ol aria-label="Dialogue" className="mt-4 space-y-3" data-testid="model-dialogue">
        {lines.map((l, i) => {
          const hide = hidden && l.speaker === ownSpeaker ? "invisible" : "";
          return (
            <li key={i} className="flex items-start gap-3 rounded-2xl border border-border bg-card px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className={`text-xs font-semibold uppercase tracking-wide ${l.speaker === ownSpeaker ? "text-accent" : "text-muted"}`}>{speakers[l.speaker]}</p>
                <p lang="fr" className={`mt-1 font-serif text-lg leading-snug ${hide}`}>
                  {l.fr.split("**").map((part, n) => (n % 2 ? <strong key={n}>{part}</strong> : part))}
                </p>
                <p className={`mt-0.5 text-sm text-muted ${hide}`}>{l.en}</p>
              </div>
              <span className="h-10 w-10 shrink-0">
                <ListenButton paragraphs={[plain(l.fr)]} speaker={l.speaker} label={`Listen to line ${i + 1}`} />
              </span>
            </li>
          );
        })}
      </ol>
    </>
  );
}
