// The placement test's questions (lib/placement-questions.ts), checked by validate:content (Prompt 97):
// - ids: unique, in the form placement-<level>-q001, matching their level, and stable: every id in
//   scripts/placement-published-ids.json must still exist with the same level, and every question's
//   id must be listed there (add new ids to that file; never rename or remove one).
// - answers: a multiple-choice question has 2 to 5 distinct options and exactly one answer, which is
//   one of them; a fill-in has one ___ gap and distinct answers (not variants that differ only in
//   accents, capitals or punctuation, which the checker normalizes).
// - levels: every level from A1 to C1 has the same number of questions, and they come in level order.
// - text: an English instruction and a French prompt for each; no question is repeated.
import fs from "node:fs";
import path from "node:path";
import { normalizeAnswer, stripAccents } from "../lib/check-answer.ts";
import { PLACEMENT_LEVELS, type PlacementQuestion } from "../lib/placement-questions.ts";

export const PLACEMENT_PUBLISHED_FILE = path.join(process.cwd(), "scripts", "placement-published-ids.json");
const ID = /^placement-(a1|a2|b1|b2|c1)-q\d{3}$/;

export function validatePlacement(questions: readonly PlacementQuestion[], published: Record<string, string>): string[] {
  const errors: string[] = [];
  const seen = new Set<string>();
  const prompts = new Set<string>();
  let lastLevel = 0;
  for (const [i, q] of questions.entries()) {
    const where = `placement question ${i + 1} (${q.id})`;
    if (seen.has(q.id)) errors.push(`${where}: duplicate id`);
    seen.add(q.id);
    const m = ID.exec(q.id);
    if (!m) errors.push(`${where}: id must look like placement-<level>-q001`);
    else if (m[1].toUpperCase() !== q.level) errors.push(`${where}: id says ${m[1].toUpperCase()} but the level is ${q.level}`);
    const level = PLACEMENT_LEVELS.indexOf(q.level);
    if (level < 0) errors.push(`${where}: unknown level "${q.level}"`);
    else if (level < lastLevel) errors.push(`${where}: questions must go from A1 to C1 in order`);
    else lastLevel = level;
    if (!q.instruction?.trim()) errors.push(`${where}: "instruction" is missing`);
    if (!q.prompt?.trim()) errors.push(`${where}: "prompt" is missing`);
    if (prompts.has(normalizeAnswer(q.prompt ?? ""))) errors.push(`${where}: the same prompt is used twice`);
    prompts.add(normalizeAnswer(q.prompt ?? ""));
    if (!(q.prompt ?? "").includes("___")) errors.push(`${where}: the prompt must mark the gap with ___`);
    else if (q.prompt.split("___").length !== 2) errors.push(`${where}: the prompt must have exactly one ___ gap`);
    if (!Array.isArray(q.answers) || q.answers.length === 0 || q.answers.some((a) => typeof a !== "string" || !a.trim())) {
      errors.push(`${where}: "answers" must be a non-empty list of non-empty strings`);
      continue;
    }
    if (q.type === "multiple-choice") {
      const options = q.options ?? [];
      if (options.length < 2 || options.length > 5) errors.push(`${where}: multiple-choice needs 2 to 5 options`);
      if (new Set(options).size !== options.length) errors.push(`${where}: options repeat`);
      if (q.answers.length !== 1) errors.push(`${where}: multiple-choice needs exactly one answer`);
      for (const a of q.answers) if (!options.includes(a)) errors.push(`${where}: answer "${a}" is not one of the options`);
    } else if (q.type === "fill-in") {
      if (q.options) errors.push(`${where}: "options" is only allowed on multiple-choice`);
      const bare = q.answers.map((a) => stripAccents(normalizeAnswer(a)));
      if (new Set(bare).size !== bare.length) errors.push(`${where}: answers repeat (or differ only in accents, capitals or punctuation)`);
    } else errors.push(`${where}: type must be multiple-choice or fill-in`);
  }

  const counts = PLACEMENT_LEVELS.map((l) => questions.filter((q) => q.level === l).length);
  if (new Set(counts).size !== 1 || counts[0] === 0) {
    errors.push(`placement: levels aren't covered evenly (${PLACEMENT_LEVELS.map((l, i) => `${l} ${counts[i]}`).join(", ")})`);
  }

  for (const [id, level] of Object.entries(published)) {
    const q = questions.find((x) => x.id === id);
    if (!q) errors.push(`placement: published id ${id} no longer exists (ids are permanent)`);
    else if (q.level !== level) errors.push(`placement: published id ${id} moved from ${level} to ${q.level}`);
  }
  for (const q of questions) if (!(q.id in published)) errors.push(`placement: ${q.id} is not in scripts/placement-published-ids.json (add it there)`);
  return errors;
}

export function readPublishedPlacementIds(file = PLACEMENT_PUBLISHED_FILE): Record<string, string> {
  return JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, string>;
}
