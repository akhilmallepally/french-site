// The public preview of paid lessons: what lib/lesson-preview.ts keeps and leaves out,
// on a made-up lesson and on every real B1 to C2 lesson. Run: npm run test:seo
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { serialize } from "next-mdx-remote/serialize";
import remarkGfm from "remark-gfm";
import { getAllLessons, isFreeLesson, loadLessonPreview, readLessonSources } from "./lessons.ts";
import { previewSource, splitLessonBody, upcomingSectionHeadings } from "./lesson-preview.ts";

const BODY = [
  "By the end of this lesson you'll know things.",
  "",
  "## What you already know",
  "",
  "A recap.",
  "",
  "## A few new words",
  "",
  "<VocabTable />",
  "",
  "## First teaching section",
  "",
  "<VocabTable group=\"one\" />",
  "",
  "A rule.",
  "",
  '<Example fr="Je pars." en="I leave." />',
  '<Example fr="Tu pars." en="You leave." />',
  "",
  "Rest of the first section.",
  "",
  "## Second section",
  "",
  "Locked text.",
  "",
  "## Third section",
  "",
  "More locked text.",
  "",
  "## The whole list",
  "",
  "- Summary item",
  "",
  "## En français",
  "",
  "- Dialogue line",
  "",
  "## En résumé",
  "",
  "Recap in French.",
  "",
  "## What's next",
  "",
  "Next lesson.",
].join("\n");

const NO_EXAMPLE_BODY = [
  "By the end of this lesson you'll know more.",
  "",
  "## What you've learned",
  "",
  "Old recap.",
  "",
  "## Forming it",
  "",
  "<VocabTable />",
  "",
  "First paragraph of forming it.",
  "",
  "Second paragraph should stay locked.",
  "",
  "## Using it",
  "",
  "More locked text.",
].join("\n");

describe("the preview", () => {
  test("keeps the objective and full first teaching section; drops recaps, vocab tables, and further sections", () => {
    const { head, rest } = splitLessonBody(BODY);
    assert.ok(head.includes("Rest of the first section.") && head.includes('<Example fr="Tu pars." en="You leave." />'));
    assert.ok(rest.startsWith("## Second section"));

    const preview = previewSource(BODY);
    assert.ok(preview.startsWith("By the end of this lesson"));
    assert.ok(
      preview.includes("## First teaching section") &&
        preview.includes("A rule.") &&
        preview.includes('<Example fr="Je pars." en="I leave." />') &&
        preview.includes('<Example fr="Tu pars." en="You leave." />') &&
        preview.includes("Rest of the first section."),
    );
    assert.ok(!preview.includes("What you already know") && !preview.includes("A recap."));
    assert.ok(!preview.includes("VocabTable") && !preview.includes("A few new words"));
    assert.ok(!preview.includes("Locked text."));
  });

  test("keeps all paragraphs in the first teaching section when it has no Example", () => {
    const { head, rest } = splitLessonBody(NO_EXAMPLE_BODY);
    assert.ok(head.includes("First paragraph of forming it.") && head.includes("Second paragraph should stay locked."));
    assert.ok(rest.startsWith("## Using it"));
    const preview = previewSource(NO_EXAMPLE_BODY);
    assert.ok(preview.includes("## Forming it") && preview.includes("First paragraph of forming it.") && preview.includes("Second paragraph should stay locked."));
    assert.ok(!preview.includes("What you've learned") && !preview.includes("Old recap."));
    assert.ok(!preview.includes("More locked text."));
  });

  test("upcomingSectionHeadings lists up to 3 non-boilerplate headings after the previewed section", () => {
    assert.deepEqual(upcomingSectionHeadings(BODY), ["Second section", "Third section"]);
    assert.deepEqual(upcomingSectionHeadings(NO_EXAMPLE_BODY), ["Using it"]);
  });

  test("a body with no headings previews only its intro", () => {
    assert.deepEqual(splitLessonBody("Intro only."), { head: "Intro only.", rest: "" });
  });

  test("every paid lesson: a non-empty preview without recaps or vocab tables, 2-3 upcoming headings, and a locked rest", () => {
    const paid = readLessonSources().filter((s) => !["a1", "a2"].includes(s.folder) && !isFreeLesson({ id: String(s.data.id), level: s.folder }));
    assert.ok(paid.length > 200);
    for (const s of paid) {
      const { head, rest } = splitLessonBody(s.content);
      const preview = previewSource(s.content);
      const upcoming = upcomingSectionHeadings(s.content);
      assert.ok(preview.length > 0 && !preview.includes("<VocabTable"), String(s.data.id));
      assert.ok(!/^## (What you already know|What you've learned|A few new words)\s*$/m.test(preview), `${s.data.id}: recap or vocab section leaked into preview`);
      assert.ok(upcoming.length >= 2 && upcoming.length <= 3, `${s.data.id}: expected 2-3 upcoming headings, got ${upcoming.length}`);
      assert.ok(head.length + rest.length > 0 && rest.includes("## What's next"), `${s.data.id}: the locked part ends the lesson`);
      if (s.content.includes("## En résumé")) assert.ok(rest.includes("## En résumé"), `${s.data.id}: En résumé is locked`);
    }
  });

  test("every lesson compiles as MDX, and so do each paid lesson's preview and its two parts", async () => {
    // A JSX attribute can't hold \" (Prompt 132 found two): the page then fails at request time.
    const failures: string[] = [];
    for (const s of readLessonSources()) {
      const parts: [string, string][] = [["lesson", s.content]];
      if (!["a1", "a2"].includes(s.folder)) {
        const { head, rest } = splitLessonBody(s.content);
        parts.push(["preview", previewSource(s.content)], ["head", head], ["rest", rest]);
      }
      for (const [name, source] of parts) {
        try {
          await serialize(source, { mdxOptions: { remarkPlugins: [remarkGfm] } });
        } catch (e) {
          failures.push(`${s.folder}/${s.slug} ${name}: ${String((e as Error).message).slice(0, 100)}`);
        }
      }
    }
    assert.deepEqual(failures, []);
  });

  test("loadLessonPreview returns the preview's MDX only: no vocab, no exercises", () => {
    const meta = getAllLessons().find((l) => l.level === "B1" && !isFreeLesson(l))!;
    const preview = loadLessonPreview(meta);
    assert.deepEqual(Object.keys(preview).sort(), ["body", "id", "kind"]);
    assert.equal(preview.kind, "lesson-preview");
  });
});
