"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import AuthButton from "@/components/auth-button";
import { READING_SECTION_NAME } from "@/lib/reading-name";

/** The desktop row ("Lessons" goes to /pricing, as before; Conjugation added in Prompt 99). */
const LINKS: { label: string; href: string }[] = [
  { label: "Lessons", href: "/pricing" },
  { label: "Progress", href: "/progress" },
  { label: READING_SECTION_NAME, href: "/reading" },
  { label: "Conjugation", href: "/conjugation" },
  { label: "Pricing", href: "/pricing" },
];

/** The menu below md (Prompt 93): Pricing sits outside it, as a button beside it. */
const MENU_LINKS: { label: string; href: string }[] = [
  { label: "Lessons", href: "/pricing" },
  { label: READING_SECTION_NAME, href: "/reading" },
  { label: "Practice", href: "/practice" },
  { label: "Conjugation", href: "/conjugation" },
  { label: "Daily review", href: "/review" },
  { label: "Progress", href: "/progress" },
];

const linkStyle = "text-sm font-medium text-muted transition-colors hover:text-accent";
const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

/**
 * The header's links and the account control. From md up, the links and the account control sit in a
 * row. Below md, the header shows a Pricing button and a menu button (both a fixed size, so nothing
 * shifts); the menu opens the other links and the account control in a panel over the page. It closes
 * on Esc (focus goes back to the button), on a click outside and on navigation.
 *
 * The account control is rendered once: the panel is `display: contents` from md up, so its account
 * row joins the desktop row exactly where it was, and only its link list is hidden there.
 */
export function SiteNav() {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const panelId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  // Close after any navigation (a link in the panel, back, forward).
  useEffect(() => setOpen(false), [pathname]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    const onPointer = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative flex items-center justify-end gap-2 md:gap-6">
      <ul className="hidden items-center gap-6 md:flex">
        {LINKS.map((l) => (
          <li key={l.label}>
            <Link href={l.href} className={linkStyle}>
              {l.label}
            </Link>
          </li>
        ))}
      </ul>
      <Link
        href="/pricing"
        className={`inline-flex min-h-11 shrink-0 items-center rounded-full bg-accent px-3.5 text-sm font-medium text-white transition hover:opacity-90 md:hidden ${focusRing}`}
      >
        Pricing
      </Link>
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((o) => !o)}
        className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-border bg-card text-foreground md:hidden ${focusRing}`}
      >
        <span className="sr-only">Menu</span>
        <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" className="h-5 w-5">
          {open ? <path d="M5 5l10 10M15 5L5 15" /> : <path d="M3.5 6h13M3.5 10h13M3.5 14h13" />}
        </svg>
      </button>
      {/* Not the `hidden` attribute: Tailwind makes it display: none !important, and md:contents must win. */}
      <div
        id={panelId}
        className={`${open ? "block" : "hidden"} absolute right-0 top-full z-40 mt-3 w-56 rounded-2xl border border-border bg-card p-2 shadow-lg sm:w-80 md:contents`}
      >
        <ul className="md:hidden">
          {MENU_LINKS.map((l) => (
            <li key={l.label}>
              <Link
                href={l.href}
                onClick={() => setOpen(false)}
                className={`flex min-h-11 items-center rounded-xl px-3 text-base font-medium text-foreground transition-colors hover:bg-background hover:text-accent ${focusRing}`}
              >
                {l.label}
              </Link>
            </li>
          ))}
        </ul>
        <div data-testid="menu-account" className="mt-1 flex min-h-11 items-center border-t border-border px-3 pt-1 md:contents">
          <AuthButton />
        </div>
      </div>
    </div>
  );
}
