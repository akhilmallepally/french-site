// The synced store, the outbox and the facade, with the fakes in lib/progress-test-fakes.ts.
// Run: npm run test:progress
//
// Progress v2 (docs/plans/progress-v2.md): only lesson records (run, import-lesson) and writing
// tasks are queued and sent. Answers to single questions stay in the account's local detail.
import assert from "node:assert/strict";
import { beforeEach, describe, test } from "node:test";
import { LocalProgressStore, STORAGE_KEY, type ProgressData } from "./progress-core.ts";
import { BATCH_MAX_ITEMS, toWire, type Outbox } from "./progress-outbox.ts";
import { cacheKey, createProgressStore, isActionNotFound, localKey, outboxKey, readLocalData, rejectedKey, RETRY_FIRST_MS, SupabaseProgressStore, type Wiring } from "./progress-store.ts";
import { runSync } from "./progress-sync.ts";
import { MAX_PAYLOAD_BYTES, type SyncItem } from "./progress-validate.ts";
import { A, ALL_LESSONS, B, batchSizes, ex, facadeWorld, FakeStorage, INDEX, lid, outboxOf, settle, storeFor, world } from "./progress-test-fakes.ts";

const lessonOf = (exerciseId: string) => exerciseId.replace(/-ex\d+$/, "");
const iso = (ms: number) => new Date(ms).toISOString();

// ---------- Tests ----------

describe("writes are local first", () => {
  test("a write resolves with the local store's value, before any network call", async () => {
    const w = world();
    const store = storeFor(w);
    const got = await store.recordRun("a1-greetings", 9, 10);
    assert.deepEqual(Object.keys(got).sort(), ["bestScore", "bestTotal", "completedAt", "lastCompletedAt", "runs"]);
    assert.equal(got.bestScore, 9);
    assert.equal(got.runs, 1);
    assert.equal(w.server.calls.length, 0, "nothing sent yet");
    assert.deepEqual(Object.keys(outboxOf(w).slots), ["l:a1-greetings"]);
    await w.clock.advance(1000);
    assert.equal(w.server.calls.length, 1, "sent after the 1 s debounce");
    assert.equal(w.storage.getItem(outboxKey(A)), null, "outbox emptied");
    assert.deepEqual([w.server.rows(A).lessons[0].best_score, w.server.rows(A).lessons[0].runs], [9, 1]);
  });

  test("every outbox, cache, local-detail and rejection-log change runs under the outbox lock", async () => {
    const w = world();
    w.storage.onSet = (k) => {
      if (k.startsWith("parlons-progress-")) assert.ok(w.locks!.held.has("parlons-progress-outbox"), `${k} changed outside the lock`);
    };
    const store = storeFor(w);
    w.server.rejectKeys.set(`l:${lid(1)}`, "cap_reached");
    await store.recordAttempt(ex(0), "correct");
    await store.recordRun(lid(0), 3, 5);
    await store.recordRun(lid(1), 1, 5);
    await store.recordWritingTask("c2-review-form-ex017", [1, 0]);
    await w.clock.advance(1000);
    await store.getAll();
    assert.equal(w.server.calls.length, 1);
  });
});

