// npm run test:placement (part of test:content): the placement test's scoring, stopping early, the
// stored result and the prompt rule.
import assert from "node:assert/strict";
import { test } from "node:test";
import { explainOutcome, isFinished, resultHref, resultLabel, scorePlacement } from "./placement.ts";
import { checkAnswer, checkChoice } from "./check-answer.ts";
import { PLACEMENT_LEVELS, PLACEMENT_QUESTIONS } from "./placement-questions.ts";
import { needsSaving, parseStoredPlacement, promptHidden, storedTime, type StoredPlacement } from "./placement-store.ts";

/** Answers per level, e.g. run("1111", "1101", "0001"): 1 = right, 0 = wrong, in question order. */
const run = (...levels: string[]) => levels.join("").split("").map((c) => c === "1");

/** Plays answers in order, as the page does, stopping when the test says it's finished. */
function play(answers: boolean[]): boolean[] {
  const given: boolean[] = [];
  for (const a of answers) {
    given.push(a);
    if (isFinished(given)) break;
  }
  return given;
}

test("every answer right: all 20 questions, C1 or above, C1 passed", () => {
  const given = play(run("1111", "1111", "1111", "1111", "1111"));
  assert.equal(given.length, 20);
  assert.ok(isFinished(given));
  const o = scorePlacement(given);
  assert.deepEqual(o, { result: "C1+", passed: "C1", right: 20, asked: 20 });
  assert.match(explainOutcome(o), /^You got 20 of 20 questions right and passed every level up to C1/);
});

test("every answer wrong: stops after 3 questions, A1", () => {
  const given = play(run("0000", "0000", "0000", "0000", "0000"));
  assert.equal(given.length, 3);
  const o = scorePlacement(given);
  assert.deepEqual(o, { result: "A1", passed: null, right: 0, asked: 3 });
  assert.match(explainOutcome(o), /^You got 0 of 3 questions right, so A1 is the place to start/);
});

test("stops early at the ceiling: 3 wrong at one level", () => {
  // B1 passed, then the first three B2 questions wrong: stops after 15 questions, start at B2.
  const given = play(run("1111", "1111", "1110", "0001", "1111"));
  assert.equal(given.length, 15);
  assert.deepEqual(scorePlacement(given), { result: "B2", passed: "B1", right: 11, asked: 15 });
  // 3 wrong at a level, not in a row: still stops on the third.
  assert.equal(play(run("1111", "0100", "1111")).length, 8);
  // 2 wrong at a level doesn't stop.
  assert.ok(!isFinished(run("1111", "0011")));
  assert.equal(play(run("1111", "0011", "1111", "0000")).length, 15);
});

test("pass mark 3 of 4; one slip on a lower level doesn't hold a learner back", () => {
  // A2 at 2 of 4 (not passed, but at least half): B1 and B2 passed, so start at C1.
  assert.equal(scorePlacement(run("1111", "0011", "1111", "1110", "0100")).result, "C1+");
  assert.equal(scorePlacement(run("1111", "0011", "1111", "1110", "0100")).passed, "B2");
  // Exactly the pass mark at each level.
  assert.equal(scorePlacement(run("1110", "1101", "1011", "0010")).result, "B2");
  assert.equal(scorePlacement(run("1110", "1100")).result, "A2");
});

test("lucky answers above a failed level don't count", () => {
  // A1 with 1 of 4 right stops the test; even if later answers existed, they wouldn't count.
  assert.equal(scorePlacement(run("1000", "1111", "1111")).result, "A1");
  // B1 at 1 of 4: B2 answers above it don't count.
  assert.equal(scorePlacement(run("1111", "1111", "0001", "1111")).result, "B1");
});

test("each result level, labels and links", () => {
  assert.equal(scorePlacement(run("1100", "0011", "0")).result, "A1");
  assert.equal(scorePlacement(run("1111", "1100", "0")).result, "A2");
  assert.equal(scorePlacement(run("1111", "1111", "1000")).result, "B1");
  assert.equal(scorePlacement(run("1111", "1111", "1111", "0100")).result, "B2");
  const c1 = scorePlacement(run("1111", "1111", "1111", "1111", "0000"));
  assert.deepEqual([c1.result, c1.passed], ["C1+", "B2"]);
  assert.equal(explainOutcome(c1), "You got 16 of 20 questions right and passed every level up to B2, so C1 or above is the place to start.");
  assert.equal(resultLabel("C1+"), "C1 or above");
  assert.equal(resultLabel("B1"), "B1");
  assert.deepEqual(["A1", "A2", "B1", "B2", "C1+"].map((r) => resultHref(r as "A1")), ["/lessons/a1", "/lessons/a2", "/lessons/b1", "/lessons/b2", "/lessons/c1"]);
});

