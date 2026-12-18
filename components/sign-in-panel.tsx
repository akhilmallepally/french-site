import Link from "next/link";
import { safeNext } from "@/lib/safe-next";
import { deadlineDate, formatPrice, TAX_ADDED_AT_CHECKOUT, yearlyOf, type PriceOffer } from "@/lib/pricing-offer";
import { OfferSwitch } from "@/components/founder-offer";

/** A paid dialogue's own words (owner's wording): dialogues are at every level, so no "B1 to C2". */
export const DIALOGUE_SIGN_IN_HEADING = "Sign in with Google to listen to this dialogue";
export const DIALOGUE_SIGN_IN_TEXT =
  "Free dialogues are open to everyone. Signing in with Google lets you unlock every dialogue, lesson and reading text, and you'll come straight back here.";

/** The TCF section's own heading (owner's wording, Prompt 165). */
export const TCF_SIGN_IN_HEADING = "Sign in with Google to continue your TCF preparation";
export const TCF_SIGN_IN_TEXT =
  "The housing topics are free. Signing in with Google lets you unlock the full TCF preparation, and you'll come straight back here.";

/** Shown instead of a gated lesson to signed-out visitors. Contains nothing from the locked body. */
export function SignInPanel({
  next,
  offer,
  nowMs,
  upcomingHeadings,
  dialogue = false,
  tcf = false,
}: {
  next: string;
  offer?: PriceOffer;
  nowMs?: number;
  upcomingHeadings?: string[];
  dialogue?: boolean;
  /** The TCF section: its own heading and sentence, then the price line. */
  tcf?: boolean;
}) {
  const href = `/sign-in?next=${encodeURIComponent(safeNext(next))}`;
  // The price for this request's time, from the same rules as the pricing card; none when it's
  // unavailable. After the switch (on the page's clock too) the yearly price, or "coming soon".
  const live = offer?.state === "founder";
  const price = live ? `${formatPrice(offer.chargeCents)} founding price until ${deadlineDate(offer.founderEndsAt)}, ` : "";
  const yearly = offer ? yearlyOf(offer) : null;
  const founderCopy = (
    <p className="mx-auto mt-3 max-w-md text-muted">
      A1 and A2 are completely free. Signing in with Google lets you unlock B1–C2 with a one-time payment ({price}all future
      written lessons and curriculum updates included), and you&apos;ll come straight back here.
    </p>
  );
  const soonCopy = (
    <p className="mx-auto mt-3 max-w-md text-muted">
      A1 and A2 are completely free. The founding offer for B1–C2 has ended, and a new plan is coming soon. Signing in
      with Google brings you straight back here.
    </p>
  );
  const yearlyCopy = yearly ? (
    <p className="mx-auto mt-3 max-w-md text-muted">
      A1 and A2 are completely free. Signing in with Google lets you unlock B1–C2 with yearly access (
      {formatPrice(yearly.chargeCents)} a year{TAX_ADDED_AT_CHECKOUT ? ", plus tax where applicable" : ""}; it renews automatically until you cancel), and
      you&apos;ll come straight back here.
    </p>
  ) : (
    soonCopy
  );
  // Under the dialogue text, the price alone, switching at the same moment; nothing when it's unknown.
  const priceLine = (text: string) => <p className="mx-auto mt-2 max-w-md text-sm text-muted">{text}</p>;
  const founderLine = live ? priceLine(`${formatPrice(offer.chargeCents)} founding price until ${deadlineDate(offer.founderEndsAt)}`) : null;
  const soonLine = priceLine("A new plan is coming soon.");
  const yearlyLine = yearly
    ? priceLine(
        `Yearly access: ${formatPrice(yearly.chargeCents)} a year${TAX_ADDED_AT_CHECKOUT ? ", plus tax where applicable" : ""}; it renews automatically until you cancel.`,
      )
    : soonLine;
  return (
    <section className="mt-8 rounded-2xl border border-border bg-card px-6 py-10 text-center sm:px-10">
      <p className="text-xs font-semibold uppercase tracking-widest text-accent">Google sign-in required</p>
      <h2 className="mt-3 font-serif text-2xl font-semibold sm:text-3xl">
        {tcf ? TCF_SIGN_IN_HEADING : dialogue ? DIALOGUE_SIGN_IN_HEADING : "Sign in with Google to read this lesson"}
      </h2>
      {upcomingHeadings && upcomingHeadings.length > 0 && (
        <p className="mx-auto mt-3 max-w-xl font-medium text-foreground">
          {`The rest of this lesson covers: ${upcomingHeadings.join("; ")}`}
        </p>
      )}
      {dialogue || tcf ? (
        <>
          <p className="mx-auto mt-3 max-w-md text-muted">{tcf ? TCF_SIGN_IN_TEXT : DIALOGUE_SIGN_IN_TEXT}</p>
          {offer && nowMs !== undefined && (
            <OfferSwitch offer={offer} nowMs={nowMs} founder={founderLine} yearly={yearlyLine} soon={soonLine} unavailable={founderLine} />
          )}
        </>
      ) : offer && nowMs !== undefined ? (
        <OfferSwitch offer={offer} nowMs={nowMs} founder={founderCopy} yearly={yearlyCopy} soon={soonCopy} unavailable={founderCopy} />
      ) : (
        founderCopy
      )}
      <Link
        href={href}
        prefetch={false}
        className="mt-6 inline-flex min-h-11 items-center justify-center rounded-full bg-accent px-6 py-2.5 font-medium text-white transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        Sign in to continue
      </Link>
    </section>
  );
}