describe("answers stay in the browser (progress v2)", () => {
  test("a full run sends one run entry and no answer; the answers stay in the account's local detail", async () => {
    const w = world();
    const store = storeFor(w);
    const lesson = "a1-greetings";
    const ids = INDEX.lessons[lesson].exercises.slice(0, 3);
    for (const id of ids) await store.recordAttempt(id, "correct");
    await store.recordAttempt(ids[0], "incorrect");
    await w.clock.advance(5000);
    assert.equal(w.server.calls.length, 0, "answers alone send nothing");
    await store.recordRun(lesson, 2, 3);
    await w.clock.advance(1000);
    assert.deepEqual(w.server.calls.flatMap((c) => c.items.map((i) => i.kind)), ["run"]);
    assert.equal(w.server.perQuestionWrites, 0, "no per-question data on the server");
    const detail = readLocalData(w.storage, A);
    assert.deepEqual(Object.keys(detail.exercises).sort(), [...ids].sort());
    assert.deepEqual([detail.exercises[ids[0]].attempts, detail.exercises[ids[0]].correct, detail.exercises[ids[0]].lastResult], [2, 1, "incorrect"]);
    const all = await store.getAll();
    assert.equal(all.exercises[ids[1]].attempts, 1, "reads show the local detail");
    assert.equal(all.lessons[lesson].runs, 1);
  });

  test("two runs before a flush go out as one run entry with addRuns 2, keeping the best and the first pass", async () => {
    const w = world();
    const store = storeFor(w);
    await store.recordRun("a1-greetings", 10, 10);
    const firstPass = (await store.getLessonProgress("a1-greetings"))!.completedAt!;
    w.clock.now += 1000;
    await store.recordRun("a1-greetings", 4, 10);
    await w.clock.advance(1000);
    const [item] = w.server.calls[0].items;
    assert.ok(item.kind === "run");
    assert.deepEqual([item.score, item.total, item.addRuns, item.completedAt], [10, 10, 2, firstPass]);
    const row = w.server.rows(A).lessons[0];
    assert.deepEqual([row.best_score, row.runs, row.completed_at], [10, 2, firstPass]);
  });

  test("a server snapshot never removes local detail", async () => {
    const w = world();
    const store = storeFor(w);
    await store.recordAttempt(ex(3), "correct");
    await store.ensureSnapshot(true);
    await settle();
    assert.equal((await store.getAll()).exercises[ex(3)]?.attempts, 1);
  });

  test("an outbox from before v2: answers move to local detail and are never sent; its runs count once", async () => {
    const w = world();
    const at = (s: number) => iso(w.clock.now - s * 1000);
    const outbox: Outbox = {
      v: 1,
      userId: A,
      seq: 4,
      slots: {
        [`e:${ex(0)}`]: {
          inFlight: { kind: "attempt", seq: 1, lessonId: lessonOf(ex(0)), exerciseId: ex(0), result: "incorrect", attemptedAt: at(20), addAttempts: 1, addCorrect: 0 },
          pending: { kind: "attempt", seq: 3, lessonId: lessonOf(ex(0)), exerciseId: ex(0), result: "correct", attemptedAt: at(10), addAttempts: 2, addCorrect: 1 },
        },
        [`ie:${ex(1)}`]: { pending: { kind: "import-exercise", seq: 2, lessonId: lessonOf(ex(1)), exerciseId: ex(1), record: { attempts: 4, correct: 3, lastResult: "correct", lastAttemptedAt: at(30) } } },
        "l:a1-greetings": { pending: { kind: "lesson", seq: 4, lessonId: "a1-greetings", record: { bestScore: 6, bestTotal: 10, lastCompletedAt: at(5) } } },
      },
    };
    w.storage.setItem(outboxKey(A), JSON.stringify(outbox));
    const store = storeFor(w);
    await store.importLocal();
    await store.flush();
    assert.deepEqual(w.server.calls.flatMap((c) => c.items.map((i) => [i.key, i.kind, i.kind === "run" ? i.addRuns : null])), [["l:a1-greetings", "run", 1]]);
    assert.equal(w.storage.getItem(outboxKey(A)), null, "nothing left in the outbox");
    const detail = readLocalData(w.storage, A).exercises;
    assert.deepEqual([detail[ex(0)].attempts, detail[ex(0)].correct, detail[ex(0)].lastResult], [3, 1, "correct"]);
    assert.deepEqual([detail[ex(1)].attempts, detail[ex(1)].correct], [4, 3]);
    assert.equal(w.server.rows(A).lessons[0].runs, 1);
  });

  test("an old tab still writing attempt entries: the next flush moves them to local detail, never sends them", async () => {
    const w = world();
    const store = storeFor(w);
    await store.recordRun(lid(2), 1, 5);
    const o = outboxOf(w);
    o.slots[`e:${ex(9)}`] = { pending: { kind: "attempt", seq: ++o.seq, lessonId: lessonOf(ex(9)), exerciseId: ex(9), result: "correct", attemptedAt: iso(w.clock.now), addAttempts: 1, addCorrect: 1 } };
    w.storage.setItem(outboxKey(A), JSON.stringify(o));
    await store.flush();
    assert.deepEqual(w.server.sentKeys(), [`l:${lid(2)}`]);
    assert.equal(readLocalData(w.storage, A).exercises[ex(9)]?.attempts, 1);
  });

  test("an old cache's answers move into local detail before a snapshot can drop them", async () => {
    const w = world();
    const old: ProgressData = { exercises: { [ex(4)]: { attempts: 2, correct: 2, lastResult: "correct", lastAttemptedAt: "2026-11-20T10:00:00.000Z" } }, lessons: {}, writingTasks: {} };
    w.storage.setItem(cacheKey(A), JSON.stringify({ userId: A, data: old }));
    const store = storeFor(w);
    await store.importLocal();
    store.start();
    await settle();
    assert.deepEqual(JSON.parse(w.storage.getItem(cacheKey(A))!).data.exercises, {}, "the synced cache holds lesson records only");
    assert.equal((await store.getAll()).exercises[ex(4)]?.attempts, 2);
  });

  test("an old tab's parser accepts the v2 reply (exercises: {})", async () => {
    // isProgressData as the client before Prompt 91 had it (lib/progress-store.ts).
    const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
    const v1Accepts = (v: unknown) => isObj(v) && isObj(v.exercises) && isObj(v.lessons) && (v.writingTasks === undefined || isObj(v.writingTasks));
    const w = world();
    const oldAttempt = { key: `e:${ex(0)}`, kind: "attempt", lessonId: lessonOf(ex(0)), exerciseId: ex(0), result: "correct", attemptedAt: iso(w.clock.now - 1000), addAttempts: 1, addCorrect: 1 };
    const reply = await w.server.actionsFor(w.clock).sync({
      expectedUserId: A,
      items: [
        oldAttempt as unknown as SyncItem, // an old tab's entry: no longer a SyncItem
        { key: "il:a1-greetings", kind: "import-lesson", lessonId: "a1-greetings", bestScore: 3, bestTotal: 10, lastRunAt: iso(w.clock.now - 1000) },
      ],
    });
    assert.ok(isObj(reply) && reply.status === "ok");
    const r = reply as Extract<Awaited<ReturnType<typeof runSync>>, { status: "ok" }>;
    assert.deepEqual(r.applied, [`e:${ex(0)}`, "il:a1-greetings"], "an old tab's answer is acknowledged");
    assert.ok(v1Accepts(r.rows));
    assert.deepEqual(r.rows.exercises, {});
    assert.equal(w.server.perQuestionWrites, 0, "and never stored (step 2)");
  });
});