test("no more than 20 questions, and never past the last one", () => {
  assert.equal(PLACEMENT_QUESTIONS.length, 20);
  assert.ok(isFinished(run("1111", "1111", "1111", "1111", "1111")));
  assert.ok(!isFinished(run("1111", "1111", "1111", "1111", "111")));
});

test("the questions are in level order, and their keys pass the answer checker", () => {
  const order = PLACEMENT_QUESTIONS.map((q) => PLACEMENT_LEVELS.indexOf(q.level));
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  for (const q of PLACEMENT_QUESTIONS) {
    for (const a of q.answers) {
      const r = q.type === "multiple-choice" ? checkChoice(a, q.answers) : checkAnswer(a, q.answers);
      assert.equal(r.status, "correct", q.id);
    }
    if (q.type === "multiple-choice") for (const o of q.options!.filter((o) => !q.answers.includes(o))) assert.equal(checkChoice(o, q.answers).status, "incorrect", q.id);
  }
  // Typed answers: accents, capitals and spacing are forgiven, as in lessons.
  const fill = PLACEMENT_QUESTIONS.find((q) => q.id === "placement-b2-q003")!;
  assert.notEqual(checkAnswer("  Avoir FINI ", fill.answers).status, "incorrect");
  assert.equal(checkAnswer("avoir finit", fill.answers).status, "incorrect");
});

test("the stored result: only a valid level and time are read back", () => {
  assert.deepEqual(parseStoredPlacement(JSON.stringify({ result: "B1", takenAt: "2026-12-01T10:00:00.000Z" })), { result: "B1", takenAt: "2026-12-01T10:00:00.000Z" });
  assert.deepEqual(parseStoredPlacement(JSON.stringify({ result: "C1+", takenAt: "2026-12-01T10:00:00.000Z", savedFor: "u1" }))?.savedFor, "u1");
  for (const bad of [null, "", "{", "null", JSON.stringify({ result: "C2", takenAt: "2026-12-01T10:00:00Z" }), JSON.stringify({ result: "A1", takenAt: "soon" })]) {
    assert.equal(parseStoredPlacement(bad), null, String(bad));
  }
  const local = (savedFor?: string): StoredPlacement => ({ result: "A2", takenAt: "2026-12-01T10:00:00.000Z", ...(savedFor ? { savedFor } : {}) });
  assert.equal(needsSaving(local(), "u1"), true);
  assert.equal(needsSaving(local(), null), false, "signed out: nothing is sent");
  assert.equal(needsSaving(local("u1"), "u1"), false);
  assert.equal(needsSaving(local("u1"), "u2"), true);
  assert.ok(!needsSaving(null, "u1"));
});

test("the saved time: the client's time when plausible, else now", () => {
  const now = Date.parse("2026-12-02T12:00:00.000Z");
  assert.equal(storedTime("2026-12-01T10:00:00.000Z", now), "2026-12-01T10:00:00.000Z");
  assert.equal(storedTime("2026-12-02T13:00:00.000Z", now), "2026-12-02T12:00:00.000Z", "a little ahead: now");
  for (const bad of ["2026-12-05T00:00:00Z", "2020-01-01T00:00:00Z", "nonsense", 42, null, "x".repeat(41)]) {
    assert.equal(storedTime(bad, now), "2026-12-02T12:00:00.000Z", String(bad));
  }
});

test("prompts: hidden for access (or an unknown answer) and for a saved result", () => {
  const saved = { result: "B1", takenAt: "2026-12-01T10:00:00.000Z" };
  assert.equal(promptHidden({ access: false, saved: null }), false);
  assert.equal(promptHidden({ access: false, saved: "unknown" }), false, "a result that couldn't be read doesn't hide them");
  assert.equal(promptHidden({ access: false, saved }), true);
  assert.equal(promptHidden({ access: true, saved: null }), true);
  assert.equal(promptHidden({ access: "unknown", saved: null }), true);
});
