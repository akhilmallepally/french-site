import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { JsonLd } from "@/components/json-ld";
import { tcfMetadata, tcfResource } from "@/components/tcf/meta";
import { ModelDialogue } from "@/components/tcf/model-dialogue";
import { Crumbs, PageHeader } from "@/components/tcf/parts";
import { breadcrumbList } from "@/lib/seo";
import { listTcfDialogues, loadTcfFree, tcfVisible } from "@/lib/tcf";

type Props = { params: Promise<{ slug: string }> };

const SPEAKERS = ["Examiner (landlord)", "Candidate (you)"];

export function generateStaticParams() {
  const params = tcfVisible() ? listTcfDialogues(2).map((d) => ({ slug: d.slug })) : [];
  // cacheComponents fails the build on an empty list: one placeholder path, which is a 404.
  return params.length ? params : [{ slug: "__none__" }];
}

/** Only free dialogues have a page so far; the paid ones get theirs with the access gate. */
const find = (slug: string) => (tcfVisible() ? loadTcfFree("dialogue").find((d) => d.task === 2 && d.slug === slug) : undefined);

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
  const path = `/tcf/speaking/tache-2/dialogues/${d.slug}`;
  return (
    <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <JsonLd
        data={[
          tcfResource(d.title, d.setting, path),
          breadcrumbList([{ name: "TCF", path: "/tcf/speaking" }, { name: "Tâche 2", path: "/tcf/speaking/tache-2" }, { name: "Model dialogues", path: "/tcf/speaking/tache-2/dialogues" }, { name: d.title, path }]),
        ]}
      />
      <Crumbs items={[{ name: "TCF", href: "/tcf/speaking" }, { name: "Tâche 2", href: "/tcf/speaking/tache-2" }, { name: "Model dialogues", href: "/tcf/speaking/tache-2/dialogues" }]} />
      <PageHeader free title={d.title} intro={d.setting} />
      <ModelDialogue lines={d.lines.map((l) => ({ speaker: l.s === "examiner" ? 0 : 1, fr: l.fr, en: l.en }))} speakers={SPEAKERS} ownSpeaker={1} />
    </main>
  );
}
