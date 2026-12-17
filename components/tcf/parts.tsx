// Small pieces shared by the /tcf pages. Server components.
import Link from "next/link";
import type { ReactNode } from "react";
import { ComingSoon } from "@/components/lesson-ui";
import { getLessonById, levelToSlug } from "@/lib/lessons";

export function Crumbs({ items }: { items: { name: string; href: string }[] }) {
  return (
    <nav className="text-sm text-muted">
      {items.map((it, i) => (
        <span key={it.href}>
          {i > 0 && <span className="mx-2">/</span>}
          <Link href={it.href} className="transition-colors hover:text-accent">
            {it.name}
          </Link>
        </span>
      ))}
    </nav>
  );
}

export function PageHeader({ title, intro, free }: { title: string; intro: ReactNode; free?: boolean }) {
  return (
    <header className="mt-6 border-b border-border pb-8">
      {free && <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-900">Free</span>}
      <h1 className="mt-4 font-serif text-4xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-3 text-lg text-muted">{intro}</p>
    </header>
  );
}

/** A card for one tool or part. With no `href`, it isn't built yet: no link, a "Coming soon" badge. */
export function ToolCard({ title, text, href }: { title: string; text: string; href?: string }) {
  const body = (
    <>
      <p className="flex flex-wrap items-center justify-between gap-2">
        <span className={`font-serif text-lg font-semibold ${href ? "group-hover:text-accent" : "text-muted"}`}>{title}</span>
        {!href && <ComingSoon />}
      </p>
      <p className="mt-1 text-sm text-muted">{text}</p>
    </>
  );
  return href ? (
    <Link href={href} className="group block rounded-2xl border border-border bg-card p-5 transition hover:border-accent/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
      {body}
    </Link>
  ) : (
    <div className="rounded-2xl border border-dashed border-border bg-card/50 p-5">{body}</div>
  );
}

export function LessonsBehind({ ids }: { ids: string[] }) {
  const lessons = ids.map(getLessonById).filter((l) => !!l);
  if (!lessons.length) return null;
  return (
    <section aria-labelledby="behind-heading" className="mt-14 border-t border-border pt-8">
      <h2 id="behind-heading" className="font-serif text-2xl font-semibold">
        Lessons behind this
      </h2>
      <ul className="mt-3 space-y-2">
        {lessons.map((l) => (
          <li key={l.id}>
            <Link href={`/lessons/${levelToSlug(l.level)}/${l.slug}`} className="text-accent underline underline-offset-2">
              {l.title}
            </Link>{" "}
            <span className="text-sm text-muted">({l.level})</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
