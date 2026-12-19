// One step of a plan day is written as "20 min: Read [the phrasebook](/tcf/speaking/tache-2/phrasebook) aloud."
// (content/tcf/plan-days.mdx). This turns it into the minutes and the text, with the links split out.
export type PlanPart = string | { text: string; href: string };
export type PlanStep = { minutes: number; parts: PlanPart[] };
export type PlanDayView = { day: number; title: string; steps: PlanStep[] };

const STEP = /^(\d+) min: ([\s\S]+)$/;
const LINK = /\[([^\]]+)\]\(([^)\s]+)\)/g;

/** Null when the text isn't in that form. */
export function parseStep(raw: string): PlanStep | null {
  const m = STEP.exec(raw);
  if (!m) return null;
  const parts: PlanPart[] = [];
  let last = 0;
  for (const link of m[2].matchAll(LINK)) {
    if (link.index > last) parts.push(m[2].slice(last, link.index));
    parts.push({ text: link[1], href: link[2] });
    last = link.index + link[0].length;
  }
  if (last < m[2].length) parts.push(m[2].slice(last));
  return { minutes: Number(m[1]), parts };
}

export const stepLinks = (raw: string): string[] => (parseStep(raw)?.parts ?? []).flatMap((p) => (typeof p === "string" ? [] : [p.href]));

/** What a day looks like to the page: a step that doesn't parse is a bug the tests catch, so it throws. */
export function toDayView(d: { day: number; title: string; tasks: string[] }): PlanDayView {
  return {
    day: d.day,
    title: d.title,
    steps: d.tasks.map((t) => {
      const step = parseStep(t);
      if (!step) throw new Error(`Plan day ${d.day}: a step must look like "20 min: text" (got ${JSON.stringify(t.slice(0, 40))})`);
      return step;
    }),
  };
}