describe("in flight and pending", () => {
  test("a run while a send is in flight goes to pending, never into the frozen entry", async () => {
    const w = world();
    const store = storeFor(w);
    await store.recordRun(lid(0), 1, 5);
    w.server.behaviour = "block";
    const flushing = store.flush();
    await settle();
    w.clock.now += 1000;
    await store.recordRun(lid(0), 3, 5);
    w.clock.now += 1000;
    await store.recordRun(lid(0), 2, 5);
    const slot = outboxOf(w).slots[`l:${lid(0)}`];
    assert.equal(slot.inFlight?.kind === "lesson" && slot.inFlight.record.bestScore, 1, "in flight unchanged");
    assert.deepEqual(slot.pending?.kind === "lesson" && [slot.pending.addRuns, slot.pending.record.bestScore], [2, 3], "two runs folded into pending, the best kept");
    w.server.release();
    await flushing;
    await settle();
    assert.equal(w.server.calls.length, 2, "in flight first, then pending in the next call");
    const row = w.server.rows(A).lessons[0];
    assert.deepEqual([row.runs, row.best_score], [3, 3]);
    assert.equal(w.storage.getItem(outboxKey(A)), null);
  });

  test("an in-flight entry left by a closed tab is sent again first", async () => {
    const w = world();
    const outbox: Outbox = {
      v: 1,
      userId: A,
      seq: 2,
      slots: {
        [`l:${lid(5)}`]: { pending: { kind: "lesson", seq: 1, lessonId: lid(5), record: { bestScore: 1, bestTotal: 5, lastCompletedAt: iso(w.clock.now - 5000) }, addRuns: 1 } },
        [`l:${lid(6)}`]: { inFlight: { kind: "lesson", seq: 2, lessonId: lid(6), record: { bestScore: 2, bestTotal: 5, lastCompletedAt: iso(w.clock.now - 9000) }, addRuns: 1 } },
      },
    };
    w.storage.setItem(outboxKey(A), JSON.stringify(outbox));
    await storeFor(w).flush();
    assert.deepEqual(w.server.calls[0].items.map((i) => i.key), [`l:${lid(6)}`, `l:${lid(5)}`]);
  });
});

