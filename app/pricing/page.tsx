import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { getCurrentUser } from "@/lib/auth";
import { getAccessDetails, hasActiveEntitlement } from "@/lib/purchases";
import { getSharedOffer, getSharedPricing } from "@/lib/shared-pricing";
import { FounderBuy, FounderPrice, OfferSwitch } from "@/components/founder-offer";
import { AccessUnknown } from "@/components/access-unknown";
import { PricingUnavailable } from "@/components/price-offer";
import { getPriceOffer, type PriceOffer } from "@/lib/pricing-offer";
import { accessLine } from "@/lib/access-wording";
import { introductoryFeatures, paidFeatures, PAID_LAST_FEATURE, PAID_LEAD_IN } from "@/lib/plan-features";
import { HAS_DIALOGUES } from "@/lib/has-dialogues";
import { TCF_LAUNCHED } from "@/lib/tcf-launch";
import { JsonLd } from "@/components/json-ld";
import { faqPage, pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Pricing",
  description:
    "A1 and A2 are free forever. B1–C2: a one-time payment for lifetime access during the founding offer (until 31 December 2026), then yearly access.",
  path: "/pricing",
});

// The FAQ: shown on the page and, as plain text, in its FAQPage structured data, so the two can't differ.
type FaqPart = string | { text: string; href: string };
const FAQ: { question: string; answer: FaqPart[] }[] = [
  {
    question: "Is it a one-time payment or a subscription?",
    answer: [
      "Until 31 December 2026 (11:59 a.m. ET), or until the founder places are taken if that comes first, B1–C2 is a one-time payment for lifetime access, with no recurring charges. After that, new learners get yearly access: a subscription that renews automatically each year until you cancel. Cancel any time, and your access runs to the end of the year you've paid for. Everyone who already has lifetime access keeps it.",
    ],
  },
  {
    question: "What is your refund policy?",
    answer: [
      "Because all introductory lessons across A1 and A2 are free to try without payment, lifetime purchases and yearly subscription payments for B1–C2 are final once unlocked, except for duplicate charges or where required by law. A refund ends access at once. Cancelling a subscription isn't a refund: it stops the next renewal, and access runs to the end of the paid year. Read our ",
      { text: "Refund Policy", href: "/refund" },
      ".",
    ],
  },
  {
    question: "Why are A1 and A2 free?",
    answer: [
      "We believe anyone should be able to try learning French without entering payment information or creating an account. You can complete all 105 introductory lessons completely free.",
    ],
  },
  {
    question: "Who handles payment processing?",
    answer: [
      "Payments are securely processed through our Merchant of Record, handling all international taxes, currency conversions, and receipts. We never see or store your payment card details.",
    ],
  },
  {
    question: "How can I contact you?",
    answer: [
      "Email us at ",
      { text: "support@frenchproperly.com", href: "mailto:support@frenchproperly.com" },
      ". We'd love to hear from you, whether you have a question, found a problem, have an idea for a new feature, or just want to tell us what you find useful. Your feedback helps us make French Properly better.",
    ],
  },
];

const FAQ_JSON_LD = faqPage(
  FAQ.map((f) => ({ question: f.question, answer: f.answer.map((p) => (typeof p === "string" ? p : p.text)).join("") })),
);

