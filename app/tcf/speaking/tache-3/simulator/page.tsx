import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/json-ld";
import { tcfMetadata, tcfResource } from "@/components/tcf/meta";
import { Crumbs, PageHeader } from "@/components/tcf/parts";
import { SimulatorTask3 } from "@/components/tcf/simulator-t3";
import { breadcrumbList } from "@/lib/seo";
import { loadTcfFree, tcfVisible } from "@/lib/tcf";

const PATH = "/tcf/speaking/tache-3/simulator";
const TITLE = "Tâche 3 timed simulator";
const DESCRIPTION = "A free timed practice run for Tâche 3 of the TCF speaking test on city or town life, with the question read aloud, a follow-up and a self-rating checklist.";

export function generateMetadata(): Metadata {
  return tcfMetadata(TITLE, DESCRIPTION, PATH);
}

export default function SimulatorPage() {
  if (!tcfVisible()) notFound();
  const prompts = loadTcfFree("prompt");
  const checklist = loadTcfFree("checklist")
    .filter((c) => c.task === 3)
    .map(({ id, text }) => ({ id, text }));
  return (
    <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <JsonLd data={[tcfResource(TITLE, DESCRIPTION, PATH), breadcrumbList([{ name: "TCF", path: "/tcf/speaking" }, { name: "Tâche 3", path: "/tcf/speaking/tache-3" }, { name: "Timed simulator", path: PATH }])]} />
      <Crumbs items={[{ name: "TCF", href: "/tcf/speaking" }, { name: "Tâche 3", href: "/tcf/speaking/tache-3" }]} />
      <PageHeader title="Timed simulator" intro="Give your opinion aloud for 4 minutes 30, with no preparation, then rate yourself. Nothing is recorded." />
      {/* Only free runs are loaded here, so each one is marked free. */}
      {prompts.map(({ id, title, prompt, followUp }) => (
        <SimulatorTask3 key={id} prompt={{ id, title, prompt, followUp }} checklist={checklist} free />
      ))}
    </main>
  );
}
