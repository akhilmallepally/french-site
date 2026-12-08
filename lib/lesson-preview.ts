// The public preview of a paid lesson: the objective ("By the end of this lesson…") and the
// start of the first teaching section up to and including its first <Example /> (or its first
// paragraph/table when the first teaching section has no <Example />). Recap sections ("What you
// already know", "What you've learned"), "A few new words", vocab tables, the rest of the first
// teaching section and all further sections stay locked.
// Pure, with no imports, so lib/lessons.ts, the lesson page and scripts/test-gating.mjs share it.

const HEADING = /^## /;
/** Recap sections: left out of the preview (locked with the rest). */
const RECAP = /^## (What you already know|What you've learned)\s*$/;
/** A section that only introduces vocab: locked with the vocab tables. */
const VOCAB_SECTION = /^## A few new words\s*$/;
const VOCAB_TABLE = /^\s*<VocabTable\b[^>]*\/>\s*$/;
const EXAMPLE = /^\s*<Example\b/;
/** Boilerplate sections excluded when summarizing the rest of a lesson in the paywall copy. */
const BOILERPLATE_HEADING =
  /^## (What you already know|What you've learned|A few new words|The whole list|En français|En résumé|What's next|Source text(?::.*)?)\s*$/;

/**
 * The body split where the locked part starts: `head` ends right after the first <Example /> of
 * the first teaching section (or its first non-vocab block if it has no <Example />), and `rest`
 * is everything after. With no teaching section, `head` is only the intro.
 */
export function splitLessonBody(body: string): { head: string; rest: string } {
  const lines = body.split(/\r?\n/);
  const headings = lines.flatMap((l, i) => (HEADING.test(l) ? [i] : []));
  const first = headings.findIndex((i) => !RECAP.test(lines[i]) && !VOCAB_SECTION.test(lines[i]));
  if (first < 0) {
    const end = headings[0] ?? lines.length;
    return { head: lines.slice(0, end).join("\n"), rest: lines.slice(end).join("\n") };
  }

  const secStart = headings[first];
  const secEnd = headings[first + 1] ?? lines.length;
  let cut = -1;
  for (let i = secStart + 1; i < secEnd; i++) {
    if (EXAMPLE.test(lines[i])) {
      cut = i + 1;
      break;
    }
  }
  if (cut < 0) {
    let i = secStart + 1;
    while (i < secEnd && (!lines[i].trim() || VOCAB_TABLE.test(lines[i]))) i++;
    while (i < secEnd && lines[i].trim() && !VOCAB_TABLE.test(lines[i])) i++;
    cut = i;
  }
  return { head: lines.slice(0, cut).join("\n"), rest: lines.slice(cut).join("\n") };
}

/** The preview's MDX: the objective and start of the first teaching section, without recaps or vocab tables. */
export function previewSource(body: string): string {
  const out: string[] = [];
  let skipping = false;
  for (const line of splitLessonBody(body).head.split("\n")) {
    if (HEADING.test(line)) skipping = RECAP.test(line) || VOCAB_SECTION.test(line);
    if (!skipping && !VOCAB_TABLE.test(line)) out.push(line);
  }
  return out.join("\n").trim();
}

/** Headings of the next up to 3 non-boilerplate teaching sections immediately after the previewed section. */
export function upcomingSectionHeadings(body: string, limit = 3): string[] {
  const lines = body.split(/\r?\n/);
  const headings = lines.flatMap((l, i) => (HEADING.test(l) ? [i] : []));
  const first = headings.findIndex((i) => !RECAP.test(lines[i]) && !VOCAB_SECTION.test(lines[i]));
  if (first < 0) return [];
  return headings
    .slice(first + 1)
    .map((i) => lines[i])
    .filter((h) => !BOILERPLATE_HEADING.test(h))
    .map((h) => h.replace(HEADING, "").trim())
    .slice(0, limit);
}

/** The CSS class around the locked part of a paid lesson, named in its structured data (hasPart). */
export const LOCKED_CLASS = "lesson-locked";
