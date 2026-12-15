import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { JsonLd } from "@/components/json-ld";
import { FreeReadingBody, GatedReadingBody, ReadingBodySkeleton } from "@/components/reading-body";
import { levelToSlug } from "@/lib/lessons";
import { LOCKED_CLASS } from "@/lib/lesson-preview";
import { getReadingMeta, listReadings, type ReadingMeta } from "@/lib/reading";
import { lengthLine, TEXT_TYPE_LABELS } from "@/lib/reading-labels";
import { READING_SECTION_NAME } from "@/lib/reading-name";
import { breadcrumbList, openGraph, readingResource } from "@/lib/seo";

type Props = PageProps<"/reading/[level]/[slug]">;

export function generateStaticParams() {
  return listReadings().map((r) => ({ level: levelToSlug(r.level), slug: r.slug }));
}

// Metadata only (title, description, level, type): the same for free and premium texts, so a premium
// text's questions and sentences never reach the page head.
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { level, slug } = await params;
  const meta = getReadingMeta(level, slug);
  if (!meta) return {};
  const title = `${meta.title} (${meta.level} reading)`;
  const description = `${meta.level} French reading, ${TEXT_TYPE_LABELS[meta.textType].toLowerCase()} of ${meta.words} words: ${meta.description}`;
  return {
    title,
    description,
    alternates: { canonical: meta.href },
    openGraph: openGraph({ title, description, url: meta.href, type: "article" }),
  };
}

// `params` is read inside <Suspense>, so the route's shell doesn't depend on one URL (Next.js's
// "URL data outside of Suspense" check in next dev). Every page is still prerendered, because
// generateStaticParams lists them all.
export default function ReadingTextPage({ params }: Props) {
  return (
    <Suspense fallback={<main className="mx-auto max-w-3xl px-6 py-12" />}>
      <ReadingTextView params={params} />
    </Suspense>
  );
}

async function ReadingTextView({ params }: { params: Props["params"] }) {
  const { level, slug } = await params;
  // The shell only ever sees metadata; the text and questions are loaded inside the body components.
  const meta = getReadingMeta(level, slug);
  if (!meta) notFound();
  const next = listReadings().find((r) => r.level === meta.level && r.order === meta.order + 1);
  const free = meta.access === "free";
  const jsonLd = [
    readingResource({
      title: meta.title,
      description: meta.description,
      level: meta.level,
      path: meta.href,
      words: meta.words,
      free,
      lockedSelector: free ? undefined : `.${LOCKED_CLASS}`,
    }),
    breadcrumbList([
      { name: READING_SECTION_NAME, path: "/reading" },
      { name: meta.title, path: meta.href },
    ]),
  ];

  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <JsonLd data={jsonLd} />
      <nav className="text-sm text-muted">
        <Link href="/reading" className="transition-colors hover:text-accent">
          {READING_SECTION_NAME}
        </Link>
        <span className="mx-2">/</span>
        <Link href={`/reading#${levelToSlug(meta.level)}`} className="transition-colors hover:text-accent">
          {meta.level}
        </Link>
      </nav>

      <header className="mt-6 border-b border-border pb-8">
        <div lang="fr" className="flex flex-wrap items-center gap-2">
          <span className="rounded-full border border-border bg-card px-3 py-1 text-xs font-medium text-muted">
            {meta.level} · Texte {meta.order}
          </span>
          <span className="rounded-full border border-border bg-card px-3 py-1 text-xs font-medium text-muted">{TEXT_TYPE_LABELS[meta.textType]}</span>
          {meta.access === "free" && (
            <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-900">Gratuit</span>
          )}
        </div>
        <h1 lang="fr" className="mt-4 font-serif text-4xl font-semibold tracking-tight sm:text-5xl">
          {meta.title}
        </h1>
        <p className="mt-3 text-lg text-muted">{meta.description}</p>
        <p lang="fr" className="mt-2 text-sm text-muted">
          {lengthLine(meta.words)}
        </p>
      </header>

      {meta.access === "free" ? (
        // Free: no request data, so the whole text is prerendered.
        <FreeReadingBody meta={meta} />
      ) : (
        // Premium: checked on the server at request time; the static shell holds only the skeleton.
        <Suspense fallback={<ReadingBodySkeleton words={meta.words} />}>
          <GatedReadingBody meta={meta} />
        </Suspense>
      )}

      {next && <NextText reading={next} />}
    </main>
  );
}

function NextText({ reading }: { reading: ReadingMeta }) {
  return (
    <nav className="mt-14 border-t border-border pt-8">
      <Link
        href={reading.href}
        className="group block rounded-2xl border border-border bg-card p-5 transition hover:-translate-y-0.5 hover:border-accent/40 hover:shadow-sm sm:ml-auto sm:max-w-sm sm:text-right"
      >
        <span lang="fr" className="text-xs font-medium uppercase tracking-wide text-muted">
          Texte suivant →
        </span>
        <p lang="fr" className="mt-1 font-serif text-lg font-semibold group-hover:text-accent">
          {reading.title}
        </p>
      </Link>
    </nav>
  );
}
