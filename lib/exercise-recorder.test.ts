import assert from "node:assert/strict";
import { test } from "node:test";
import { exerciseRecorder, type RecorderStore } from "./exercise-recorder.ts";
import type { LessonProgress } from "./progress.ts";

function fakeStore() {
  const calls: string[] = [];
  const store: RecorderStore = {
    recordAttempt: async () => void calls.push("recordAttempt"),
    recordRun: async () => {
      calls.push("recordRun");
      return {} as LessonProgress;
    },
    getLessonProgress: async () => {
      calls.push("getLessonProgress");
      return null;
    },
    subscribe: () => {
      calls.push("subscribe");
      return () => {};
    },
  };
  return { calls, store };
}

test("with record false the store is never touched", async () => {
  const { calls, store } = fakeStore();
  const recorder = exerciseRecorder(false, store, "page");
  recorder.attempt("ex", "correct");
  assert.equal(await recorder.run(1, 2), null);
  recorder.watch(() => assert.fail("no best score without saving"))();
  assert.deepEqual(calls, []);
});

test("with record true attempts, runs and the best score go to the store", async () => {
  const { calls, store } = fakeStore();
  const recorder = exerciseRecorder(true, store, "page");
  recorder.attempt("ex", "correct");
  await recorder.run(1, 2);
  recorder.watch(() => {})();
  assert.deepEqual(calls, ["recordAttempt", "recordRun", "getLessonProgress", "subscribe"]);
});
