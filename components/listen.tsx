"use client";
// Listen buttons (Prompt 96): the device reads French aloud (lib/speech-player.ts). Each part renders
// nothing until a French voice is known, and nothing at all without one; its parent keeps the space
// (a fixed cell, slot or padding), so nothing moves when the buttons appear.
import { useEffect, useId, useMemo, useSyncExternalStore } from "react";
import { itemChunks, paragraphChunks, PAUSE } from "@/lib/speech";
import { speechPlayer } from "@/lib/speech-player";

const useSpeech = () => useSyncExternalStore(speechPlayer.subscribe, speechPlayer.get, speechPlayer.getServer);

const ring = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

/** Stops this button's playback when it leaves the page (client-side navigation, a new card). */
function useStopOnUnmount(id: string) {
  useEffect(() => () => {
    if (speechPlayer.get().playing === id) speechPlayer.stop();
  }, [id]);
}

function SpeakerIcon() {
  return (
    <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3.5 7.5h3l4-3.5v12l-4-3.5h-3z" fill="currentColor" stroke="none" />
      <path d="M13.5 7a4 4 0 0 1 0 6M15.8 4.8a7 7 0 0 1 0 10.4" />
    </svg>
  );
}

/**
 * A small speaker icon (40 × 40 px target) that reads `text` (a vocab entry, an example, a glossary
 * word, a card) or `paragraphs` (a reading paragraph). Muted grey, accent while playing.
 */
export function ListenButton({ text, paragraphs, label = "Listen", stopLabel = "Stop", lang, className = "", speaker }: { text?: string; paragraphs?: string[]; label?: string; stopLabel?: string; lang?: string; className?: string; speaker?: number }) {
  const id = useId();
  const { ready, playing } = useSpeech();
  const chunks = useMemo(() => (paragraphs ? paragraphChunks(paragraphs) : itemChunks(text ?? "")).map((c) => ({ ...c, speaker })), [text, paragraphs, speaker]);
  useStopOnUnmount(id);
  if (ready !== true || !chunks.length) return null;
  const on = playing === id;
  return (
    <button
      type="button"
      aria-label={on ? stopLabel : label}
      lang={lang}
      data-listen={on ? "playing" : "idle"}
      onClick={() => speechPlayer.toggle(id, chunks)}
      className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors ${on ? "bg-accent/10 text-accent" : "text-muted hover:text-foreground"} ${ring} ${className}`}
    >
      <SpeakerIcon />
    </button>
  );
}

/** "Écouter le texte": the whole reading text, paragraph by paragraph; a second tap stops it. */
export function ListenAllButton({ paragraphs }: { paragraphs: string[] }) {
  const id = useId();
  const { ready, playing } = useSpeech();
  const chunks = useMemo(() => paragraphChunks(paragraphs), [paragraphs]);
  useStopOnUnmount(id);
  if (ready !== true || !chunks.length) return null;
  const on = playing === id;
  return (
    <button
      type="button"
      lang="fr"
      data-listen={on ? "playing" : "idle"}
      onClick={() => speechPlayer.toggle(id, chunks)}
      className={`inline-flex min-h-10 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-sm font-medium transition-colors ${on ? "border-accent/40 bg-accent/10 text-accent" : "border-border bg-card text-foreground hover:border-accent/40 hover:text-accent"} ${ring}`}
    >
      <SpeakerIcon />
      {on ? "Arrêter" : "Écouter le texte"}
    </button>
  );
}

/**
 * The 🐢 Slow switch (about 0.7×), shared by every button and remembered on this device. Until a
 * French voice is known (and for good without one) it's invisible, unfocusable and hidden from
 * screen readers, but keeps its width, so a table column or a header row never changes size.
 */
export function SlowSwitch({ label = "Slow", lang }: { label?: string; lang?: string }) {
  const { ready, slow } = useSpeech();
  const shown = ready === true;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={slow}
      aria-hidden={!shown || undefined}
      tabIndex={shown ? undefined : -1}
      disabled={!shown}
      lang={lang}
      onClick={() => speechPlayer.setSlow(!slow)}
      className={`inline-flex min-h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2 text-xs font-medium normal-case tracking-normal transition-colors ${shown ? "" : "invisible"} ${slow ? "text-accent" : "text-muted hover:text-foreground"} ${ring}`}
    >
      <span aria-hidden="true">🐢</span>
      {label}
      <span aria-hidden="true" className={`relative ml-0.5 inline-block h-4 w-7 rounded-full transition-colors ${slow ? "bg-accent" : "bg-border"}`}>
        <span className={`absolute top-0.5 h-3 w-3 rounded-full bg-white shadow-sm transition-all ${slow ? "left-3.5" : "left-0.5"}`} />
      </span>
    </button>
  );
}

/** "Computer voice, may not be perfect." Shown in pronunciation lessons; its line is kept either way. */
export function VoiceNote() {
  const { ready } = useSpeech();
  return (
    <span className={`text-xs normal-case tracking-normal text-muted ${ready === true ? "" : "invisible"}`} data-testid="voice-note">
      Computer voice, may not be perfect.
    </span>
  );
}

/** "Play whole dialogue": every line in turn, each in its speaker's voice; a second tap stops it. */
export function PlayDialogueButton({ lines }: { lines: { speaker: number; fr: string }[] }) {
  const id = useId();
  const { ready, playing } = useSpeech();
  const chunks = useMemo(
    () => lines.flatMap((l) => paragraphChunks([l.fr]).map((c, i, all) => ({ ...c, speaker: l.speaker, pauseAfter: i === all.length - 1 ? PAUSE.variant : c.pauseAfter }))),
    [lines],
  );
  useStopOnUnmount(id);
  if (ready !== true || !chunks.length) return null;
  const on = playing === id;
  return (
    <button
      type="button"
      data-listen={on ? "playing" : "idle"}
      onClick={() => speechPlayer.toggle(id, chunks)}
      className={`inline-flex min-h-10 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-sm font-medium transition-colors ${on ? "border-accent/40 bg-accent/10 text-accent" : "border-border bg-card text-foreground hover:border-accent/40 hover:text-accent"} ${ring}`}
    >
      <SpeakerIcon />
      {on ? "Stop" : "Play whole dialogue"}
    </button>
  );
}
