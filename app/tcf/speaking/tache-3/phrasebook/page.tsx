import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { JsonLd } from "@/components/json-ld";
import { SlowSwitch } from "@/components/listen";
import { tcfMetadata, tcfResource } from "@/components/tcf/meta";
import { PaidPhrasebook, PaidPhrasebookSkeleton } from "@/components/tcf/paid-phrasebook";
import { Crumbs, PageHeader } from "@/components/tcf/parts";
import { PhraseGroups } from "@/components/tcf/phrase-list";
import { LOCKED_CLASS } from "@/lib/lesson-preview";
import { breadcrumbList } from "@/lib/seo";
import { loadTcfFree, tcfVisible } from "@/lib/tcf";

const PATH = "/tcf/speaking/tache-3/phrasebook";
const TITLE = "Tâche 3 phrasebook";
const DESCRIPTION = "French words and phrases for giving your opinion in Tâche 3 of the TCF speaking test: free phrases for comparing city and town life, then structures, connectors and topic vocabulary, with translations, examples and audio.";

export function generateMetadata(): Metadata {
  return tcfMetadata(TITLE, DESCRIPTION, PATH);
}

export default function PhrasebookPage() {
  if (!tcfVisible()) notFound();
  const phrases = loadTcfFree("phrase").filter((p) => p.task === 3);
  return (
    <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <JsonLd data={[tcfResource(TITLE, DESCRIPTION, PATH, `.${LOCKED_CLASS}`), breadcrumbList([{ name: "TCF", path: "/tcf/speaking" }, { name: "Tâche 3", path: "/tcf/speaking/tache-3" }, { name: "Phrasebook", path: PATH }])]} />
      <Crumbs items={[{ name: "TCF", href: "/tcf/speaking" }, { name: "Tâche 3", href: "/tcf/speaking/tache-3" }]} />
      <PageHeader title="Phrasebook" intro="Words and moves for giving and defending an opinion. Say each one aloud, then use it in an argument of your own." />
      <div className="mt-4 flex justify-end">
        <SlowSwitch />
      </div>
      <h2 className="mt-4 font-serif text-3xl font-semibold">Free: City or town</h2>
      <PhraseGroups phrases={phrases} />
      <Suspense fallback={<PaidPhrasebookSkeleton />}>
        <PaidPhrasebook path={PATH} task={3} />
      </Suspense>
    </main>
  );
}
