// The proxy's 404 decision (lib/known-paths.ts) and its generated list. Part of npm run test:content.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { knownPaths, knownPathsProblem, knownPathsText } from "../scripts/build-known-paths.ts";
import { isUnknownPath, type KnownPaths } from "./known-paths.ts";

const K: KnownPaths = { levels: ["a1", "b1"], lessons: { a1: ["greetings"], b1: ["subjunctive"] }, readings: { a1: ["peux-tu"], b1: [] }, mistakes: ["which-time"], dialogues: { a1: ["the-seat"], b1: [] }, verbs: ["etre"] };

test("existing pages, the routes' own pages and other paths are left alone", () => {
  for (const p of ["/", "/lessons", "/lessons/", "/lessons/a1", "/lessons/a1/greetings", "/lessons/a1/greetings/", "/lessons/b1/subjunctive", "/reading", "/reading/a1/peux-tu", "/conjugation", "/conjugation/etre", "/tenses", "/tenses/", "/pricing", "/lessons/a1/greetings/extra", "/mistakes", "/mistakes/which-time", "/dialogues", "/dialogues/a1", "/dialogues/b1", "/dialogues/a1/the-seat", "/reading/a1", "/api/founder-offer", "/_next/static/x.js"]) {
    assert.equal(isUnknownPath(p, K), false, p);
  }
});

test("public conjugation files are never judged as verbs", () => {
  for (const p of ["/conjugation/index.json", "/conjugation/verbs/etre.json", "/conjugation/verbs/not-a-verb.json"]) assert.equal(isUnknownPath(p, K), false, p);
});

test("unknown levels, lessons, texts and verbs are unknown, whatever the spelling", () => {
  for (const p of ["/lessons/zz", "/lessons/A1", "/lessons/a1/nope", "/lessons/b1/greetings", "/lessons/zz/greetings", "/reading/a1/nope", "/reading/b1/peux-tu", "/reading/zz/x", "/conjugation/nope", "/conjugation/Etre", "/conjugation/index", "/conjugation/etre.json", "/tenses/present", "/mistakes/nope", "/mistakes/constructor", "/dialogues/zz", "/dialogues/a1/nope", "/dialogues/b1/the-seat", "/dialogues/a1/__none__", "/tenses/x/y"]) {
    assert.equal(isUnknownPath(p, K), true, p);
  }
});

test("prototype keys don't read Object.prototype", () => {
  for (const p of ["/lessons/constructor", "/lessons/constructor/x", "/lessons/__proto__/x", "/reading/toString/x", "/reading/hasOwnProperty/x", "/conjugation/constructor"]) {
    assert.equal(isUnknownPath(p, K), true, p);
  }
});

test("the committed list matches the content and lists every level, lesson, text and verb", () => {
  assert.equal(knownPathsProblem(), null);
  const k = knownPaths();
  assert.deepEqual(k.levels, ["a1", "a2", "b1", "b2", "c1", "c2"]);
  const count = (r: Record<string, string[]>) => Object.values(r).reduce((n, l) => n + l.length, 0);
  const lessonFiles = fs.readdirSync(path.join(process.cwd(), "content", "lessons"), { recursive: true }).filter((f) => String(f).endsWith(".mdx")).length;
  assert.equal(count(k.lessons), lessonFiles);
  assert.equal(count(k.readings), 110);
  const files = (dir: string) => fs.existsSync(dir) ? fs.readdirSync(dir, { recursive: true }).filter((f) => String(f).endsWith(".mdx")).length : 0;
  assert.equal(k.mistakes.length, files(path.join(process.cwd(), "content", "mistakes")));
  assert.equal(count(k.dialogues), files(path.join(process.cwd(), "content", "dialogues")));
  assert.equal(k.verbs.length, 100);
  assert.equal(knownPathsText(k), knownPathsText());
});
