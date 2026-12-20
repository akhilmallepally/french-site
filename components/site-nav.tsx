"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment, useEffect, useId, useRef, useState } from "react";
import AuthButton from "@/components/auth-button";
import { READING_SECTION_NAME } from "@/lib/reading-name";
import { TCF_LAUNCHED } from "@/lib/tcf-launch";

/**
 * The desktop row shows from md while the TCF section is hidden, and from lg once it is launched (Prompt 183), because
 * the extra TCF menu needs the room. Every class string is written out in full, so Tailwind keeps both sets.
 */
const BP = TCF_LAUNCHED
  ? {
      wrap: "relative flex items-center justify-end gap-2 lg:gap-6",
      row: "hidden items-center gap-6 lg:flex",
      pricingPill: "inline-flex min-h-11 shrink-0 items-center rounded-full bg-accent px-3.5 text-sm font-medium text-white transition hover:opacity-90 lg:hidden",
      menuButton: "inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-border bg-card text-foreground lg:hidden",
      panel: "absolute right-0 top-full z-40 mt-3 w-56 rounded-2xl border border-border bg-card p-2 shadow-lg sm:w-80 lg:contents",
      menuList: "lg:hidden",
      account: "mt-1 flex min-h-11 items-center border-t border-border px-3 pt-1 lg:contents",
      more: "relative hidden lg:block",
    }
  : {
      wrap: "relative flex items-center justify-end gap-2 md:gap-6",
      row: "hidden items-center gap-6 md:flex",
      pricingPill: "inline-flex min-h-11 shrink-0 items-center rounded-full bg-accent px-3.5 text-sm font-medium text-white transition hover:opacity-90 md:hidden",
      menuButton: "inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-border bg-card text-foreground md:hidden",
      panel: "absolute right-0 top-full z-40 mt-3 w-56 rounded-2xl border border-border bg-card p-2 shadow-lg sm:w-80 md:contents",
      menuList: "md:hidden",
      account: "mt-1 flex min-h-11 items-center border-t border-border px-3 pt-1 md:contents",
      more: "relative hidden md:block",
    };

/** The desktop row, then More (Prompt 103), then the account control. */
const LINKS: { label: string; href: string }[] = [
  { label: "Lessons", href: "/lessons" },
  { label: READING_SECTION_NAME, href: "/reading" },
  { label: "Conjugation", href: "/conjugation" },
  { label: "Pricing", href: "/pricing" },
];

/** The desktop "More" dropdown, in this order (Prompt 103). */
const MORE_LINKS: { label: string; href: string }[] = [
  { label: "Tenses", href: "/tenses" },
  { label: "Common mistakes", href: "/mistakes" },
  { label: "Dialogues", href: "/dialogues" },
  { label: "Progress", href: "/progress" },
  { label: "Placement test", href: "/placement" },
  { label: "Daily review", href: "/review" },
];

/** The menu below md (Prompt 93): Pricing sits outside it, as a button beside it. */
const MENU_LINKS: { label: string; href: string }[] = [
  { label: "Lessons", href: "/lessons" },
  { label: READING_SECTION_NAME, href: "/reading" },
  { label: "Practice", href: "/practice" },
  { label: "Conjugation", href: "/conjugation" },
  { label: "Daily review", href: "/review" },
  { label: "Progress", href: "/progress" },
  { label: "Tenses", href: "/tenses" },
  { label: "Common mistakes", href: "/mistakes" },
  { label: "Dialogues", href: "/dialogues" },
  { label: "Placement test", href: "/placement" },
];

/**
 * The TCF dropdown (desktop) and group (menu), in this order (Prompt 182). Empty until the section is
 * launched: with TCF_LAUNCHED false nothing below renders, and the build keeps these strings out.
 * `exact`: the Overview is current only on its own page, not on every page below it.
 */
const TCF_LINKS: { label: string; href: string; exact?: boolean }[] = TCF_LAUNCHED
  ? [
      { label: "Overview", href: "/tcf/speaking", exact: true },
      { label: "Tâche 2: Asking for information", href: "/tcf/speaking/tache-2" },
      { label: "Tâche 3: Giving your opinion", href: "/tcf/speaking/tache-3" },
      { label: "20-day plan", href: "/tcf/speaking/plan" },
    ]
  : [];

const shown = (links: typeof MORE_LINKS, dialogues: boolean) => links.filter((l) => dialogues || l.href !== "/dialogues");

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
 *
 * `dialogues`: false while the site has none, and then neither menu links to them.
 */
