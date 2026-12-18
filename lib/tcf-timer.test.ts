import assert from "node:assert/strict";
import { test } from "node:test";
import { end, formatClock, initTimer, isFresh, isRunning, pause, reset, skipPreparation, speakingStage, start, tick } from "./tcf-timer.ts";

const T = 1_000_000;
const after = (seconds: number) => T + seconds * 1000;

test("phases: preparation runs into the exchange, which ends", () => {
  const running = start(initTimer(), T);
  assert.equal(tick(running, after(119)).phase, "preparation");
  assert.equal(tick(running, after(119)).remainingMs, 1000);
  const exchange = tick(running, after(120));
  assert.deepEqual([exchange.phase, exchange.remainingMs, isRunning(exchange)], ["exchange", 210_000, true]);
  assert.equal(tick(exchange, after(329)).remainingMs, 1000);
  assert.deepEqual(tick(exchange, after(330)), { phase: "done", remainingMs: 0, since: null });
});

test("one late tick (a background tab) loses no time", () => {
  const running = start(initTimer(), T);
  assert.equal(tick(running, after(150)).phase, "exchange");
  assert.equal(tick(running, after(150)).remainingMs, 180_000);
  assert.equal(tick(running, after(1000)).phase, "done");
});

test("pause holds the time; resume carries on from it", () => {
  const paused = pause(start(initTimer(), T), after(20));
  assert.deepEqual([paused.remainingMs, isRunning(paused)], [100_000, false]);
  assert.equal(tick(paused, after(500)).remainingMs, 100_000);
  assert.equal(tick(start(paused, after(500)), after(510)).remainingMs, 90_000);
  assert.equal(pause(paused, after(900)).remainingMs, 100_000, "pausing twice changes nothing");
});

test("start does nothing while running", () => {
  const running = start(initTimer(), T);
  assert.equal(start(running, after(30)), running);
});

test("reset goes back to a full preparation", () => {
  assert.ok(isFresh(reset()));
  assert.ok(!isFresh(start(initTimer(), T)));
  assert.ok(!isFresh(pause(start(initTimer(), T), after(1))));
});

test("skip preparation starts the exchange, from idle, running or paused", () => {
  for (const state of [initTimer(), start(initTimer(), T), pause(start(initTimer(), T), after(5))]) {
    const skipped = skipPreparation(state, after(10));
    assert.deepEqual([skipped.phase, skipped.remainingMs, isRunning(skipped)], ["exchange", 210_000, true]);
  }
  const exchange = skipPreparation(initTimer(), T);
  assert.equal(skipPreparation(exchange, after(10)).remainingMs, 200_000, "no second skip");
});

test("end: a finished run stays finished", () => {
  assert.equal(end().phase, "done");
  assert.equal(start(end(), T).phase, "done");
  assert.equal(start(end(), T).since, null);
  assert.equal(skipPreparation(end(), T).phase, "done");
});

test("the clock shows minutes and seconds", () => {
  assert.equal(formatClock(120_000), "2:00");
  assert.equal(formatClock(210_000), "3:30");
  assert.equal(formatClock(59_001), "1:00");
  assert.equal(formatClock(1), "0:01");
  assert.equal(formatClock(0), "0:00");
});

test("Tâche 3: 4:30 straight, with no preparation", () => {
  const fresh = initTimer(3);
  assert.deepEqual([fresh.phase, fresh.remainingMs, isFresh(fresh)], ["speaking", 270_000, true]);
  const running = start(fresh, T);
  assert.equal(tick(running, after(269)).remainingMs, 1000);
  assert.deepEqual(tick(running, after(270)), { phase: "done", remainingMs: 0, since: null });
  assert.equal(tick(running, after(999)).phase, "done", "no second phase follows");
  assert.equal(skipPreparation(running, after(10)).phase, "speaking", "there's no preparation to skip");
});

test("Tâche 3: pause, reset and end", () => {
  const paused = pause(start(initTimer(3), T), after(40));
  assert.deepEqual([paused.remainingMs, isRunning(paused), isFresh(paused)], [230_000, false, false]);
  assert.equal(tick(start(paused, after(100)), after(110)).remainingMs, 220_000);
  assert.ok(isFresh(reset(3)));
  assert.equal(start(end(), T).phase, "done");
});

test("Tâche 3: the advice markers come 0:30 and 4:00 into the answer", () => {
  const running = start(initTimer(3), T);
  const stage = (s: number) => speakingStage(tick(running, after(s)));
  assert.deepEqual([0, 29, 30, 239, 240, 269].map(stage), ["opening", "opening", "arguments", "arguments", "conclusion", "conclusion"]);
  assert.equal(stage(270), null);
  assert.equal(speakingStage(initTimer()), null);
});
