// The price on /tcf: the shared, cached price (lib/shared-pricing.ts) through the pricing card's own
// component, read at request time so the page itself stays static. Server component.
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { FounderPrice } from "@/components/founder-offer";
import { getSharedOffer } from "@/lib/shared-pricing";

/** The offer for this request's time, read outside render (as on /pricing). */
async function requestOffer() {
  await connection();
  const nowMs = Date.now();
  return { offer: await getSharedOffer("lessons", nowMs), nowMs };
}

async function Price() {
  const { offer, nowMs } = await requestOffer();
  return offer.state === "unavailable" ? null : <FounderPrice offer={offer} nowMs={nowMs} />;
}

export function TcfPrice() {
  return (
    <div className="mt-3 rounded-2xl border border-border bg-card p-5">
      <p className="text-muted">The rest of the TCF preparation is part of full access, with every paid lesson, reading text and dialogue.</p>
      <Suspense fallback={<div aria-hidden="true" className="mt-6 h-24 animate-pulse rounded-md bg-border/60" />}>
        <Price />
      </Suspense>
      <p className="mt-4">
        <Link href="/pricing" className="text-accent underline underline-offset-2">
          See pricing
        </Link>
      </p>
    </div>
  );
}
