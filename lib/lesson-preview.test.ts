// The public preview of paid lessons (Prompt 132): what lib/lesson-preview.ts keeps and leaves out,
// on a made-up lesson and on every real B1 to C2 lesson. Run: npm run test:seo
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { serialize } from "next-mdx-remote/serialize";
import remarkGfm from "remark-gfm";
import { getAllLessons, isFreeLesson, loadLessonPreview, readLessonSources } from "./lessons.ts";
import { previewSource, splitLessonBody } from "./lesson-preview.ts";

const BODY = [
  "By the end of this lesson you'll know things.",
  "",
  "## What you've learned",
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
  "",
  "## Second section",
  "",
  "Locked text.",
].join("\n");

describe("the preview", () => {
  test("keeps the intro, the recap and the first teaching section; drops vocab tables and the new-words section", () => {
    const { head, rest } = splitLessonBody(BODY);
    assert.ok(head.endsWith('<Example fr="Je pars." en="I leave." />\n'));
    assert.ok(rest.startsWith("## Second section"));
    const preview = previewSource(BODY);
    assert.ok(preview.startsWith("By the end of this lesson"));
    assert.ok(preview.includes("## What you've learned") && preview.includes("## First teaching section") && preview.includes("<Example"));
    assert.ok(!preview.includes("VocabTable") && !preview.includes("A few new words") && !preview.includes("Locked text"));
  });

  test("a body with no headings previews only its intro", () => {
    assert.deepEqual(splitLessonBody("Intro only."), { head: "Intro only.", rest: "" });
  });

  test("every paid lesson: a non-empty preview with no vocab table, and a locked rest with the En résumé and What's next", () => {
    const paid = readLessonSources().filter((s) => !["a1", "a2"].includes(s.folder) && !isFreeLesson({ id: String(s.data.id), level: s.folder }));
    assert.ok(paid.length > 200);
    for (const s of paid) {
      const { head, rest } = splitLessonBody(s.content);
      const preview = previewSource(s.content);
      assert.ok(preview.length > 0 && !preview.includes("<VocabTable"), String(s.data.id));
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
