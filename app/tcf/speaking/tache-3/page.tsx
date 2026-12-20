import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/json-ld";
import { tcfMetadata, tcfResource } from "@/components/tcf/meta";
import { Crumbs, LessonsBehind, PageHeader, ToolCard } from "@/components/tcf/parts";
import { breadcrumbList } from "@/lib/seo";
import { tcfVisible } from "@/lib/tcf";

const PATH = "/tcf/speaking/tache-3";
const TITLE = "Tâche 3, giving your opinion";
const DESCRIPTION = "How Tâche 3 of the TCF speaking test works, with free French phrases, a sentence frame and a model answer about living in a city or a smaller town.";

export function generateMetadata(): Metadata {
  return tcfMetadata(TITLE, DESCRIPTION, PATH);
}

export default function Tache3Page() {
  if (!tcfVisible()) notFound();
  return (
    <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <JsonLd data={[tcfResource(TITLE, DESCRIPTION, PATH), breadcrumbList([{ name: "TCF", path: "/tcf/speaking" }, { name: "Tâche 3", path: PATH }])]} />
      <Crumbs items={[{ name: "TCF", href: "/tcf/speaking" }]} />
      <PageHeader title="Tâche 3: giving your opinion" intro="The examiner asks you a question, and you give your opinion and defend it." />

      <section aria-labelledby="task-heading" className="mt-10">
        <h2 id="task-heading" className="font-serif text-2xl font-semibold">
          How it works
        </h2>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-muted">
          <li>You have 4 minutes 30, with no preparation time.</li>
          <li>The question is about a subject you can have a view on, for example where it&apos;s better to live.</li>
          <li>You do most of the talking: you give your view, support it and reply to the examiner.</li>
        </ul>
        <h3 className="mt-6 font-serif text-xl font-semibold">Our advice</h3>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-muted">
          <li>Start by putting the question in your own words.</li>
          <li>Choose a side early, then give two or three reasons, each with an example.</li>
          <li>Accept one point from the other side before you conclude.</li>
        </ul>
      </section>

      <section aria-labelledby="tools-heading" className="mt-10">
        <h2 id="tools-heading" className="font-serif text-2xl font-semibold">
          Tools
        </h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <ToolCard title="Phrasebook" text="Useful words and moves, with audio." href={`${PATH}/phrasebook`} />
          <ToolCard title="Sentence frames" text="Build a concession from fixed choices." href={`${PATH}/templates`} />
          <ToolCard title="Model answers" text="Whole answers with the key moves in bold." href={`${PATH}/dialogues`} />
          <ToolCard title="Timed simulator" text="Practise against the clock and rate yourself." href={`${PATH}/simulator`} />
          <ToolCard title="20-day plan" text="A day-by-day plan for Tâches 2 and 3, about 45 to 60 minutes a day." href="/tcf/speaking/plan" />
        </div>
      </section>

      <LessonsBehind ids={["b1-expressing-opinions", "b2-nuancing-opinions", "b2-debating", "c1-concession-and-hypothesis"]} />
    </main>
  );
}
