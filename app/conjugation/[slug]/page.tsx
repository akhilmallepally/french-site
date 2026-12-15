import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ConjugationVerbAccess } from "@/components/conjugation-verb-access";
import { JsonLd } from "@/components/json-ld";
import { TENSES } from "@/lib/conjugation";
import { conjugationIndex, freeVerbTables, indexVerb, verbHref } from "@/lib/conjugation-data";
import { breadcrumbList, openGraph } from "@/lib/seo";

type Props = PageProps<"/conjugation/[slug]">;

export function generateStaticParams() {
  return conjugationIndex().verbs.map((v) => ({ slug: v.slug }));
}

// A free verb's page is indexable, with its free tenses. A premium verb's page holds only its name and
// the lock (filled in the browser), so it isn't indexed and isn't in the sitemap.
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const verb = indexVerb(slug);
  if (!verb) return {};
  if (!verb.free) return { title: `${verb.inf}: conjugation`, robots: { index: false, follow: true }, alternates: { canonical: verbHref(slug) } };
  const title = `${verb.inf} conjugation: présent and passé composé`;
  const description = `The conjugation of the French verb ${verb.inf} (${verb.en}) in the présent and the passé composé, with a trainer to practise it.`;
  return { title, description, alternates: { canonical: verbHref(slug) }, openGraph: openGraph({ title, description, url: verbHref(slug) }) };
}

// `params` is read inside <Suspense>, so the route's shell doesn't depend on one URL (Next.js's
// "URL data outside of Suspense" check in next dev). Every page is still prerendered, because
// generateStaticParams lists them all.
export default function ConjugationVerbPage({ params }: Props) {
  return (
    <Suspense fallback={<main className="mx-auto max-w-3xl px-6 py-12" />}>
      <ConjugationVerbView params={params} />
    </Suspense>
  );
}

async function ConjugationVerbView({ params }: { params: Props["params"] }) {
  const { slug } = await params;
  const verb = indexVerb(slug);
  if (!verb) notFound();
  const tables = verb.free ? freeVerbTables(slug) : null;
  const breadcrumbs = breadcrumbList([
    { name: "Conjugation", path: "/conjugation" },
    { name: verb.inf, path: verbHref(slug) },
  ]);

  return (
    <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <JsonLd data={breadcrumbs} />
      <nav className="text-sm text-muted">
        <Link href="/conjugation" className="transition-colors hover:text-accent">
          Conjugation
        </Link>
        <span className="mx-2">/</span>
        <span lang="fr">{verb.inf}</span>
      </nav>
      <header className="mt-6 border-b border-border pb-6">
        <h1 lang="fr" className="font-serif text-4xl font-semibold tracking-tight sm:text-5xl">
          {verb.inf}
        </h1>
        {tables ? (
          <p className="mt-3 text-lg text-muted">
            {tables.en} · <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-900">Free</span>
          </p>
        ) : (
          <p className="mt-3 text-lg text-muted">Conjugation in 13 tenses, from the présent to the subjonctif passé.</p>
        )}
      </header>

      {tables ? (
        <>
          <div className="mt-8 grid gap-6 sm:grid-cols-2">
            {tables.tenses.map((t) => {
              const info = TENSES.find((x) => x.id === t.id)!;
              return (
                <section key={t.id} aria-labelledby={`table-${t.id}`} className="rounded-2xl border border-border bg-card p-5">
                  <h2 id={`table-${t.id}`} className="font-serif text-xl font-semibold">
                    <span lang="fr">{info.name}</span> <span className="font-sans text-sm font-normal text-muted">· {info.en}</span>
                  </h2>
                  <ul lang="fr" className="mt-3 space-y-1.5 font-serif text-lg" data-testid="verb-table">
                    {t.cells.map((cell, i) => (
                      <li key={i}>{Array.isArray(cell) ? cell.join(" / ") : cell}</li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
          {tables.agreement.length > 0 && (
            <p className="mt-4 text-sm text-muted">
              In the passé composé, <span lang="fr">{tables.inf}</span> takes <span lang="fr">être</span>, so the past participle agrees
              with the subject: <span lang="fr" className="italic">{tables.agreement.join(", ")}</span>.
            </p>
          )}
          <div className="mt-8">
            <Link
              href={`/conjugation?verb=${slug}`}
              className="inline-flex min-h-11 items-center justify-center rounded-full bg-accent px-6 py-2.5 font-medium text-white transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              Practise
            </Link>
          </div>
        </>
      ) : (
        <div className="mt-8">
          <ConjugationVerbAccess slug={verb.slug} inf={verb.inf} />
        </div>
      )}
    </main>
  );
}
