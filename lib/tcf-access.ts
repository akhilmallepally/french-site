import "server-only";
// The server-side gate for TCF content: lib/tcf-gate.ts with the real session and the real access
// check (hasActiveEntitlement, has_access()), so lifetime buyers and subscribers get it
// automatically. Reads only; nothing is written. Paid pages call this inside <Suspense>, then pass
// the proof to lib/tcf.ts's loadTcfFull.
import { connection } from "next/server";
import { getCurrentUser } from "@/lib/current-user";
import { hasActiveEntitlement } from "@/lib/purchases";
import type { PriceOffer } from "@/lib/pricing-offer";
import { getSharedOffer } from "@/lib/shared-pricing";
import type { TcfAccess } from "@/lib/tcf";
import { decideTcfAccess, type TcfTarget } from "@/lib/tcf-gate";

export type TcfPageAccess =
  | { status: "granted"; access: TcfAccess }
  | { status: "signed-out"; offer: PriceOffer; nowMs: number }
  | { status: "unpaid"; offer: PriceOffer; nowMs: number }
  | { status: "unknown" };

export async function checkTcfAccess(target: TcfTarget): Promise<TcfPageAccess> {
  // A free item is granted without reading the session.
  const result = await decideTcfAccess(target, {
    currentUser: () => getCurrentUser(),
    entitlement: (userId) => hasActiveEntitlement(userId, "lessons"),
  });
  if (result.status === "granted" || result.status === "unknown") return result;
  await connection();
  const nowMs = Date.now();
  return { status: result.status, offer: await getSharedOffer("lessons", nowMs), nowMs };
}
