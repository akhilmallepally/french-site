import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ExercisePlayer } from "@/components/exercise-player";
import { JsonLd } from "@/components/json-ld";
import { MistakeBody, WrongRight } from "@/components/mistake-page";
import { getLessonById, levelToSlug } from "@/lib/lessons";
import { getMistake, listMistakes, MISTAKE_GROUPS, relatedMistakes } from "@/lib/mistakes";
import { breadcrumbList, mistakeResource, pageMetadata } from "@/lib/seo";

type Props = PageProps<"/mistakes/[slug]">;

export function generateStaticParams() {
  return listMistakes().map((m) => ({ slug: m.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const m = getMistake((await params).slug);
  if (!m) return {};
  return pageMetadata({ title: m.seoTitle, description: m.description, path: m.href, type: "article" });
}

// `params` is read inside <Suspense>, so the route's shell doesn't depend on one URL (Next.js's
// "URL data outside of Suspense" check in next dev). Every page is still prerendered, because
// generateStaticParams lists them all.
export default function MistakePage({ params }: Props) {
  return (
    <Suspense fallback={<main className="mx-auto max-w-3xl px-6 py-12" />}>
      <MistakeView params={params} />
    </Suspense>
  );
}

async function MistakeView({ params }: { params: Props["params"] }) {
  const m = getMistake((await params).slug);
  if (!m) notFound();
  const group = MISTAKE_GROUPS.find((g) => g.key === m.group)!;
  const lesson = m.lesson ? getLessonById(m.lesson) : null;
  const related = relatedMistakes(m);

  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <JsonLd
        data={[
          mistakeResource({ title: m.title, description: m.description, level: m.level, path: m.href }),
          breadcrumbList([{ name: "Common mistakes", path: "/mistakes" }, { name: m.title, path: m.href }]),
        ]}
      />
      <nav className="text-sm text-muted">
        <Link href="/mistakes" className="transition-colors hover:text-accent">
          Common mistakes
        </Link>
        <span className="mx-2">/</span>
        <Link href={`/mistakes#${m.group}`} className="transition-colors hover:text-accent">
          {group.name}
        </Link>
      </nav>

      <header className="mt-6 border-b border-border pb-8">
        <span className="rounded-full border border-border bg-card px-3 py-1 text-xs font-medium text-muted">{m.level}</span>
        <h1 lang="fr" className="mt-4 font-serif text-3xl font-semibold tracking-tight sm:text-4xl">
          <WrongRight wrong={m.wrong} right={m.right} />
        </h1>
        <p className="mt-3 text-lg text-muted">{m.title}</p>
      </header>

      <MistakeBody mistake={m} />

      {/* Never saved: no progress, no sync (record={false}). */}
      <ExercisePlayer key={m.id} lessonId={m.id} exercises={m.exercises} record={false} heading="Check yourself" />

      <section aria-labelledby="more-heading" className="mt-14 border-t border-border pt-8">
        <h2 id="more-heading" className="font-serif text-2xl font-semibold">
          Go further
        </h2>
        <p className="mt-3">
          {lesson ? (
            <>
              The lesson behind this:{" "}
              <Link href={`/lessons/${levelToSlug(lesson.level)}/${lesson.slug}`} className="font-medium text-accent underline underline-offset-2">
                {lesson.title}
              </Link>{" "}
              ({lesson.level})
            </>
          ) : (
            <Link href={`/lessons/${levelToSlug(m.level)}`} className="font-medium text-accent underline underline-offset-2">
              All {m.level} lessons
            </Link>
          )}
        </p>
        {related.length > 0 && (
          <ul className="mt-4 space-y-2">
            {related.map((r) => (
              <li key={r.id}>
                <Link href={r.href} className="hover:text-accent hover:underline">
                  {r.title}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
