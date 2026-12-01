// The lock shown next to paid content in a list (/practice levels, /reading texts). Server component.
// One sign-in check and one access check per request, however many locks ask; each lock sits in a
// slot of fixed size, so nothing moves when it streams in.
import { cache } from "react";
import { connection } from "next/server";
import { AccessUnknownInline } from "@/components/access-unknown";
import { OfferSwitch } from "@/components/founder-offer";
import { getCurrentUser } from "@/lib/current-user";
import { hasActiveEntitlement, type AccessState } from "@/lib/purchases";
import { getSharedOffer } from "@/lib/shared-pricing";
import type { PriceOffer } from "@/lib/pricing-offer";

const paidAccess = cache(async (): Promise<AccessState> => {
  const user = await getCurrentUser();
  return user ? hasActiveEntitlement(user.id, "lessons") : "no";
});

// The offer for this request's time, for the lock's wording (lifetime before the switch, yearly after).
const lockOffer = cache(async (): Promise<{ offer: PriceOffer; nowMs: number }> => {
  await connection();
  const nowMs = Date.now();
  return { offer: await getSharedOffer("lessons", nowMs), nowMs };
});

/** A lock for learners without access; `subject` names what it locks, for screen readers. Render inside <Suspense>. */
export async function AccessLock({ subject }: { subject: string }) {
  const access = await paidAccess();
  if (access === "unknown") return <LockSlot subject={subject} locked="unknown" />;
  if (access === "yes") return <LockSlot subject={subject} locked={false} />;
  const { offer, nowMs } = await lockOffer();
  return <LockSlot subject={subject} locked={true} offer={offer} nowMs={nowMs} />;
}

/** The lock's slot: the same size whether it's empty (fallback, access) or holds the lock. */
export function LockSlot({ subject, locked, offer, nowMs }: { subject: string; locked: boolean | null | "unknown"; offer?: PriceOffer; nowMs?: number }) {
  if (locked === "unknown") {
    return (
      <span className="inline-flex h-6 min-w-[8.5rem] items-center">
        <AccessUnknownInline />
      </span>
    );
  }
  const label = (text: string) => (
    <span>
      {text}
      <span className="sr-only"> needed for {subject}</span>
    </span>
  );
  return (
    <span className="inline-flex h-6 min-w-[8.5rem] items-center text-xs font-medium text-muted">
      {locked && (
        <span data-testid="access-lock" className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-2.5 py-0.5">
          <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className="h-3.5 w-3.5">
            <path fillRule="evenodd" d="M10 2a4 4 0 0 0-4 4v2H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V9a1 1 0 0 0-1-1h-1V6a4 4 0 0 0-4-4Zm2 6V6a2 2 0 1 0-4 0v2h4Z" clipRule="evenodd" />
          </svg>
          {offer && nowMs !== undefined ? (
            <OfferSwitch offer={offer} nowMs={nowMs} founder={label("Lifetime access")} yearly={label("Yearly access")} soon={label("Paid access")} />
          ) : (
            label("Lifetime access")
          )}
        </span>
      )}
    </span>
  );
}
