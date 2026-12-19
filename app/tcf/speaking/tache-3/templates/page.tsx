import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { JsonLd } from "@/components/json-ld";
import { SlowSwitch } from "@/components/listen";
import { tcfMetadata, tcfResource } from "@/components/tcf/meta";
import { PaidTemplates, PaidTemplatesSkeleton } from "@/components/tcf/paid-templates";
import { Crumbs, PageHeader } from "@/components/tcf/parts";
import { TemplateSection } from "@/components/tcf/template-section";
import { LOCKED_CLASS } from "@/lib/lesson-preview";
import { breadcrumbList } from "@/lib/seo";
import { loadTcfFree, tcfVisible } from "@/lib/tcf";

const PATH = "/tcf/speaking/tache-3/templates";
const TITLE = "Tâche 3 sentence frames";
const DESCRIPTION = "French sentence frames for Tâche 3 of the TCF speaking test, in formal and neutral versions: a free one for conceding a point about city or town life, and more with full access.";

export function generateMetadata(): Metadata {
  return tcfMetadata(TITLE, DESCRIPTION, PATH);
}

export default function TemplatesPage() {
  if (!tcfVisible()) notFound();
  const templates = loadTcfFree("template").filter((t) => t.task === 3);
  return (
    <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <JsonLd data={[tcfResource(TITLE, DESCRIPTION, PATH, `.${LOCKED_CLASS}`), breadcrumbList([{ name: "TCF", path: "/tcf/speaking" }, { name: "Tâche 3", path: "/tcf/speaking/tache-3" }, { name: "Sentence frames", path: PATH }])]} />
      <Crumbs items={[{ name: "TCF", href: "/tcf/speaking" }, { name: "Tâche 3", href: "/tcf/speaking/tache-3" }]} />
      <PageHeader title="Sentence frames" intro="Choose an ending for each gap, listen, then say the whole sentence aloud." />
      <div className="mt-4 flex justify-end">
        <SlowSwitch />
      </div>
      {templates.map((t) => (
        <TemplateSection key={t.id} t={t} />
      ))}
      <Suspense fallback={<PaidTemplatesSkeleton />}>
        <PaidTemplates path={PATH} task={3} />
      </Suspense>
    </main>
  );
}
