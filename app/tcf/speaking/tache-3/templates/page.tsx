import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/json-ld";
import { Frames } from "@/components/tcf/frames";
import { tcfMetadata, tcfResource } from "@/components/tcf/meta";
import { Crumbs, PageHeader } from "@/components/tcf/parts";
import { breadcrumbList } from "@/lib/seo";
import { loadTcfFree, tcfVisible } from "@/lib/tcf";

const PATH = "/tcf/speaking/tache-3/templates";
const TITLE = "Tâche 3 sentence frames";
const DESCRIPTION = "A free French sentence frame for conceding a point about city or town life in Tâche 3 of the TCF speaking test, in formal and neutral versions.";

export function generateMetadata(): Metadata {
  return tcfMetadata(TITLE, DESCRIPTION, PATH);
}

export default function TemplatesPage() {
  if (!tcfVisible()) notFound();
  const templates = loadTcfFree("template").filter((t) => t.task === 3);
  return (
    <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <JsonLd data={[tcfResource(TITLE, DESCRIPTION, PATH), breadcrumbList([{ name: "TCF", path: "/tcf/speaking" }, { name: "Tâche 3", path: "/tcf/speaking/tache-3" }, { name: "Sentence frames", path: PATH }])]} />
      <Crumbs items={[{ name: "TCF", href: "/tcf/speaking" }, { name: "Tâche 3", href: "/tcf/speaking/tache-3" }]} />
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
