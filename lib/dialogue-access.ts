import "server-only";
// The server-side gate for dialogues: lib/dialogue-gate.ts with the real session and the real access
// check (hasActiveEntitlement, has_access()), so lifetime buyers and subscribers get paid dialogues
// automatically. Reads only; nothing is written. Paid pages call this inside <Suspense>.
import { connection } from "next/server";
import { getCurrentUser } from "@/lib/current-user";
import { hasActiveEntitlement } from "@/lib/purchases";
import type { PriceOffer } from "@/lib/pricing-offer";
import { getSharedOffer } from "@/lib/shared-pricing";
import { loadDialogueFull, type DialogueFull, type DialogueMeta } from "@/lib/dialogues";
import { decideDialogueAccess } from "@/lib/dialogue-gate";

export type DialoguePageAccess =
  | { status: "granted"; dialogue: DialogueFull }
  | { status: "signed-out"; offer: PriceOffer; nowMs: number }
  | { status: "unpaid"; offer: PriceOffer; nowMs: number }
  | { status: "unknown" };

export async function checkDialogueAccess(meta: DialogueMeta): Promise<DialoguePageAccess> {
  // A free dialogue is granted without reading the session.
  const result = await decideDialogueAccess(meta, {
    currentUser: () => getCurrentUser(),
    entitlement: (userId) => hasActiveEntitlement(userId, "lessons"),
  });
  if (result.status === "granted") return { status: "granted", dialogue: loadDialogueFull(result.access) };
  if (result.status === "unknown") return { status: "unknown" };
  await connection();
  const nowMs = Date.now();
  return { status: result.status, offer: await getSharedOffer("lessons", nowMs), nowMs };
}