describe("batches", () => {
  test("a big history goes out in calls of at most 200 entries and 128 KiB", async () => {
    const w = world();
    const store = storeFor(w);
    for (const id of ALL_LESSONS) await store.recordRun(id, 1, 2);
    await store.flush();
    assert.deepEqual(w.server.calls.map((c) => c.items.length), batchSizes(ALL_LESSONS.length));
    for (const c of w.server.calls) assert.ok(new TextEncoder().encode(JSON.stringify(c)).length <= MAX_PAYLOAD_BYTES);
    assert.equal(new Set(w.server.sentKeys()).size, ALL_LESSONS.length, "each entry sent exactly once");
    assert.equal(w.server.rows(A).lessons.length, ALL_LESSONS.length);
    assert.equal(BATCH_MAX_ITEMS, 200);
  });
});

describe("the server wins", () => {
  test("after ok, the cache takes the server's rows, with pending entries on top", async () => {
    const w = world();
    // Another device already stored a better, later run and an earlier completion.
    w.server.rows(A).lessons.push({ lesson_id: "a1-greetings", best_score: 10, best_total: 10, last_run_at: "2026-11-25T13:00:00.000Z", completed_at: "2026-11-01T09:00:00.000Z", runs: 4 });
    const store = storeFor(w);
    await store.recordRun("a1-greetings", 6, 10);
    assert.equal((await store.getLessonProgress("a1-greetings"))?.bestScore, 6, "the first read answers from the cache at once");
    await settle();
    assert.equal((await store.getLessonProgress("a1-greetings"))?.bestScore, 10, "then the page's server snapshot brings the server's row");
    await store.flush();
    const cached = await store.getLessonProgress("a1-greetings");
    // This run (12:00) is older than the stored one (13:00): it isn't counted (the plan's known limit).
    assert.deepEqual(cached, { bestScore: 10, bestTotal: 10, lastCompletedAt: "2026-11-25T13:00:00.000Z", completedAt: "2026-11-01T09:00:00.000Z", runs: 4 });
  });
});

describe("rejections", () => {
  test("a rejected entry leaves the outbox, is logged with its code, never retried; local data stays", async () => {
    const w = world();
    const store = storeFor(w);
    w.server.rejectKeys.set(`l:${lid(1)}`, "cap_reached");
    await store.recordRun(lid(0), 2, 5);
    await store.recordRun(lid(1), 3, 5);
    await store.recordRun("a1-no-such-lesson", 1, 5); // not in the content: unknown_id
    await store.flush();
    assert.equal(w.storage.getItem(outboxKey(A)), null);
    const log = JSON.parse(w.storage.getItem(rejectedKey(A))!);
    assert.equal(log.userId, A);
    assert.deepEqual(
      log.items.map((i: { key: string; code: string }) => [i.key, i.code]).sort(),
      [
        ["l:a1-no-such-lesson", "unknown_id"],
        [`l:${lid(1)}`, "cap_reached"],
      ].sort(),
    );
    const all = await store.getAll();
    assert.equal(all.lessons[lid(1)].bestScore, 3, "the learner's local record is kept");
    await w.clock.advance(10 * 60_000);
    assert.equal(w.server.calls.length, 1, "no retry");
  });
});

