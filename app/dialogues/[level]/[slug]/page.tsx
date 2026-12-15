import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { DialogueBodySkeleton, FreeDialogueBody, GatedDialogueBody } from "@/components/dialogue-body";
import { JsonLd } from "@/components/json-ld";
import { getDialogueMeta, listDialogues } from "@/lib/dialogues";
import { getLessonById, levelToSlug } from "@/lib/lessons";
import { LOCKED_CLASS } from "@/lib/lesson-preview";
import { breadcrumbList, dialogueResource, pageMetadata } from "@/lib/seo";

type Props = PageProps<"/dialogues/[level]/[slug]">;

export function generateStaticParams() {
  const params = listDialogues().map((d) => ({ level: levelToSlug(d.level), slug: d.slug }));
  // cacheComponents fails the build on an empty list, so before the first dialogue exists there's one
  // placeholder path, which is a 404 (lib/known-paths.ts doesn't list it).
  return params.length ? params : [{ level: "a1", slug: "__none__" }];
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { level, slug } = await params;
  const meta = getDialogueMeta(level, slug);
  if (!meta) return {};
  return pageMetadata({
    title: `${meta.title}: ${meta.level} French dialogue`,
    description: `${meta.setting} A ${meta.level} French dialogue with translation, audio buttons and questions.`,
    path: meta.href,
    type: "article",
  });
}

// `params` is read inside <Suspense>, so the route's shell doesn't depend on one URL (Next.js's
// "URL data outside of Suspense" check in next dev). Every dialogue is still prerendered, because
// generateStaticParams lists them all.
export default function DialoguePage({ params }: Props) {
  return (
    <Suspense fallback={<main className="mx-auto max-w-3xl px-6 py-12" />}>
      <DialogueView params={params} />
    </Suspense>
  );
}

async function DialogueView({ params }: { params: Props["params"] }) {
  const { level, slug } = await params;
  // The shell only sees metadata; the lines and questions are loaded inside the body components.
  const meta = getDialogueMeta(level, slug);
  if (!meta) notFound();
  const free = meta.access === "free";
  const next = listDialogues().find((d) => d.level === meta.level && d.order === meta.order + 1);
  const reuses = meta.lessons.map(getLessonById).filter((l) => !!l);

  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <JsonLd
        data={[
          dialogueResource({
            title: meta.title,
            description: meta.setting,
            level: meta.level,
            path: meta.href,
            free,
            lockedSelector: free ? undefined : `.${LOCKED_CLASS}`,
          }),
          breadcrumbList([
            { name: "Dialogues", path: "/dialogues" },
            { name: meta.level, path: `/dialogues/${levelToSlug(meta.level)}` },
            { name: meta.title, path: meta.href },
          ]),
        ]}
      />
      <nav className="text-sm text-muted">
        <Link href="/dialogues" className="transition-colors hover:text-accent">
          Dialogues
        </Link>
        <span className="mx-2">/</span>
        <Link href={`/dialogues/${levelToSlug(meta.level)}`} className="transition-colors hover:text-accent">
          {meta.level}
        </Link>
      </nav>

      <header className="mt-6 border-b border-border pb-8">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full border border-border bg-card px-3 py-1 text-xs font-medium text-muted">{meta.level}</span>
          {free && <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-900">Free</span>}
        </div>
        <h1 className="mt-4 font-serif text-4xl font-semibold tracking-tight">{meta.title}</h1>
        <p className="mt-3 text-lg text-muted">{meta.setting}</p>
        <p className="mt-2 text-sm text-muted">
          {meta.speakers.join(", ")}
          {meta.register !== "both" && (
            <>
              {" "}
              · they use <span lang="fr">{meta.register}</span>
            </>
          )}
        </p>
      </header>

      {free ? (
        <FreeDialogueBody meta={meta} />
      ) : (
        <Suspense fallback={<DialogueBodySkeleton lines={meta.exchanges * 2} />}>
          <GatedDialogueBody meta={meta} />
        </Suspense>
      )}

      {reuses.length > 0 && (
        <section aria-labelledby="reuses-heading" className="mt-14 border-t border-border pt-8">
          <h2 id="reuses-heading" className="font-serif text-2xl font-semibold">
            Lessons behind this dialogue
          </h2>
          <ul className="mt-3 space-y-2">
            {reuses.map((l) => (
              <li key={l.id}>
                <Link href={`/lessons/${levelToSlug(l.level)}/${l.slug}`} className="text-accent underline underline-offset-2">
                  {l.title}
                </Link>{" "}
                <span className="text-sm text-muted">({l.level})</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {next && (
        <nav className="mt-10">
          <Link href={next.href} className="group block rounded-2xl border border-border bg-card p-5 transition hover:border-accent/40 sm:ml-auto sm:max-w-sm sm:text-right">
            <span className="text-xs font-medium uppercase tracking-wide text-muted">Next dialogue →</span>
            <p className="mt-1 font-serif text-lg font-semibold group-hover:text-accent">{next.title}</p>
          </Link>
        </nav>
      )}
    </main>
  );
}
