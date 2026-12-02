"use client";
// The accent buttons under the conjugation answer boxes. A tap inserts the letter at the cursor of the
// box last focused, replacing any selection, and puts the cursor after it. The buttons never take the
// focus (pointerdown is cancelled), so a phone's keyboard stays open and a typist keeps typing.
import type { RefObject } from "react";

export const ACCENTS = ["é", "è", "ê", "ë", "à", "â", "ç", "î", "ï", "ô", "û", "ù", "œ"] as const;

/** The text with `ch` put in place of [start, end), and where the cursor goes. */
export function insertAt(value: string, start: number | null, end: number | null, ch: string): { value: string; caret: number } {
  const s = Math.min(start ?? value.length, value.length);
  const e = Math.max(s, Math.min(end ?? s, value.length));
  return { value: value.slice(0, s) + ch + value.slice(e), caret: s + ch.length };
}

/**
 * `target` holds the box last focused (or null: the buttons are disabled-looking but still focusable
 * by keyboard). `onInsert` sets the box's new value; the caret is placed after React renders it.
 */
export function AccentButtons({ target, onInsert, disabled = false }: { target: RefObject<HTMLInputElement | null>; onInsert: (input: HTMLInputElement, value: string) => void; disabled?: boolean }) {
  const insert = (ch: string) => {
    const input = target.current;
    if (!input || input.disabled || input.readOnly) return;
    const next = insertAt(input.value, input.selectionStart, input.selectionEnd, ch);
    onInsert(input, next.value);
    // After React has written the new value: focus the box and put the caret after the letter.
    requestAnimationFrame(() => {
      input.focus();
      input.setSelectionRange(next.caret, next.caret);
    });
  };
  return (
    <div role="group" aria-label="Accented letters" className="mt-3 flex flex-wrap gap-1.5" data-testid="accent-buttons">
      {ACCENTS.map((ch) => (
        <button
          key={ch}
          type="button"
          lang="fr"
          disabled={disabled}
          aria-label={`Insert ${ch}`}
          onPointerDown={(e) => e.preventDefault()}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => insert(ch)}
          className="inline-flex h-10 min-w-10 items-center justify-center rounded-lg border border-border bg-background px-2 font-serif text-lg transition hover:border-accent/40 hover:text-accent disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {ch}
        </button>
      ))}
    </div>
  );
}