describe("failures and retries", () => {
  for (const behaviour of ["network", "unavailable"] as const) {
    test(`${behaviour}: everything is kept and retried with backoff (30 s, 60 s, ...)`, async () => {
      const w = world();
      const store = storeFor(w);
      await store.recordRun(lid(0), 4, 5);
      w.server.behaviour = behaviour;
      await w.clock.advance(1000);
      assert.equal(w.server.calls.length, 1);
      assert.ok(outboxOf(w).slots[`l:${lid(0)}`].inFlight, "kept in flight");
      assert.deepEqual(w.clock.pending().filter((ms) => ms > 3000), [RETRY_FIRST_MS]);
      await store.recordRun(lid(0), 1, 5); // a new run meanwhile: pending
      await w.clock.advance(RETRY_FIRST_MS);
      assert.equal(w.server.calls.length, 2);
      assert.deepEqual(w.clock.pending().filter((ms) => ms > 3000), [2 * RETRY_FIRST_MS], "backoff doubles");
      w.server.behaviour = "ok";
      await w.clock.advance(2 * RETRY_FIRST_MS);
      const last = w.server.calls.slice(-2);
      assert.equal(last[0].items[0].kind === "run" && last[0].items[0].score, 4, "the in-flight entry goes first");
      assert.equal(last[1].items[0].kind === "run" && last[1].items[0].score, 1);
      assert.equal(w.storage.getItem(outboxKey(A)), null);
      assert.deepEqual([w.server.rows(A).lessons[0].runs, w.server.rows(A).lessons[0].best_score], [2, 4]);
    });
  }

  test("isActionNotFound knows Next.js 16's 409 message and the older one, and not a network error", () => {
    assert.equal(isActionNotFound(new Error("Server Action unavailable.")), true);
    assert.equal(isActionNotFound(new Error('Failed to find Server Action "7f3a".')), true);
    assert.equal(isActionNotFound(new TypeError("fetch failed")), false);
  });

  test("'Server action not found' keeps everything and pauses until the next page load", async () => {
    const w = world();
    const store = storeFor(w);
    await store.recordRun(lid(0), 4, 5);
    w.server.behaviour = "not-found";
    await w.clock.advance(1000);
    assert.match(store.pausedReason ?? "", /server action not found/);
    assert.ok(outboxOf(w).slots[`l:${lid(0)}`]);
    await w.clock.advance(30 * 60_000);
    assert.equal(w.server.calls.length, 1, "no retries on this page");
    w.server.behaviour = "ok";
    await storeFor(w).flush(); // the next page load
    assert.equal(w.storage.getItem(outboxKey(A)), null);
  });

  test("a malformed reply or an 'invalid' payload also pauses, keeping the outbox", async () => {
    for (const behaviour of ["malformed", "invalid"] as const) {
      const w = world();
      const store = storeFor(w);
      await store.recordRun(lid(0), 4, 5);
      w.server.behaviour = behaviour;
      await store.flush();
      assert.ok(store.pausedReason);
      assert.ok(outboxOf(w).slots[`l:${lid(0)}`]);
    }
  });
});

describe("tabs", () => {
  test("two tabs never send the same entry twice, and lose nothing", async () => {
    const w = world();
    const tab1 = storeFor(w);
    const tab2 = storeFor(w);
    await Promise.all([tab1.recordAttempt(ex(0), "correct"), tab2.recordAttempt(ex(1), "correct"), tab1.recordAttempt(ex(0), "incorrect"), tab2.recordRun("a1-greetings", 8, 10), tab1.recordRun(lid(3), 1, 5)]);
    w.server.behaviour = "block";
    const f1 = tab1.flush();
    await settle();
    const f2 = tab2.flush(); // the flush lock is taken: tab 2 skips and looks again later
    await settle();
    assert.equal(w.server.calls.length, 1);
    w.server.release();
    await Promise.all([f1, f2]);
    await w.clock.advance(5000);
    const keys = w.server.sentKeys();
    assert.equal(keys.length, new Set(keys).size, "no entry sent twice");
    assert.deepEqual(w.server.rows(A).lessons.map((l) => [l.lesson_id, l.best_score, l.runs]).sort(), [["a1-greetings", 8, 1], [lid(3), 1, 1]].sort());
    const detail = readLocalData(w.storage, A).exercises;
    assert.deepEqual([detail[ex(0)].attempts, detail[ex(1)].attempts], [2, 1], "both tabs' answers kept locally");
  });

  test("without Web Locks there is no lock (the plan's fallback): writes still land, sends may repeat harmlessly", async () => {
    const w = world({ locks: false });
    const tab1 = storeFor(w);
    const tab2 = storeFor(w);
    await tab1.recordRun(lid(0), 1, 5);
    await tab2.recordRun(lid(1), 1, 5);
    await Promise.all([tab1.flush(), tab2.flush()]);
    await settle();
    assert.equal(w.server.rows(A).lessons.length, 2);
    for (const l of w.server.rows(A).lessons) assert.equal(l.runs, 1, "a repeated send is a no-op on the server");
  });
});