export default function PricingPage() {
  return (
    <main className="mx-auto max-w-5xl px-6 py-16">
      <JsonLd data={FAQ_JSON_LD} />
      <header className="mx-auto max-w-2xl text-center">
        <p className="text-xs font-semibold uppercase tracking-widest text-accent">Transparent Pricing</p>
        <h1 className="mt-3 font-serif text-4xl font-semibold tracking-tight sm:text-5xl">
          Learn French properly, at your own pace.
        </h1>
        <p className="mt-4 text-lg text-muted">
          <SharedSwitch
            founder={<>A1 and A2 are free for everyone, forever. Unlock intermediate to mastery levels (B1 to C2) with a single one-time payment.</>}
            yearly={<>A1 and A2 are free for everyone, forever. Unlock intermediate to mastery levels (B1 to C2) with yearly access.</>}
            soon={<>A1 and A2 are free for everyone, forever. A new plan for B1 to C2 is coming soon.</>}
          />
        </p>
      </header>

      {/* Pricing comparison cards */}
      <div className="mt-12 grid gap-8 md:grid-cols-2">
        {/* Free Plan */}
        <section className="flex flex-col justify-between rounded-2xl border border-border bg-card p-8">
          <div>
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-2xl font-semibold">Introductory</h2>
              <span className="rounded-full border border-border bg-background px-3 py-1 text-xs font-medium text-muted">
                Free Forever
              </span>
            </div>
            <p className="mt-2 text-sm text-muted">
              Master French fundamentals from greetings to routine conversation.
            </p>
            <div className="mt-6 flex items-baseline gap-1">
              <span className="font-serif text-4xl font-semibold">$0</span>
              <span className="text-sm text-muted">no account needed</span>
            </div>

            <ul className="mt-8 space-y-3 text-sm text-muted">
              {[...introductoryFeatures(HAS_DIALOGUES), ...(TCF_LAUNCHED ? [TCF_FREE_FEATURE] : [])].map((f) => (
                <CheckItem key={f}>{f}</CheckItem>
              ))}
            </ul>
          </div>

          <div className="mt-8">
            <Link
              href="/lessons/a1"
              className="inline-flex min-h-11 w-full items-center justify-center rounded-full border border-border bg-background px-6 py-2.5 font-medium transition hover:border-accent/40"
            >
              Start Free Lessons
            </Link>
          </div>
        </section>

        {/* Lifetime Plan */}
        <LifetimePlanCard />
      </div>

      {/* Trust & FAQ section */}
      <section className="mt-16 rounded-2xl border border-border bg-card p-8 sm:p-10">
        <h2 className="font-serif text-2xl font-semibold tracking-tight">Frequently Asked Questions</h2>
        <div className="mt-6 grid gap-6 sm:grid-cols-2">
          {FAQ.map((item) => (
            <div key={item.question}>
              <h3 className="font-semibold text-foreground">{item.question}</h3>
              <p className="mt-1 text-sm text-muted">
                {item.answer.map((part, i) =>
                  typeof part === "string" ? (
                    part
                  ) : part.href.startsWith("mailto:") ? (
                    <a key={i} href={part.href} className="underline underline-offset-2 hover:text-accent">
                      {part.text}
                    </a>
                  ) : (
                    <Link key={i} href={part.href} className="underline underline-offset-2 hover:text-accent">
                      {part.text}
                    </Link>
                  ),
                )}
              </p>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}

/**
 * Copy that follows the offer (Prompt 80): one of three server-rendered children, chosen for the time
 * the shared price was read and then on the browser's clock, so an open page switches at the
 * deadline. From the shared cache, so it's in the static shell when warm; the founder copy stands in
 * while it streams. With pricing unreadable, the browser's clock picks founder or "coming soon".
 */
function SharedSwitch(props: { founder: ReactNode; yearly: ReactNode; soon: ReactNode }) {
  return (
    <Suspense fallback={props.founder}>
      <SharedSwitchSlot {...props} />
    </Suspense>
  );
}

async function SharedSwitchSlot({ founder, yearly, soon }: { founder: ReactNode; yearly: ReactNode; soon: ReactNode }) {
  const shared = await getSharedPricing("lessons");
  const offer: PriceOffer = shared.ok ? getPriceOffer(shared.pricing, shared.readAtMs) : { state: "unavailable" };
  // An unreadable price has no read time: 0 renders the founder copy first, then the browser's clock decides.
  return <OfferSwitch offer={offer} nowMs={shared.ok ? shared.readAtMs : 0} founder={founder} yearly={yearly} soon={soon} />;
}

/** The price's place while it loads (only when the shared price wasn't in the prerender). Same size as the price. */
function PricePlaceholder() {
  return (
    <div aria-hidden="true">
      <div className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="flex items-center gap-3">
          <span className="block h-10 w-14 animate-pulse rounded-md bg-border/60" />
          <span className="block h-7 w-11 animate-pulse rounded-md bg-border/60" />
        </span>
        <span className="text-sm text-muted">one-time · lifetime access</span>
      </div>
      <div className="mt-2 h-5 w-64 max-w-full animate-pulse rounded-md bg-border/60" />
      <div className="mt-1 h-5 w-48 max-w-full animate-pulse rounded-md bg-border/60" />
      <div className="mt-3 h-10 w-56 max-w-full animate-pulse rounded-md bg-border/60" />
    </div>
  );
}

/** The visitor's button while it loads. */
function ActionPlaceholder() {
  return <div aria-hidden="true" className="h-11 w-full animate-pulse rounded-full bg-border/60" />;
}

/**
 * The price everyone sees, from the shared cache (lib/shared-pricing.ts): in the static shell when
 * warm. It's decided for the time the price was read; the browser checks again on its own clock and
 * counts down, switching to the ended state at the deadline.
 */
async function LifetimePrice() {
  const shared = await getSharedPricing("lessons");
  if (!shared.ok) return null;
  const offer = getPriceOffer(shared.pricing, shared.readAtMs);
  if (offer.state === "unavailable") return null;
  return <FounderPrice offer={offer} nowMs={shared.readAtMs} ribbon />;
}

/** The offer for this request's time (read at request time, outside render, so the clock isn't read during render). */
async function requestOffer() {
  await connection();
  const nowMs = Date.now();
  return { offer: await getSharedOffer("lessons", nowMs), nowMs };
}

/**
 * The per-visitor part: a sign-in link, the buy button, or the learner's access line ("You have
 * lifetime access!", or a subscriber's renewal or end date, or a payment problem). Signed-out
 * visitors make no auth or entitlement call (getCurrentUser answers from the missing cookie). When
 * the access check fails, "Couldn't check your access" with Retry: never the buy button.
 */
async function LifetimeAction() {
  const user = await getCurrentUser();
  const { offer, nowMs } = await requestOffer();
  const access = user ? await hasActiveEntitlement(user.id, "lessons") : "no";
  if (access === "unknown") return <AccessUnknown compact />;
  const details = user && access === "yes" ? await getAccessDetails(user.id, "lessons") : null;
  const line = details?.state === "yes" ? accessLine(details) : null;
  return access === "yes" ? (
    <div className="rounded-xl border border-accent/20 bg-accent/5 p-4 text-center" data-testid="access-line">
      {line?.href ? (
        <Link href={line.href} className="text-sm font-medium text-red-700 underline underline-offset-2 dark:text-red-400">
          {line.text}
        </Link>
      ) : (
        <p className="text-sm font-medium text-accent">{line?.text ?? "You have full access."}</p>
      )}
      <Link
        href="/lessons/b1"
        className="mt-3 inline-flex min-h-10 w-full items-center justify-center rounded-full bg-accent px-6 py-2 text-sm font-medium text-white transition hover:opacity-90"
      >
        Continue Learning
      </Link>
    </div>
  ) : offer.state === "unavailable" ? (
    <PricingUnavailable id="pricing-unavailable" />
  ) : (
    <FounderBuy offer={offer} nowMs={nowMs} signedIn={!!user} />
  );
}

/**
 * The lifetime card. Its frame is static. The price (with the ribbon) comes from the shared cache, so
 * it's in the prerendered page with the free card; only the visitor's button streams, in a slot whose
 * height is reserved. If pricing can't be read, the price is left out and the button is disabled
 * (checkout refuses too), and that state is never cached.
 */
function LifetimePlanCard() {

  return (
    <section className="relative flex flex-col justify-between rounded-2xl border-2 border-accent bg-card p-8 shadow-sm">

      <div>
        <SharedSwitch
          founder={<PlanHeading title="Lifetime Access" badge="One-Time Payment" />}
          yearly={<PlanHeading title="Yearly Access" badge="Renews Yearly" />}
          soon={<PlanHeading title="Yearly Access" badge="Coming Soon" />}
        />
        <p className="mt-2 text-sm text-muted">
          Everything from intermediate conversation to literary mastery.
        </p>
        <Suspense fallback={<PricePlaceholder />}>
          <LifetimePrice />
        </Suspense>

        <ul className="mt-8 space-y-3 text-sm text-muted">
          <li className="font-semibold text-foreground">{PAID_LEAD_IN}</li>
          {withTcfFeature(paidFeatures(HAS_DIALOGUES)).map((f) => (
            <CheckItem key={f}>{f}</CheckItem>
          ))}
          <CheckItem>
            <SharedSwitch founder={<>{PAID_LAST_FEATURE.founder}</>} yearly={<>{PAID_LAST_FEATURE.yearly}</>} soon={<>{PAID_LAST_FEATURE.soon}</>} />
          </CheckItem>
        </ul>
      </div>

      {/* Tall enough for the access line or the access-unknown box, so whichever answer streams in, nothing moves. */}
      <div className="mt-8 flex min-h-[6.75rem] flex-col justify-end">
        <Suspense fallback={<ActionPlaceholder />}>
          <LifetimeAction />
        </Suspense>
      </div>
    </section>
  );
}

/** The TCF bullets (Prompt 182). Both show only once the TCF section is launched. */
const TCF_FREE_FEATURE = "Two free TCF topics: renting a flat, and city or town life";
const TCF_PAID_FEATURE = "TCF speaking prep for Tâches 2 and 3: phrases, model answers and a timed simulator";

/** The paid bullets with the TCF one after the dialogue bullet (or, with no dialogues, the reading bullet). */
function withTcfFeature(features: string[]): string[] {
  if (!TCF_LAUNCHED) return features;
  let at = features.findIndex((f) => f.startsWith("Listening dialogues"));
  if (at < 0) at = features.findIndex((f) => /^All \d+ reading texts/.test(f));
  return at < 0 ? [...features, TCF_PAID_FEATURE] : [...features.slice(0, at + 1), TCF_PAID_FEATURE, ...features.slice(at + 1)];
}

/** One bullet on a pricing card, with its check mark (the wording is in lib/plan-features.ts). */
function CheckItem({ children }: { children: ReactNode }) {
  return (
    <li className="flex items-center gap-3">
      <svg className="h-4 w-4 shrink-0 text-accent" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
        <path
          fillRule="evenodd"
          d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
          clipRule="evenodd"
        />
      </svg>
      <span>{children}</span>
    </li>
  );
}

/** The paid card's title and badge: lifetime before the switch, yearly after it. */
function PlanHeading({ title, badge }: { title: string; badge: string }) {
  return (
    <div className="flex items-center justify-between">
      <h2 className="font-serif text-2xl font-semibold">{title}</h2>
      <span className="rounded-full border border-accent/20 bg-accent/10 px-3 py-1 text-xs font-semibold text-accent">{badge}</span>
    </div>
  );
}
