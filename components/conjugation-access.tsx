"use client";
// Access for the conjugation pages (docs/plans/conjugation.md: the tables are public, premium verbs and
// tenses are locked in the page only). Pages stay static: signed out is "no" at once with no call;
// signed in, the last answer remembered on this device shows first, then the server's (getAccessAction).
// "unknown" (the check failed) shows the neutral state: neither the lock nor the content.
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { getAccessAction } from "@/app/actions/access";
import { FOUNDER_ENDS_AT } from "@/lib/founder-constants";
import { rememberAccess, rememberedAccess, sessionUser } from "@/lib/review-access";

export type ConjAccess = "checking" | "yes" | "no" | "unknown";

export function useConjugationAccess(): { access: ConjAccess; retry: () => void } {
  const [access, setAccess] = useState<ConjAccess>("checking");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    const user = sessionUser();
    if (!user) {
      void Promise.resolve().then(() => active && setAccess("no"));
      return () => {
        active = false;
      };
    }
    if (rememberedAccess(user)) void Promise.resolve().then(() => active && setAccess("yes"));
    getAccessAction()
      .then((r) => {
        if (!active) return;
        if (!r.signedIn) return setAccess("no");
        if (r.access === "unknown") return setAccess("unknown");
        rememberAccess(r.userId, r.access);
        setAccess(r.access ? "yes" : "no");
      })
      .catch(() => active && setAccess("unknown"));
    return () => {
      active = false;
    };
  }, [attempt]);

  const retry = useCallback(() => {
    setAccess("checking");
    setAttempt((n) => n + 1);
  }, []);
  return { access, retry };
}

/** "Lifetime access" during the founding offer, "Paid access" after it (read after mounting). */
function useLockLabel(): string {
  const [label, setLabel] = useState("Lifetime access");
  useEffect(() => {
    if (Date.now() >= Date.parse(FOUNDER_ENDS_AT)) setLabel("Paid access");
  }, []);
  return label;
}

const lockIcon = (
  <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className="h-3.5 w-3.5 shrink-0">
    <path fillRule="evenodd" d="M10 2a4 4 0 0 0-4 4v2H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V9a1 1 0 0 0-1-1h-1V6a4 4 0 0 0-4-4Zm2 6V6a2 2 0 1 0-4 0v2h4Z" clipRule="evenodd" />
  </svg>
);

/** The small lock badge, as on /practice and /reading. */
export function ConjLockBadge({ subject }: { subject: string }) {
  const label = useLockLabel();
  return (
    <span data-testid="access-lock" className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-border bg-background px-2 py-0.5 text-xs font-medium text-muted">
      {lockIcon}
      {label}
      <span className="sr-only"> needed for {subject}</span>
    </span>
  );
}

export const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

/**
 * What a learner sees instead of premium content: the lock and the usual link to /pricing; the
 * neutral "couldn't check" line with Retry; or nothing while checking (the box keeps its height).
 */
export function ConjLockPanel({ access, retry, what }: { access: Exclude<ConjAccess, "yes">; retry: () => void; what: string }) {
  const label = useLockLabel();
  return (
    <div className="flex min-h-28 flex-col items-center justify-center rounded-2xl border border-border bg-card px-5 py-6 text-center" data-testid="conjugation-locked" data-access={access}>
      {access === "no" && (
        <>
          <ConjLockBadge subject={what} />
          <p className="mt-3 max-w-md text-sm text-muted">
            {what} {label === "Lifetime access" ? "is part of lifetime access" : "is part of paid access"}.
          </p>
          <Link href="/pricing" className={`mt-3 text-sm font-medium text-accent underline-offset-2 hover:underline ${focusRing}`}>
            See pricing →
          </Link>
        </>
      )}
      {access === "unknown" && (
        <div role="status" data-testid="access-unknown">
          <p className="text-sm font-medium">Couldn&apos;t check your access</p>
          <p className="mt-1 text-xs text-muted">Please try again in a moment.</p>
          <button type="button" onClick={retry} className={`mt-3 inline-flex min-h-10 items-center rounded-full border border-border bg-background px-5 text-sm font-medium hover:border-accent/40 ${focusRing}`}>
            Retry
          </button>
        </div>
      )}
      {access === "checking" && <p className="text-sm text-muted">Checking your access…</p>}
    </div>
  );
}