export function SiteNav({ dialogues }: { dialogues: boolean }) {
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
    <div ref={rootRef} className={BP.wrap}>
      <ul className={BP.row}>
        {LINKS.map((l) => (
          <Fragment key={l.label}>
            {TCF_LAUNCHED && l.href === "/pricing" && (
              <li>
                <DropMenu label="TCF" pathname={pathname} links={TCF_LINKS} wide />
              </li>
            )}
            <li>
              <Link href={l.href} className={linkStyle}>
                {l.label}
              </Link>
            </li>
          </Fragment>
        ))}
      </ul>
      <DropMenu label="More" pathname={pathname} links={shown(MORE_LINKS, dialogues)} />
      <Link
        href="/pricing"
        className={`${BP.pricingPill} ${focusRing}`}
      >
        Pricing
      </Link>
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((o) => !o)}
        className={`${BP.menuButton} ${focusRing}`}
      >
        <span className="sr-only">Menu</span>
        <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" className="h-5 w-5">
          {open ? <path d="M5 5l10 10M15 5L5 15" /> : <path d="M3.5 6h13M3.5 10h13M3.5 14h13" />}
        </svg>
      </button>
      {/* Not the `hidden` attribute: Tailwind makes it display: none !important, and md:contents (lg:contents once launched) must win. */}
      <div
        id={panelId}
        className={`${open ? "block" : "hidden"} ${BP.panel}`}
      >
        <ul className={BP.menuList}>
          {shown(MENU_LINKS, dialogues).map((l) => (
            <Fragment key={l.label}>
              <li>
                <Link
                  href={l.href}
                  onClick={() => setOpen(false)}
                  className={`flex min-h-11 items-center rounded-xl px-3 text-base font-medium text-foreground transition-colors hover:bg-background hover:text-accent ${focusRing}`}
                >
                  {l.label}
                </Link>
              </li>
              {TCF_LAUNCHED && l.href === "/conjugation" && (
                <li>
                  <p className="px-3 pt-2 text-xs font-semibold uppercase tracking-widest text-accent">TCF</p>
                  <ul aria-label="TCF">
                    {TCF_LINKS.map((t) => (
                      <li key={t.href}>
                        <Link
                          href={t.href}
                          onClick={() => setOpen(false)}
                          className={`flex min-h-11 items-center rounded-xl px-3 text-base font-medium text-foreground transition-colors hover:bg-background hover:text-accent ${focusRing}`}
                        >
                          {t.label}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </li>
              )}
            </Fragment>
          ))}
        </ul>
        <div data-testid="menu-account" className={BP.account}>
          <AuthButton />
        </div>
      </div>
    </div>
  );
}

const isActive = (pathname: string, href: string, exact = false) => pathname === href || (!exact && pathname.startsWith(`${href}/`));

/**
 * A desktop dropdown (md and up), used for "More" and, once the TCF section is launched, for "TCF": a disclosure button and a list of links. The button opens it
 * on click, Enter or Space; Esc closes it and puts focus back on the button; a click outside, focus
 * leaving it, or a navigation closes it. The current page is marked (aria-current) in the list, and the
 * button is coloured while one of its pages is open. The list stays in the markup, hidden, when closed.
 */
function DropMenu({ label, pathname, links, wide = false }: { label: string; pathname: string; links: { label: string; href: string; exact?: boolean }[]; wide?: boolean }) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const current = links.some((l) => isActive(pathname, l.href, l.exact));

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
    <div
      ref={rootRef}
      className={BP.more}
      onBlur={(e) => {
        if (open && e.relatedTarget && !e.currentTarget.contains(e.relatedTarget as Node)) setOpen(false);
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((o) => !o)}
        className={`inline-flex items-center gap-1 rounded text-sm font-medium transition-colors hover:text-accent ${current ? "text-accent" : "text-muted"} ${focusRing}`}
      >
        {label}
        <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`}>
          <path d="M5.5 8l4.5 4.5L14.5 8" />
        </svg>
      </button>
      <ul
        id={listId}
        className={`${open ? "block" : "hidden"} absolute right-0 top-full z-40 mt-3 ${wide ? "w-72" : "w-52"} rounded-2xl border border-border bg-card p-2 shadow-lg`}
      >
        {links.map((l) => {
          const active = isActive(pathname, l.href, l.exact);
          return (
            <li key={l.href}>
              <Link
                href={l.href}
                aria-current={active ? "page" : undefined}
                onClick={() => setOpen(false)}
                className={`flex min-h-10 items-center rounded-xl px-3 text-sm font-medium transition-colors hover:bg-background hover:text-accent ${active ? "bg-background text-accent" : "text-foreground"} ${focusRing}`}
              >
                {l.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
