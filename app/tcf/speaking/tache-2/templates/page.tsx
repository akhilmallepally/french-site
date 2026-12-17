import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/json-ld";
import { Frames } from "@/components/tcf/frames";
import { tcfMetadata, tcfResource } from "@/components/tcf/meta";
import { Crumbs, PageHeader } from "@/components/tcf/parts";
import { breadcrumbList } from "@/lib/seo";
import { loadTcfFree, tcfVisible } from "@/lib/tcf";

const PATH = "/tcf/speaking/tache-2/templates";
const TITLE = "Tâche 2 sentence frames";
const DESCRIPTION = "A free French sentence frame for asking about a flat application in Tâche 2 of the TCF speaking test, in vous and tu versions.";

export function generateMetadata(): Metadata {
  return tcfMetadata(TITLE, DESCRIPTION, PATH);
}

export default function TemplatesPage() {
  if (!tcfVisible()) notFound();
  const templates = loadTcfFree("template").filter((t) => t.task === 2);
  return (
    <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <JsonLd data={[tcfResource(TITLE, DESCRIPTION, PATH), breadcrumbList([{ name: "TCF", path: "/tcf/speaking" }, { name: "Tâche 2", path: "/tcf/speaking/tache-2" }, { name: "Sentence frames", path: PATH }])]} />
      <Crumbs items={[{ name: "TCF", href: "/tcf/speaking" }, { name: "Tâche 2", href: "/tcf/speaking/tache-2" }]} />
      <PageHeader free title="Sentence frames" intro="Choose an ending for each gap, listen, then say the whole sentence aloud." />
      {templates.map((t) => (
        <section key={t.id} className="mt-8">
          <h2 className="font-serif text-2xl font-semibold">{t.title}</h2>
          <Frames frames={t.frames} />
        </section>
      ))}
    </main>
  );
}
