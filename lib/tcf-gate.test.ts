import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import matter from "gray-matter";
import { isUnknownPath, type KnownPaths } from "./known-paths.ts";
import { decideTcfAccess, type TcfGateDeps, type TcfTarget } from "./tcf-gate.ts";
import { loadTcfFree, loadTcfFull, loadTcfPreview, parseTcf, TCF_ALL, TCF_HUB, TCF_LAUNCHED, tcfPaths, tcfVisible } from "./tcf.ts";
import { tcfIdProblems, tcfIds } from "../scripts/build-tcf-ids.ts";

const premium: TcfTarget = { id: TCF_ALL, access: "premium" };
const deps = (user: boolean, state: "yes" | "no" | "unknown" | "throws"): TcfGateDeps => ({
  currentUser: async () => (user ? { id: "u1" } : null),
  entitlement: async () => {
    if (state === "throws") throw new Error("database down");
    return state;
  },
});

test("a free item is granted without reading the session, for that item only", async () => {
  const never = async (): Promise<never> => assert.fail("must not be called");
  const result = await decideTcfAccess({ id: "tcf-t2-scenario-001", access: "free" }, { currentUser: never, entitlement: never });
  assert.deepEqual(result, { status: "granted", access: { grant: "tcf-access", scope: "tcf-t2-scenario-001" } });
  assert.equal((await decideTcfAccess({ id: TCF_ALL, access: "free" }, { currentUser: never, entitlement: never })).status, "unknown");
});

test("paid content is granted only on a definite yes", async () => {
  assert.deepEqual(await decideTcfAccess(premium, deps(true, "yes")), { status: "granted", access: { grant: "tcf-access", scope: TCF_ALL } });
  assert.deepEqual(await decideTcfAccess(premium, deps(false, "yes")), { status: "signed-out" });
  assert.deepEqual(await decideTcfAccess(premium, deps(true, "no")), { status: "unpaid" });
  assert.deepEqual(await decideTcfAccess(premium, deps(true, "unknown")), { status: "unknown" });
  assert.deepEqual(await decideTcfAccess(premium, deps(true, "throws")), { status: "unknown" });
});

test("a malformed access value never grants", async () => {
  for (const access of ["Free", "", undefined]) {
    const target = { id: "tcf-t2-scenario-001", access } as unknown as TcfTarget;
    assert.deepEqual(await decideTcfAccess(target, deps(true, "yes")), { status: "unknown" });
  }
});

// The loader and the validator's rules, on a throwaway folder (no fixtures in content/tcf).
const dirs: string[] = [];
after(() => dirs.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));
function folder(files: Record<string, { type: string; items: object[] }>) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tcf-test-"));
  dirs.push(dir);
  for (const [name, data] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), matter.stringify("", data));
  return dir;
}

const pair = { fr: "Bonjour.", en: "Hello." };
const phrase = (n: number, access: string) => ({ id: `tcf-t2-phrase-${String(n).padStart(3, "0")}`, access, task: 2, level: "B2", category: "c", fr: `fr ${n}`, en: `en ${n}` });
const scenario = { id: "tcf-t2-scenario-001", access: "premium", task: 2, title: "t", register: "vous", role: "r", situation: pair, opening: pair, points: [pair, pair, pair] };

test("no content is valid", () => {
  assert.deepEqual(parseTcf(path.join(os.tmpdir(), "tcf-test-missing")).errors, []);
});

test("one valid item of every kind", () => {
  const line = { s: "examiner", ...pair };
  const { content, errors } = parseTcf(
    folder({
      "phrases.mdx": { type: "phrase", items: [phrase(1, "free")] },
      "templates.mdx": { type: "template", items: [{ id: "tcf-t3-template-001", access: "free", task: 3, level: "C1", title: "t", frames: [{ label: "Formal", text: "Bien que {1}.", en: "Although…", options: [["ce soit vrai"]] }] }] },
      "dialogues.mdx": { type: "dialogue", items: [{ id: "tcf-t2-dialogue-001", access: "premium", task: 2, slug: "a", title: "t", setting: "s", ref: scenario.id, lines: [line, line, line, line, line] }] },
      "scenarios.mdx": { type: "scenario", items: [scenario] },
      "prompts.mdx": { type: "prompt", items: [{ id: "tcf-t3-prompt-001", access: "free", task: 3, title: "t", prompt: pair, followUp: pair }] },
      "warmups.mdx": { type: "warmup", items: [{ id: "tcf-t2-warmup-001", access: "premium", task: 2, ref: scenario.id, exercise: { type: "error-correction", prompt: "p", answers: ["a"], explanation: "e" } }] },
      "checklist.mdx": { type: "checklist", items: [{ id: "tcf-t2-checklist-001", access: "free", task: 2, text: "x" }] },
      "plan.mdx": { type: "plan", items: [{ id: "tcf-plan-001", access: "premium", day: 1, title: "t", tasks: ["x"] }] },
    }),
  );
  assert.deepEqual(errors, []);
  for (const [kind, items] of Object.entries(content)) assert.equal(items.length, 1, kind);
  assert.equal(content.warmup[0].exercise.id, "tcf-t2-warmup-001");
});

