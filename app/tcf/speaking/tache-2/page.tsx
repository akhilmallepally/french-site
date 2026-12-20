import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/json-ld";
import { tcfMetadata, tcfResource } from "@/components/tcf/meta";
import { Crumbs, LessonsBehind, PageHeader, ToolCard } from "@/components/tcf/parts";
import { breadcrumbList } from "@/lib/seo";
import { tcfVisible } from "@/lib/tcf";

const PATH = "/tcf/speaking/tache-2";
const TITLE = "Tâche 2, asking for information";
const DESCRIPTION = "How Tâche 2 of the TCF speaking test works, with free French phrases, a sentence frame and a model dialogue about renting a flat.";

export function generateMetadata(): Metadata {
  return tcfMetadata(TITLE, DESCRIPTION, PATH);
}

export default function Tache2Page() {
  if (!tcfVisible()) notFound();
  return (
    <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <JsonLd data={[tcfResource(TITLE, DESCRIPTION, PATH), breadcrumbList([{ name: "TCF", path: "/tcf/speaking" }, { name: "Tâche 2", path: PATH }])]} />
      <Crumbs items={[{ name: "TCF", href: "/tcf/speaking" }]} />
      <PageHeader title="Tâche 2: asking for information" intro="You're given an everyday situation, and you ask the examiner questions to find out what you need to know." />

      <section aria-labelledby="task-heading" className="mt-10">
        <h2 id="task-heading" className="font-serif text-2xl font-semibold">
          How it works
        </h2>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-muted">
          <li>You have 2 minutes to prepare, then 3 minutes 30 of conversation.</li>
          <li>The examiner plays the other person, for example a landlord, and answers your questions.</li>
          <li>You lead: you open the conversation, ask, react to the answers and close it.</li>
        </ul>
        <h3 className="mt-6 font-serif text-xl font-semibold">Our advice</h3>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-muted">
          <li>While you prepare, note key words for your questions, not whole sentences.</li>
          <li>Check who you&apos;re talking to: use vous with a stranger and tu with a friend.</li>
          <li>Build your next question on the answer you&apos;ve just heard.</li>
        </ul>
      </section>

      <section aria-labelledby="tools-heading" className="mt-10">
        <h2 id="tools-heading" className="font-serif text-2xl font-semibold">
          Tools
        </h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <ToolCard title="Phrasebook" text="Useful questions and phrases, with audio." href={`${PATH}/phrasebook`} />
          <ToolCard title="Sentence frames" text="Build a correct question from fixed choices." href={`${PATH}/templates`} />
          <ToolCard title="Model dialogues" text="Whole conversations with the key moves in bold." href={`${PATH}/dialogues`} />
          <ToolCard title="Timed simulator" text="Practise against the clock and rate yourself." href={`${PATH}/simulator`} />
          <ToolCard title="20-day plan" text="A day-by-day plan for Tâches 2 and 3, about 45 to 60 minutes a day." href="/tcf/speaking/plan" />
        </div>
      </section>

      <LessonsBehind ids={["a1-question-words", "a1-yes-no-questions", "b1-housing-and-renting", "b2-registers"]} />
    </main>
  );
}
