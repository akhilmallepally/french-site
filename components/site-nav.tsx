"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import AuthButton from "@/components/auth-button";
import { READING_SECTION_NAME } from "@/lib/reading-name";

/** The header links, with their targets unchanged ("Lessons" goes to /pricing, as before). */
const LINKS: { label: string; href: string }[] = [
  { label: "Lessons", href: "/pricing" },
  { label: "Progress", href: "/progress" },
  { label: READING_SECTION_NAME, href: "/reading" },
  { label: "Pricing", href: "/pricing" },
];

const linkStyle = "text-sm font-medium text-muted transition-colors hover:text-accent";
const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

/**
 * The header's links and the account control. From md up, the links sit in a row. Below md, a menu
 * button (always the same size, so nothing shifts) opens them in a panel over the page: it closes on
 * Esc (focus goes back to the button), on a click outside and on navigation. The account control stays
 * visible at every size.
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
    <div ref={rootRef} className="relative flex items-center justify-end gap-3 md:gap-6">
      <ul className="hidden items-center gap-6 md:flex">
        {LINKS.map((l) => (
          <li key={l.label}>
            <Link href={l.href} className={linkStyle}>
              {l.label}
            </Link>
          </li>
        ))}
      </ul>
      <AuthButton />
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((o) => !o)}
        className={`inline-flex h-11 w-11 items-center justify-center rounded-full border border-border bg-card text-foreground md:hidden ${focusRing}`}
      >
        <span className="sr-only">Menu</span>
        <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" className="h-5 w-5">
          {open ? <path d="M5 5l10 10M15 5L5 15" /> : <path d="M3.5 6h13M3.5 10h13M3.5 14h13" />}
        </svg>
      </button>
      <div id={panelId} hidden={!open} className="absolute right-0 top-full z-40 mt-3 w-56 rounded-2xl border border-border bg-card p-2 shadow-lg md:hidden">
        <ul>
          {LINKS.map((l) => (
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
      </div>
    </div>
  );
}
