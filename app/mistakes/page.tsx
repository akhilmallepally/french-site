import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd } from "@/components/json-ld";
import { WrongRight } from "@/components/mistake-page";
import { listMistakes, MISTAKE_GROUPS } from "@/lib/mistakes";
import { breadcrumbList, pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Common French mistakes English speakers make",
  description: "Mistakes English speakers make in French, grouped by type: why each one happens, the rule, examples and a quick self-check. Free.",
  path: "/mistakes",
});

/** Every mistake page, grouped by type. Static and free. */
export default function MistakesPage() {
  const mistakes = listMistakes();
  return (
    <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <JsonLd data={breadcrumbList([{ name: "Common mistakes", path: "/mistakes" }])} />
      <h1 className="font-serif text-4xl font-semibold tracking-tight">Common mistakes</h1>
      <p className="mt-3 max-w-2xl text-muted">
        Errors that come from thinking in English. Each page explains why it happens, gives the rule and examples, and ends with a short check. All free.
      </p>
      {MISTAKE_GROUPS.map((g) => {
        const items = mistakes.filter((m) => m.group === g.key);
        if (!items.length) return null;
        return (
          <section key={g.key} id={g.key} aria-labelledby={`${g.key}-heading`} className="mt-10 scroll-mt-6">
            <h2 id={`${g.key}-heading`} className="font-serif text-2xl font-semibold">
              {g.name}
            </h2>
            <ul className="mt-3 divide-y divide-border rounded-2xl border border-border bg-card">
              {items.map((m) => (
                <li key={m.id} className="flex items-start justify-between gap-4 px-5 py-3.5" data-testid="mistake-item">
                  <div className="min-w-0">
                    <Link href={m.href} className="font-medium hover:text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                      {m.title}
                    </Link>
                    <p lang="fr" className="text-sm">
                      <WrongRight wrong={m.wrong} right={m.right} />
                    </p>
                  </div>
                  <span className="shrink-0 rounded-full border border-border bg-background px-2.5 py-0.5 text-xs font-medium text-muted">{m.level}</span>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </main>
  );
}
