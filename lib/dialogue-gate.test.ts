import assert from "node:assert/strict";
import { test } from "node:test";
import { decideDialogueAccess, type DialogueGateDeps } from "./dialogue-gate.ts";

const premium = { id: "dialogue-a1-x", access: "premium" as const };
const deps = (user: boolean, state: "yes" | "no" | "unknown" | "throws"): DialogueGateDeps => ({
  currentUser: async () => (user ? { id: "u1" } : null),
  entitlement: async () => {
    if (state === "throws") throw new Error("database down");
    return state;
  },
});

test("a free dialogue is granted without reading the session", async () => {
  const never = async (): Promise<never> => assert.fail("must not be called");
  const result = await decideDialogueAccess({ id: "d", access: "free" }, { currentUser: never, entitlement: never });
  assert.deepEqual(result, { status: "granted", access: { grant: "dialogue-access", dialogueId: "d" } });
});

test("a paid dialogue is granted only on a definite yes", async () => {
  assert.equal((await decideDialogueAccess(premium, deps(false, "yes"))).status, "signed-out");
  assert.equal((await decideDialogueAccess(premium, deps(true, "no"))).status, "unpaid");
  assert.equal((await decideDialogueAccess(premium, deps(true, "unknown"))).status, "unknown");
  assert.equal((await decideDialogueAccess(premium, deps(true, "throws"))).status, "unknown");
  assert.equal((await decideDialogueAccess(premium, deps(true, "yes"))).status, "granted");
});

test("a malformed access value never grants", async () => {
  const meta = { id: "d", access: "Free" } as unknown as typeof premium;
  assert.equal((await decideDialogueAccess(meta, deps(true, "yes"))).status, "unknown");
});
