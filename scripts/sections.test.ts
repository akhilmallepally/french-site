// The "common mistakes" and "dialogues" loaders and validators (npm run test:sections).
// Dialogue rules are proved on scripts/fixtures/dialogues; mistake rules on the site's pages.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, test } from "node:test";
import {
  dialogueWordCount,
  listDialogues,
  loadDialogueFull,
  loadDialoguePreview,
  parseDialogue,
  PREVIEW_LINES,
  readDialogueSources,
  type DialogueAccess,
  type DialogueSource,
} from "../lib/dialogues.ts";
import { MAX_DESCRIPTION, MAX_SEO_TITLE, MIN_TEACHING_WORDS, parseMistake, readMistakeSources, type MistakeSource } from "../lib/mistakes.ts";
import { sectionIds, validateSections } from "./validate-sections.ts";

const root = process.cwd();
const FIXTURE = path.join(root, "scripts", "fixtures", "dialogues");
const MISTAKES = path.join(root, "content", "mistakes");

describe("common mistakes", () => {
  const sources = readMistakeSources();
  const errorsFor = (change: (s: MistakeSource) => void) => {
    const copy = structuredClone(sources[0]);
    change(copy);
    return parseMistake(copy).errors.join("; ");
  };

  test("every page on the site parses, with its floor, examples, self-check and SEO lengths", () => {
    assert.ok(sources.length >= 10);
    for (const src of sources) {
      const { mistake, errors } = parseMistake(src);
      assert.deepEqual(errors, [], src.file);
      assert.ok(mistake!.words >= MIN_TEACHING_WORDS, src.file);
      assert.ok(mistake!.seoTitle.length <= MAX_SEO_TITLE, `${src.file}: ${mistake!.seoTitle}`);
      assert.ok(mistake!.description.length <= MAX_DESCRIPTION, src.file);
    }
  });

  test("a thin, mis-shaped or linked page is rejected", () => {
    assert.match(errorsFor((s) => (s.content = "## Why it happens\n\nShort.\n\n## The rule\n\nShort.\n\n## Near misses\n\nShort.")), /floor is 400/);
    assert.match(errorsFor((s) => (s.content = s.content.replace("## Near misses", "## Other"))), /headings/);
    assert.match(errorsFor((s) => (s.content += "\n[a link](/pricing)")), /plain Markdown/);
    assert.match(errorsFor((s) => (s.data.examples = (s.data.examples as unknown[]).slice(0, 2))), /examples/);
    assert.match(errorsFor((s) => (s.data.exercises = (s.data.exercises as unknown[]).slice(0, 2))), /self-check/);
    assert.match(errorsFor((s) => (s.data.id = "something-else")), /"id"/);
  });
});

describe("dialogues", () => {
  const sources = readDialogueSources(FIXTURE);
  const errorsFor = (change: (s: DialogueSource) => void) => {
    const copy = structuredClone(sources[0]);
    change(copy);
    return parseDialogue(copy).errors.join("; ");
  };

  test("the fixtures parse; the listing carries no lines, vocab or questions", () => {
    const metas = listDialogues(FIXTURE);
    assert.deepEqual(metas.map((m) => [m.order, m.access, m.exchanges]), [[1, "free", 12], [4, "premium", 12]]);
    for (const m of metas) for (const key of ["lines", "vocab", "questions"]) assert.ok(!(key in m), key);
  });

  test("access follows the order, and length, speakers and body are checked", () => {
    assert.match(errorsFor((s) => (s.data.access = "premium")), /must be "free"/);
    assert.match(errorsFor((s) => (s.data.lines = (s.data.lines as unknown[]).slice(0, 10))), /exchanges/);
    assert.match(errorsFor((s) => (s.data.speakers = ["Zia", "Oren", "Nobody"])), /has no line/);
    assert.match(errorsFor((s) => (s.data.exercises = [])), /questions/);
    assert.match(errorsFor((s) => (s.content = "Extra text")), /body must be empty/);
  });

  test("the full text needs a grant; the preview is the first lines only", () => {
    const [free, premium] = listDialogues(FIXTURE);
    assert.throws(() => loadDialogueFull(undefined as unknown as DialogueAccess, FIXTURE), /DialogueAccess/);
    const full = loadDialogueFull({ grant: "dialogue-access", dialogueId: free.id }, FIXTURE);
    assert.equal(full.lines.length, 24);
    assert.ok(dialogueWordCount(full.lines) > 100);
    const preview = loadDialoguePreview(premium, FIXTURE);
    assert.equal(preview.lines.length, PREVIEW_LINES);
    for (const key of ["vocab", "questions"]) assert.ok(!(key in preview), key);
  });
});

describe("site-wide checks", () => {
  const lessonIds = new Set(["a1-etre-present", ...readMistakeSources().flatMap((s) => (s.data.lesson ? [String(s.data.lesson)] : []))]);

  test("unknown lesson ids, duplicate ids and removed published ids are reported", () => {
    assert.deepEqual(validateSections(MISTAKES, FIXTURE, { lessonIds }).errors, []);
    assert.match(validateSections(MISTAKES, null, { lessonIds: new Set() }).errors.join("\n"), /unknown lesson/);
    const { mistakes } = validateSections(MISTAKES, null, { lessonIds });
    assert.match(validateSections(MISTAKES, null, { lessonIds, itemIds: new Set([mistakes[0].exercises[0].id]) }).errors.join("\n"), /duplicate id/);
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "sections-")), "published.json");
    const ids = sectionIds(mistakes, []);
    fs.writeFileSync(file, JSON.stringify({ pages: [...ids.pages, "mistake-removed"], items: ids.items }));
    assert.match(validateSections(MISTAKES, null, { lessonIds, publishedFile: file }).errors.join("\n"), /no longer exist/);
  });
});

/** Source files of the app (no tests). */
function sourceFiles(dir: string): string[] {
  return fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((e) => {
    const rel = `${dir}/${e.name}`;
    if (e.isDirectory()) return sourceFiles(rel);
    return /\.tsx?$/.test(e.name) && !/\.test\.ts$/.test(e.name) ? [rel] : [];
  });
}
const read = (file: string) => fs.readFileSync(path.join(root, file), "utf8");

describe("wiring", () => {
  const files = ["app", "components", "lib"].flatMap(sourceFiles);

  test("only the gate makes a DialogueAccess, and only dialogue-access loads the full text", () => {
    assert.deepEqual(files.filter((f) => read(f).includes('grant: "dialogue-access",')).filter((f) => f !== "lib/dialogues.ts"), ["lib/dialogue-gate.ts"]);
    assert.deepEqual(files.filter((f) => /\bloadDialogueFull\(/.test(read(f)) && f !== "lib/dialogues.ts"), ["lib/dialogue-access.ts"]);
  });

  test("neither section saves scores: every ExercisePlayer there has record={false}", () => {
    for (const file of ["components/dialogue-body.tsx", "app/mistakes/[slug]/page.tsx"]) {
      const players = read(file).match(/<ExercisePlayer\b[^>]*>/g) ?? [];
      assert.ok(players.length > 0, file);
      for (const p of players) assert.ok(p.includes("record={false}"), `${file}: ${p}`);
    }
  });

  test("the More menu, desktop and mobile, links to common mistakes (dialogues: dialogue-offer.test.ts)", () => {
    assert.equal(read("components/site-nav.tsx").split(`href: "/mistakes"`).length - 1, 2);
  });
});