// The local store uses the global localStorage: point it at a fake per test.
let globalStorage: FakeStorage;
beforeEach(() => {
  globalStorage = new FakeStorage();
  (globalThis as { localStorage?: unknown }).localStorage = globalStorage;
});

describe("accounts", () => {
  test("switching accounts: nothing of A is shown or sent under B; A's unsent work and answers wait for A", async () => {
    const f = facadeWorld(A);
    f.w.server.behaviour = "unavailable"; // A's run can't be sent yet
    await f.facade.recordRun(lid(0), 2, 5);
    await f.facade.recordAttempt(ex(0), "correct");
    await f.w.clock.advance(1000);
    assert.equal(JSON.parse(f.w.storage.getItem(cacheKey(A))!).userId, A, "the cache carries the user id");
    assert.equal(outboxOf(f.w, A).userId, A, "the outbox carries the user id");

    await f.switchTo(B);
    assert.equal(f.w.storage.getItem(cacheKey(A)), null, "A's synced copy is gone");
    assert.ok(f.w.storage.getItem(outboxKey(A)), "A's unsent run is kept");
    assert.ok(f.w.storage.getItem(localKey(A)), "A's answers are kept");
    const seen = await f.facade.getAll();
    assert.deepEqual([seen.exercises, seen.lessons], [{}, {}], "B sees nothing of A");
    f.w.server.behaviour = "ok";
    await f.facade.recordRun(lid(1), 3, 5);
    await f.w.clock.advance(RETRY_FIRST_MS * 4);
    assert.ok(f.w.server.calls.every((c) => c.items.every((i) => i.lessonId !== lid(0)) || c.expectedUserId === A), "A's entry never goes out as B");
    assert.deepEqual(f.w.server.rows(B).lessons.map((l) => l.lesson_id), [lid(1)]);
    assert.deepEqual(f.w.server.rows(A).lessons, []);

    await f.switchTo(A);
    await f.w.clock.advance(1000);
    assert.deepEqual(f.w.server.rows(A).lessons.map((l) => l.lesson_id), [lid(0)], "A's run is sent once A is back");
    assert.equal(f.w.storage.getItem(outboxKey(A)), null);
    assert.equal((await f.facade.getAll()).exercises[ex(0)]?.attempts, 1, "A sees A's answers again");
  });

  test("an outbox under A's key that names another user is ignored", async () => {
    const w = world();
    const entry = { kind: "lesson", seq: 1, lessonId: lid(0), record: { bestScore: 1, bestTotal: 5, lastCompletedAt: "2026-11-25T11:00:00.000Z" }, addRuns: 1 };
    w.storage.setItem(outboxKey(A), JSON.stringify({ v: 1, userId: B, seq: 1, slots: { [`l:${lid(0)}`]: { pending: entry } } }));
    await storeFor(w).flush();
    assert.equal(w.server.calls.length, 0);
  });

  test("sign-out: the local store answers again, every synced copy is removed, outboxes and local detail stay", async () => {
    const f = facadeWorld(A);
    globalStorage.setItem(STORAGE_KEY, JSON.stringify({ exercises: {}, lessons: { "a1-greetings": { bestScore: 2, bestTotal: 10, lastCompletedAt: "2026-11-01T00:00:00.000Z" } } }));
    await f.facade.recordRun("a2-review-work", 12, 12);
    f.w.storage.setItem(cacheKey("cccccccc-0000-4000-8000-00000000000c"), JSON.stringify({ userId: "c", data: { exercises: {}, lessons: { x: {} } } }));
    f.w.server.behaviour = "unavailable";
    await f.facade.recordRun(lid(0), 1, 5);
    await f.facade.recordAttempt(ex(0), "correct");
    await f.switchTo(null);
    assert.ok(![...f.w.storage.map.keys()].some((k) => k.startsWith("parlons-progress-v1:u:")), "no synced copy left for the next person");
    assert.ok(f.w.storage.getItem(outboxKey(A)), "A's unsent work is kept for A's next sign-in");
    assert.ok(readLocalData(f.w.storage, A).exercises[ex(0)], "A's answers are kept (the server has no copy)");
    const shown = await f.facade.getAll();
    assert.deepEqual(Object.keys(shown.lessons), ["a1-greetings"], "only this browser's signed-out progress");
    assert.deepEqual(shown.exercises, {}, "never A's answers");
    assert.ok(await f.facade.currentStore() instanceof LocalProgressStore);
  });

  test("a wrong-user reply stops sending and follows the browser's session", async () => {
    const f = facadeWorld(A);
    await f.facade.recordRun(lid(0), 1, 5);
    f.w.server.sessionUser = B; // the server's session is B's, the browser still says A
    await f.w.clock.advance(1000);
    const store = (await f.facade.currentStore()) as SupabaseProgressStore;
    assert.equal(store.userId, A);
    const sent = f.w.server.calls.length;
    await f.w.clock.advance(10 * 60_000);
    assert.equal(f.w.server.calls.length, sent, "stopped");
    assert.deepEqual(f.w.server.rows(B).lessons, [], "nothing written under B");
  });
});

