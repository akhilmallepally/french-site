import type { Metadata } from "next";
import Link from "next/link";
import { Fraunces, Inter } from "next/font/google";
import { Analytics } from "@vercel/analytics/next";
import { FounderBanner } from "@/components/founder-banner";
import { PlacementSync } from "@/components/placement-sync";
import { SiteNav } from "@/components/site-nav";
import { HAS_DIALOGUES } from "@/lib/has-dialogues";
import { prePaintScript } from "@/lib/founder-banner";
import { FOUNDER_ENDS_AT } from "@/lib/founder-constants";
import { PLACEMENT_PRE_PAINT } from "@/lib/placement-store";
import { ACCESS_KEY } from "@/lib/review-access";
import { SITE_NAME, SITE_URL } from "@/lib/seo";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const fraunces = Fraunces({ variable: "--font-fraunces", subsets: ["latin"] });

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: "French Properly: Learn French", template: "%s · French Properly" },
  description: "Clear, structured French lessons from A1 to C2.",
  // The image comes from app/opengraph-image.tsx. Pages that set openGraph use openGraph() from
  // lib/seo.ts, which keeps siteName, locale and the image.
  openGraph: {
    siteName: SITE_NAME,
    locale: "en_US",
    type: "website",
    title: "French Properly: Learn French",
    description: "Clear, structured French lessons from A1 to C2.",
    url: SITE_URL,
  },
  // Only the card type: Next.js fills the twitter title, description and image from each page's
  // openGraph, so a page's own title shows instead of the site's.
  twitter: { card: "summary_large_image" },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // suppressHydrationWarning: the banner's pre-paint script may set data-founder-banner on <html>.
    <html lang="en" className={`${inter.variable} ${fraunces.variable} h-full antialiased`} suppressHydrationWarning>
      <body className="flex min-h-full flex-col font-sans">
        {/* The founding-offer reminder. No data on the server, so pages stay static: fixed facts, a
            pre-paint script that hides it at once when it shouldn't show, and checks in the browser. */}
        <script dangerouslySetInnerHTML={{ __html: prePaintScript(FOUNDER_ENDS_AT, ACCESS_KEY) }} />
        {/* The placement-test prompts start hidden for a signed-in browser until it's known whether to show them. */}
        <script dangerouslySetInnerHTML={{ __html: PLACEMENT_PRE_PAINT }} />
        <FounderBanner />
        <header className="border-b border-border">
          <nav className="mx-auto flex max-w-5xl items-center justify-between px-4 sm:px-6 py-4">
            <Link href="/" className="font-serif text-lg min-[360px]:text-xl sm:text-2xl font-semibold tracking-tight">
              French Properly<span className="text-accent">.</span>
            </Link>

            <SiteNav dialogues={HAS_DIALOGUES} />
          </nav>
        </header>

        <div className="flex-1">{children}</div>

        <footer className="border-t border-border">
          <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-4 px-6 py-6 text-sm text-muted md:flex-row">
            <div>French Properly. Learn French, one lesson at a time.</div>
            <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2">
              <div aria-label="Learn" className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
                <span className="font-medium text-foreground">Learn:</span>
                <Link href="/lessons" className="transition-colors hover:text-accent">
                  Lessons
                </Link>
                <Link href="/reading" className="transition-colors hover:text-accent">
                  Reading
                </Link>
                <Link href="/conjugation" className="transition-colors hover:text-accent">
                  Conjugation
                </Link>
                <Link href="/tenses" className="transition-colors hover:text-accent">
                  Tenses
                </Link>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1">
                <Link href="/pricing" className="transition-colors hover:text-accent">
                  Pricing
                </Link>
                <Link href="/terms" className="transition-colors hover:text-accent">
                  Terms
                </Link>
                <Link href="/privacy" className="transition-colors hover:text-accent">
                  Privacy
                </Link>
                <Link href="/refund" className="transition-colors hover:text-accent">
                  Refund Policy
                </Link>
                <a href="mailto:support@frenchproperly.com" className="transition-colors hover:text-accent">
                  Contact
                </a>
              </div>
            </div>
          </div>
        </footer>
        {/* Vercel Web Analytics: page views only, no custom events. See the privacy page. */}
        <Analytics />
        {/* A placement result taken here while signed out is saved to the account that signs in. */}
        <PlacementSync />
      </body>
    </html>
  );
}
