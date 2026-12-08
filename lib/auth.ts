import "server-only";
// The real access check for gated lessons. Server-only: it reads the session cookie and asks the
// Supabase auth server who the user is with getUser(), which verifies the token. Never use
// getSession(), client auth state or proxy.ts as the check.
import { getCurrentUser } from "@/lib/current-user";
import { isFreeLesson, type LessonAccess, type LessonMeta } from "@/lib/lessons";
import { hasActiveEntitlement } from "@/lib/purchases";
import type { PriceOffer } from "@/lib/pricing-offer";
import { getSharedOffer } from "@/lib/shared-pricing";
import { connection } from "next/server";

export { getCurrentUser, type CurrentUser } from "@/lib/current-user";

export type LessonAccessResult =
  | { status: "granted"; access: LessonAccess }
  | { status: "signed-out"; offer: PriceOffer; nowMs: number }
  | { status: "unpaid"; offer: PriceOffer; nowMs: number }
  /** The access check failed: neither the paywall nor the lesson (Prompt 80). */
  | { status: "unknown" };


/** Access to a free lesson (A1, A2 or a sample lesson). Reads no request data, so free lessons stay prerendered. */
export function grantFreeAccess(meta: LessonMeta): LessonAccess {
  if (!isFreeLesson(meta)) throw new Error(`${meta.id} is not a free lesson`);
  return { grant: "lesson-access", lessonId: meta.id };
}

/**
 * Comprehensive access check for any lesson:
 * - Free lessons (A1, A2 and the sample lessons) are always granted and read no request data.
 * - Gated levels check the user session:
 *   * If signed out -> status: "signed-out"
 *   * If signed in and entitled -> status: "granted" with LessonAccess proof
 *   * If signed in but unpaid -> status: "unpaid" with live pricing & founder spots
 *   * If the access check failed -> status: "unknown" (never the paywall, never the lesson)
 * The offer is worked out for the time of this request (nowMs), never taken from the price cache.
 */
export async function checkLessonAccess(meta: LessonMeta): Promise<LessonAccessResult> {
  if (isFreeLesson(meta)) {
    return { status: "granted", access: grantFreeAccess(meta) };
  }

  const user = await getCurrentUser();
  await connection(); // request time, so the clock below is this request's (also with no Supabase config)
  const nowMs = Date.now();
  if (!user) {
    // The price comes from the shared cache: a signed-out visitor makes no auth or database call.
    return { status: "signed-out", offer: await getSharedOffer("lessons", nowMs), nowMs };
  }

  // Access and the (shared, cached) price at the same time.
  const [access, offer] = await Promise.all([hasActiveEntitlement(user.id, "lessons"), getSharedOffer("lessons", nowMs)]);
  if (access === "yes") {
    return { status: "granted", access: { grant: "lesson-access", lessonId: meta.id } };
  }
  if (access === "unknown") return { status: "unknown" };

  return { status: "unpaid", offer, nowMs };
}

/** Access helper returning LessonAccess if granted, or null if gated. Kept for backwards compatibility. */
export async function grantLessonAccess(meta: LessonMeta): Promise<LessonAccess | null> {
  const result = await checkLessonAccess(meta);
  return result.status === "granted" ? result.access : null;
}
