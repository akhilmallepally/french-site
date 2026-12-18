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

const PATH = "/tcf/speaking/tache-2/templates";
const TITLE = "Tâche 2 sentence frames";
const DESCRIPTION = "French sentence frames for Tâche 2 of the TCF speaking test, in formal and informal versions: a free one for asking about a flat application, and more with full access.";

export function generateMetadata(): Metadata {
  return tcfMetadata(TITLE, DESCRIPTION, PATH);
}

export default function TemplatesPage() {
  if (!tcfVisible()) notFound();
  const templates = loadTcfFree("template").filter((t) => t.task === 2);
  return (
    <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <JsonLd data={[tcfResource(TITLE, DESCRIPTION, PATH, `.${LOCKED_CLASS}`), breadcrumbList([{ name: "TCF", path: "/tcf/speaking" }, { name: "Tâche 2", path: "/tcf/speaking/tache-2" }, { name: "Sentence frames", path: PATH }])]} />
      <Crumbs items={[{ name: "TCF", href: "/tcf/speaking" }, { name: "Tâche 2", href: "/tcf/speaking/tache-2" }]} />
      <PageHeader title="Sentence frames" intro="Choose an ending for each gap, listen, then say the whole sentence aloud." />
      <div className="mt-4 flex justify-end">
        <SlowSwitch />
      </div>
      {templates.map((t) => (
        <TemplateSection key={t.id} t={t} />
      ))}
      <Suspense fallback={<PaidTemplatesSkeleton />}>
        <PaidTemplates path={PATH} />
      </Suspense>
    </main>
  );
}
