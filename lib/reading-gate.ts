// Who may read a text (docs/plans/reading.md, section 3), decided per text, not per level. The only
// module that creates a ReadingAccess, the proof lib/reading.ts's loadReadingFull needs.
// Pure: the session and the access check are passed in (lib/reading-access.ts gives the real ones;
// lib/reading-gate.test.ts gives fakes), so every outcome is tested without a server.
//
// - A free text: granted at once, reading no request data (free texts stay prerendered, no account).
// - A premium text:
//   - signed out: "signed-out" (the sign-in panel), and no access check is made;
//   - the access check says "no": "unpaid" (the paywall);
//   - it says "unknown" (it failed): "unknown" ("Couldn't check your access" with Retry), never the
//     paywall and never the text;
//   - it says "yes": granted.
import type { AccessState } from "./entitlement.ts";
import type { ReadingAccess, ReadingMeta } from "./reading.ts";

export type ReadingGateDeps = {
  /** The signed-in user (verified on the server), or null. Called for premium texts only. */
  currentUser: () => Promise<{ id: string } | null>;
  /** The one access check (hasActiveEntitlement). Called only with a signed-in user. */
  entitlement: (userId: string) => Promise<AccessState>;
};

export type ReadingGateResult =
  | { status: "granted"; access: ReadingAccess }
  | { status: "signed-out" }
  | { status: "unpaid" }
  | { status: "unknown" };

const grant = (readingId: string): ReadingAccess => ({ grant: "reading-access", readingId });

/** Access to a free text. Throws for a premium one, so a premium text can never be granted this way. */
export function grantFreeReading(meta: Pick<ReadingMeta, "id" | "access">): ReadingAccess {
  if (meta.access !== "free") throw new Error(`${meta.id} is not a free text`);
  return grant(meta.id);
}

export async function decideReadingAccess(meta: Pick<ReadingMeta, "id" | "access">, deps: ReadingGateDeps): Promise<ReadingGateResult> {
  if (meta.access === "free") return { status: "granted", access: grantFreeReading(meta) };
  if (meta.access !== "premium") return { status: "unknown" }; // a malformed access value never grants
  const user = await deps.currentUser();
  if (!user) return { status: "signed-out" };
  let state: AccessState;
  try {
    state = await deps.entitlement(user.id);
  } catch {
    state = "unknown";
  }
  if (state === "yes") return { status: "granted", access: grant(meta.id) };
  if (state === "no") return { status: "unpaid" };
  return { status: "unknown" };
}
