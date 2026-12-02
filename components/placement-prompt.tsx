"use client";
// "Not sure where to start? Take the placement test" on the home page and /lessons (Prompt 97).
// Pages stay static: the line is in the HTML for signed-out visitors (and crawlers). With a session
// cookie, the layout's pre-paint script hides it until this component decides; it then stays hidden
// for a learner with access or a saved result. Its slot is always kept, so nothing shifts.
import Link from "next/link";
import { useEffect, useState } from "react";
import { getPlacementStatusAction } from "@/app/actions/placement";
import { PLACEMENT_SAVED_EVENT, promptHidden, rememberSavedAccount, savedAccountIs } from "@/lib/placement-store";
import { rememberAccess, rememberedAccess, sessionUser } from "@/lib/review-access";

export function PlacementPrompt({ className = "" }: { className?: string }) {
  // null until decided: the CSS default applies (shown, or hidden while a signed-in browser is checked).
  const [show, setShow] = useState<boolean | null>(null);

  useEffect(() => {
    let active = true;
    const hide = () => active && setShow(false);
    window.addEventListener(PLACEMENT_SAVED_EVENT, hide);
    const user = sessionUser();
    if (!user || rememberedAccess(user) || savedAccountIs(user)) {
      // Known at once (in a microtask, after the static first render).
      void Promise.resolve().then(() => active && setShow(!user));
    } else {
      getPlacementStatusAction()
        .then((s) => {
          if (!active) return;
          if (!s.signedIn) return setShow(true);
          if (s.access !== "unknown") rememberAccess(s.userId, s.access);
          if (s.saved && s.saved !== "unknown") rememberSavedAccount(s.userId);
          setShow(!promptHidden(s));
        })
        .catch(() => active && setShow(true));
    }
    return () => {
      active = false;
      window.removeEventListener(PLACEMENT_SAVED_EVENT, hide);
    };
  }, []);

  return (
    <p
      data-placement-prompt=""
      aria-hidden={show === false ? true : undefined}
      style={show === null ? undefined : { visibility: show ? "visible" : "hidden" }}
      className={`min-h-6 text-sm text-muted ${className}`}
    >
      Not sure where to start?{" "}
      <Link
        href="/placement"
        tabIndex={show === false ? -1 : undefined}
        className="font-medium text-accent underline underline-offset-4 hover:no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        Take the placement test
      </Link>
    </p>
  );
}