describe("flag off: exactly as before", () => {
  const ops = async (store: { recordAttempt: Function; recordRun: Function; recordWritingTask: Function; getAll: Function }) => {
    await store.recordAttempt("a1-greetings-ex001", "correct");
    await store.recordRun("a1-greetings", 9, 10);
    await store.recordWritingTask("c2-review-form-ex017", [2, 1]);
    return store.getAll();
  };

  test("anything but 'on', or no Supabase config: the plain local store, no wiring loaded, no fetch", async () => {
    let loads = 0;
    let fetches = 0;
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async () => {
      fetches++;
      throw new Error("no network allowed");
    }) as typeof fetch;
    try {
      for (const [flag, configured] of [[undefined, true], ["off", true], ["true", true], ["ON", true], ["1", true], ["on", false]] as const) {
        const store = createProgressStore({ flag, supabaseConfigured: configured, loadWiring: async () => (loads++, {} as Wiring) });
        assert.ok(store instanceof LocalProgressStore, `flag ${flag}, configured ${configured}`);
        await ops(store);
      }
    } finally {
      globalThis.fetch = realFetch;
    }
    assert.equal(loads, 0);
    assert.equal(fetches, 0);
  });

  test("sync on but signed out: same data as the local store, nothing sent, no synced keys", async () => {
    const f = facadeWorld(null);
    const viaFacade = await ops(f.facade);
    const facadeSaved = globalStorage.getItem(STORAGE_KEY);
    globalStorage.map.clear();
    const viaLocal = await ops(new LocalProgressStore());
    const strip = (d: ProgressData) => JSON.parse(JSON.stringify(d).replace(/"\d{4}-\d\d-\d\dT[^"]+"/g, '"T"'));
    assert.deepEqual(strip(viaFacade), strip(viaLocal));
    assert.ok(facadeSaved);
    assert.equal(f.w.server.calls.length + f.w.server.gets, 0);
    assert.equal(f.w.storage.map.size, 0, "no cache or outbox written");
  });

  test("lib/progress.ts with no flag in the environment exports the local store", async () => {
    assert.equal(process.env.NEXT_PUBLIC_PROGRESS_SYNC, undefined);
    const { progressStore } = await import("./progress.ts");
    assert.ok(progressStore instanceof LocalProgressStore);
  });
});

describe("privacy", () => {
  test("a writing entry carries exactly key, kind, ids, ticks and time", () => {
    const wire = toWire("w:c2-review-form-ex017", { kind: "writing", seq: 1, lessonId: "c2-review-form", exerciseId: "c2-review-form-ex017", checked: [0, 2], doneAt: "2026-11-25T12:00:00.000Z" });
    assert.deepEqual(Object.keys(wire).sort(), ["checked", "doneAt", "exerciseId", "key", "kind", "lessonId"]);
  });

  test("a run entry carries a lesson's score, time and count, never an answer", () => {
    const wire = toWire("l:a1-greetings", { kind: "lesson", seq: 1, lessonId: "a1-greetings", record: { bestScore: 9, bestTotal: 10, lastCompletedAt: "2026-11-25T12:00:00.000Z", completedAt: "2026-11-25T11:00:00.000Z" }, addRuns: 2 });
    assert.deepEqual(wire, { key: "l:a1-greetings", kind: "run", lessonId: "a1-greetings", score: 9, total: 10, runAt: "2026-11-25T12:00:00.000Z", addRuns: 2, completedAt: "2026-11-25T11:00:00.000Z" });
  });
});
