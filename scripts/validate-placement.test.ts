// Part of npm run test:placement: validate:content's placement checks report each kind of problem.
import assert from "node:assert/strict";
import { test } from "node:test";
import { PLACEMENT_QUESTIONS, type PlacementQuestion } from "../lib/placement-questions.ts";
import { readPublishedPlacementIds, validatePlacement } from "./validate-placement.ts";

const published = () => Object.fromEntries(PLACEMENT_QUESTIONS.map((q) => [q.id, q.level]));

test("the real questions pass, against the committed published ids", () => {
  assert.deepEqual(validatePlacement(PLACEMENT_QUESTIONS, readPublishedPlacementIds()), []);
});

test("each kind of problem is reported", () => {
  const qs: PlacementQuestion[] = PLACEMENT_QUESTIONS.map((q) => ({ ...q, options: q.options && [...q.options], answers: [...q.answers] }));
  qs[1] = { ...qs[1], id: qs[0].id }; // duplicate id
  qs[2] = { ...qs[2], answers: ["habitons", "Habitons!"] }; // variants the checker normalizes
  qs[3] = { ...qs[3], answers: ["avez"] }; // not one of the options
  qs[4] = { ...qs[4], answers: ["est", "a"] }; // two answers to a multiple-choice
  qs[5] = { ...qs[5], prompt: "Quand j'étais petit, je jouais." }; // no gap
  qs[6] = { ...qs[6], id: "placement-b1-q099" }; // id says B1, level A2; and unpublished
  const errors = validatePlacement(qs.slice(0, 19), published());
  const has = (re: RegExp) => assert.ok(errors.some((e) => re.test(e)), `${re}\n${errors.join("\n")}`);
  has(/placement-a1-q001\): duplicate id/);
  has(/placement-a1-q003\): answers repeat/);
  has(/answer "avez" is not one of the options/);
  has(/placement-a2-q001\): multiple-choice needs exactly one answer/);
  has(/placement-a2-q002\): the prompt must mark the gap with ___/);
  has(/placement-b1-q099\): id says B1 but the level is A2/);
  has(/placement-b1-q099 is not in scripts\/placement-published-ids.json/);
  has(/published id placement-a2-q003 no longer exists/);
  has(/levels aren't covered evenly \(A1 4, A2 4, B1 4, B2 4, C1 3\)/);
});

test("a published id may not change level, and questions stay in level order", () => {
  const qs = PLACEMENT_QUESTIONS.map((q) => ({ ...q }));
  [qs[0], qs[19]] = [qs[19], qs[0]];
  const errors = validatePlacement(qs, { ...published(), "placement-a1-q001": "A2" });
  assert.ok(errors.some((e) => /must go from A1 to C1 in order/.test(e)));
  assert.ok(errors.some((e) => /placement-a1-q001 moved from A2 to A1/.test(e)));
});
