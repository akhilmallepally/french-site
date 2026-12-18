import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { JsonLd } from "@/components/json-ld";
import { tcfMetadata, tcfResource } from "@/components/tcf/meta";
import { ModelDialogue } from "@/components/tcf/model-dialogue";
import { PaidDialogue, PaidDialogueSkeleton, speakersFor } from "@/components/tcf/paid-dialogue";
import { Crumbs, PageHeader } from "@/components/tcf/parts";
import { LOCKED_CLASS } from "@/lib/lesson-preview";
import { breadcrumbList } from "@/lib/seo";
import { listTcfDialogues, loadTcfFree, loadTcfPreview, tcfVisible } from "@/lib/tcf";

type Props = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  const params = tcfVisible() ? listTcfDialogues(2).map((d) => ({ slug: d.slug })) : [];
  // cacheComponents fails the build on an empty list: one placeholder path, which is a 404.
  return params.length ? params : [{ slug: "__none__" }];
}

/**
 * A free dialogue in full, or a paid one with only its first lines (what a visitor without access
 * sees). The rest of a paid dialogue comes from components/tcf/paid-dialogue.tsx, after the access check.
 */
const find = (slug: string) => {
  if (!tcfVisible()) return undefined;
  const listed = listTcfDialogues(2).find((d) => d.slug === slug);
  if (!listed) return undefined;
  return (listed.access === "free" ? loadTcfFree("dialogue") : loadTcfPreview().dialogue).find((d) => d.id === listed.id);
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const d = find((await params).slug);
  return d ? tcfMetadata(`${d.title}, model dialogue`, `A model Tâche 2 conversation in French, "${d.title}", with translation and audio.`, `/tcf/speaking/tache-2/dialogues/${d.slug}`) : {};
}

export default function DialoguePage({ params }: Props) {
  return (
    <Suspense fallback={<main className="mx-auto max-w-3xl px-4 py-12 sm:px-6" />}>
      <DialogueView params={params} />
    </Suspense>
  );
}

async function DialogueView({ params }: Props) {
  const d = find((await params).slug);
  if (!d) notFound();
  const free = d.access === "free";
  const path = `/tcf/speaking/tache-2/dialogues/${d.slug}`;
  const description = free ? d.setting : `A model Tâche 2 conversation in French, "${d.title}", with translation and audio.`;
  return (
    <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <JsonLd
        data={[
          tcfResource(d.title, description, path, free ? undefined : `.${LOCKED_CLASS}`),
          breadcrumbList([{ name: "TCF", path: "/tcf/speaking" }, { name: "Tâche 2", path: "/tcf/speaking/tache-2" }, { name: "Model dialogues", path: "/tcf/speaking/tache-2/dialogues" }, { name: d.title, path }]),
        ]}
      />
      <Crumbs items={[{ name: "TCF", href: "/tcf/speaking" }, { name: "Tâche 2", href: "/tcf/speaking/tache-2" }, { name: "Model dialogues", href: "/tcf/speaking/tache-2/dialogues" }]} />
      <PageHeader free={free} title={d.title} intro={d.setting} />
      {free ? (
        <ModelDialogue lines={d.lines.map((l) => ({ speaker: l.s === "examiner" ? 0 : 1, fr: l.fr, en: l.en }))} speakers={speakersFor(d.slug)} ownSpeaker={1} />
      ) : (
        <Suspense fallback={<PaidDialogueSkeleton />}>
          <PaidDialogue id={d.id} slug={d.slug} path={path} />
        </Suspense>
      )}
    </main>
  );
}