test("bad ids, access, levels and fields are reported", () => {
  const { errors } = parseTcf(
    folder({
      "a.mdx": { type: "phrase", items: [phrase(1, "free"), phrase(1, "free"), phrase(2, "Free"), { ...phrase(3, "free"), level: "B1" }, { ...phrase(4, "free"), id: "tcf-t3-phrase-004" }, { ...phrase(5, "free"), en: "" }] },
      "b.mdx": { type: "scenario", items: [scenario] },
      "c.mdx": { type: "warmup", items: [{ id: "tcf-t2-warmup-001", access: "free", task: 2, ref: scenario.id, exercise: { type: "translate", prompt: "p", answers: ["a"], explanation: "e" } }] },
      "d.mdx": { type: "nothing", items: [] },
    }),
  );
  for (const expected of [/duplicate id "tcf-t2-phrase-001"/, /"access" must be/, /"level" must be/, /matching its task/, /"en" is missing/, /access must be "premium"/, /"type" must be/]) {
    assert.ok(errors.some((e) => expected.test(e)), `${expected} in ${errors.join(" / ")}`);
  }
  assert.equal(errors.length, 7);
});

test("paid text needs the whole-section grant; the preview is short", () => {
  const dir = folder({ "phrases.mdx": { type: "phrase", items: [phrase(1, "free"), ...[2, 3, 4, 5, 6, 7, 8, 9].map((n) => phrase(n, "premium"))] } });
  assert.deepEqual(loadTcfFree("phrase", dir).map((p) => p.fr), ["fr 1"]);
  assert.deepEqual(loadTcfPreview(dir).phrase.map((p) => p.fr), [2, 3, 4, 5, 6, 7].map((n) => `fr ${n}`));
  assert.equal(loadTcfFull({ grant: "tcf-access", scope: TCF_ALL }, "phrase", dir).length, 9);
  assert.deepEqual(loadTcfFull({ grant: "tcf-access", scope: "tcf-t2-phrase-001" }, "phrase", dir).map((p) => p.fr), ["fr 1"]);
  assert.throws(() => loadTcfFull({} as never, "phrase", dir), /needs a TcfAccess/);
});

const known = (tcf: string[]): KnownPaths => ({ levels: [], lessons: {}, readings: {}, mistakes: [], dialogues: {}, verbs: [], tcf });
const TCF_URLS = ["/tcf", "/tcf/", "/tcf/speaking", "/tcf/speaking/tache-2", "/tcf/speaking/tache-2/phrasebook", "/tcf/speaking/tache-2/dialogues/flat-to-rent", "/tcf/speaking/tache-2/simulator", "/tcf/speaking/tache-3", "/tcf/speaking/tache-3/phrasebook", "/tcf/speaking/tache-3/templates", "/tcf/speaking/tache-3/dialogues", "/tcf/speaking/tache-3/dialogues/big-city-or-smaller-town", "/tcf/speaking/tache-3/simulator", "/tcf/nope"];

test("the launch switch is off by default, and tests run outside next dev", () => {
  assert.equal(TCF_LAUNCHED, process.env.TCF_LAUNCH_TEST === "1");
  assert.equal(tcfVisible(), TCF_LAUNCHED);
});

test("before launch every /tcf path is unknown; after it only the listed ones are known", () => {
  for (const p of TCF_URLS) assert.equal(isUnknownPath(p, known([])), true, p);
  const launched = known([TCF_HUB, ...tcfPaths()]);
  for (const p of TCF_URLS.slice(0, -1)) assert.equal(isUnknownPath(p, launched), false, p);
  for (const p of ["/tcf/nope", "/tcf/tache-2", "/tcf/speaking/tache-3/dialogues/nope", "/tcf/speaking/tache-2/dialogues/nope"]) assert.equal(isUnknownPath(p, launched), true, p);
});

test("a published id can't disappear, and a new one has to be published", () => {
  const dir = folder({ "phrases.mdx": { type: "phrase", items: [phrase(1, "free"), phrase(2, "free")] } });
  const { content } = parseTcf(dir);
  const file = path.join(dir, "published.json");
  const write = (ids: string[]) => fs.writeFileSync(file, JSON.stringify({ ids }));
  write(tcfIds(content));
  assert.deepEqual(tcfIdProblems(content, file), []);
  write([...tcfIds(content), "tcf-t2-phrase-009"]);
  assert.match(tcfIdProblems(content, file).join(), /no longer exist.*tcf-t2-phrase-009/);
  write(["tcf-t2-phrase-001"]);
  assert.match(tcfIdProblems(content, file).join(), /aren't published yet.*tcf-t2-phrase-002/);
});
