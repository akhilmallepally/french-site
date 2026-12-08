// The public preview of a paid lesson (Prompt 132): the intro, any recap section ("What you already
// know", "What you've learned"), then the first teaching section with its examples. Vocab tables and
// "A few new words" sections are left out; everything from the next section on stays locked.
// Pure, with no imports, so lib/lessons.ts, the lesson page and scripts/test-gating.mjs share it.

const HEADING = /^## /;
/** Recap sections: part of the intro, not the first teaching section. */
const RECAP = /^## (What you already know|What you've learned)\s*$/;
/** A section that only introduces vocab: locked with the vocab tables. */
const VOCAB_SECTION = /^## A few new words\s*$/;
const VOCAB_TABLE = /^\s*<VocabTable\b[^>]*\/>\s*$/;

/**
 * The body split where the locked part starts: `head` is everything up to the end of the first
 * teaching section, `rest` the rest. With no teaching section, `head` is only the intro.
 */
export function splitLessonBody(body: string): { head: string; rest: string } {
  const lines = body.split(/\r?\n/);
  const headings = lines.flatMap((l, i) => (HEADING.test(l) ? [i] : []));
  const first = headings.findIndex((i) => !RECAP.test(lines[i]) && !VOCAB_SECTION.test(lines[i]));
  const end = first < 0 ? (headings[0] ?? lines.length) : (headings[first + 1] ?? lines.length);
  return { head: lines.slice(0, end).join("\n"), rest: lines.slice(end).join("\n") };
}

/** The preview's MDX: the head without vocab tables or "A few new words" sections. */
export function previewSource(body: string): string {
  const out: string[] = [];
  let skipping = false;
  for (const line of splitLessonBody(body).head.split("\n")) {
    if (HEADING.test(line)) skipping = VOCAB_SECTION.test(line);
    if (!skipping && !VOCAB_TABLE.test(line)) out.push(line);
  }
  return out.join("\n").trim();
}

/** The CSS class around the locked part of a paid lesson, named in its structured data (hasPart). */
export const LOCKED_CLASS = "lesson-locked";
