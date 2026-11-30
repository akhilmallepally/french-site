import "server-only";
// The server-side gate for reading texts (docs/plans/reading.md, section 3): the decision in
// lib/reading-gate.ts with the real session (getCurrentUser, which verifies with the auth server) and
// the real access check (hasActiveEntitlement, has_access()). Pages (rollout step 4) call this, and
// only a granted result lets them load a text's paragraphs, questions and glossary.
//
// A premium text's gate reads request data, so it belongs inside <Suspense> at request time; a free
// text's never does, so free texts stay prerendered.
import { connection } from "next/server";
import { getCurrentUser } from "@/lib/current-user";
import { hasActiveEntitlement } from "@/lib/purchases";
import type { PriceOffer } from "@/lib/pricing-offer";
import { getSharedOffer } from "@/lib/shared-pricing";
import { loadReadingFull, type ReadingFull, type ReadingMeta } from "@/lib/reading";
import { decideReadingAccess } from "@/lib/reading-gate";

export type ReadingPageAccess =
  | { status: "granted"; reading: ReadingFull }
  | { status: "signed-out"; offer: PriceOffer; nowMs: number }
  | { status: "unpaid"; offer: PriceOffer; nowMs: number }
  /** The access check failed: neither the paywall nor the text. */
  | { status: "unknown" };

export async function checkReadingAccess(meta: ReadingMeta): Promise<ReadingPageAccess> {
  // A free text is granted without reading the session (decideReadingAccess never calls these then).
  const result = await decideReadingAccess(meta, {
    currentUser: () => getCurrentUser(),
    entitlement: (userId) => hasActiveEntitlement(userId, "lessons"),
  });
  if (result.status === "granted") return { status: "granted", reading: loadReadingFull(result.access) };
  if (result.status === "unknown") return { status: "unknown" };
  await connection(); // the offer is decided for this request's time
  const nowMs = Date.now();
  return { status: result.status, offer: await getSharedOffer("lessons", nowMs), nowMs };
}
