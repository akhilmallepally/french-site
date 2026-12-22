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

const PATH = "/tcf/speaking/tache-2/phrasebook";
const TITLE = "Tâche 2 phrasebook";
const DESCRIPTION = "French questions and phrases for Tâche 2 of the TCF speaking test: free phrases for renting a flat, then the moves that run a conversation, with translations, examples and audio.";

export function generateMetadata(): Metadata {
  return tcfMetadata(TITLE, DESCRIPTION, PATH);
}

export default function PhrasebookPage() {
  if (!tcfVisible()) notFound();
  const phrases = loadTcfFree("phrase").filter((p) => p.task === 2);
  return (
    <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <JsonLd data={[tcfResource(TITLE, DESCRIPTION, PATH, `.${LOCKED_CLASS}`), breadcrumbList([{ name: "TCF", path: "/tcf/speaking" }, { name: "Tâche 2", path: "/tcf/speaking/tache-2" }, { name: "Phrasebook", path: PATH }])]} />
      <Crumbs items={[{ name: "TCF", href: "/tcf/speaking" }, { name: "Tâche 2", href: "/tcf/speaking/tache-2" }]} />
      <PageHeader title="Phrasebook" intro="Questions and phrases for Tâche 2. Say each one aloud, then try it with your own details." />
      <div className="mt-4 flex justify-end">
        <SlowSwitch />
      </div>
      <h2 className="mt-4 font-serif text-3xl font-semibold">Free: Renting a flat</h2>
      <PhraseGroups phrases={phrases} />
      <Suspense fallback={<PaidPhrasebookSkeleton />}>
        <PaidPhrasebook path={PATH} />
      </Suspense>
    </main>
  );
}
