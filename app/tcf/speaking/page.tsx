import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/json-ld";
import { tcfMetadata, tcfResource } from "@/components/tcf/meta";
import { PageHeader, ToolCard } from "@/components/tcf/parts";
import { TcfPrice } from "@/components/tcf/price";
import { breadcrumbList } from "@/lib/seo";
import { tcfVisible } from "@/lib/tcf";

const TITLE = "TCF speaking preparation";
const DESCRIPTION = "Prepare for the speaking part of the TCF: the format, Tâche 2 and Tâche 3, and two free topics with phrases, templates, models and timed simulator runs.";

const TASKS = [
  { task: "Tâche 1", time: "2 min", what: "A guided interview about you." },
  { task: "Tâche 2", time: "5 min 30, including 2 min of preparation", what: "You ask questions to get information in an everyday situation." },
  { task: "Tâche 3", time: "4 min 30, with no preparation", what: "You give your opinion and defend it." },
];

export function generateMetadata(): Metadata {
  return tcfMetadata(TITLE, DESCRIPTION, "/tcf/speaking");
}

export default function SpeakingPage() {
  if (!tcfVisible()) notFound(); // the proxy answers 404 first (lib/known-paths.ts)
  return (
    <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <JsonLd data={[tcfResource(TITLE, DESCRIPTION, "/tcf/speaking"), breadcrumbList([{ name: "TCF", path: "/tcf/speaking" }])]} />
      <PageHeader title="Prepare for the TCF speaking test" intro="Practise Tâche 2 and Tâche 3 of TCF Canada and TCF tout public, with French phrases, sentence frames and model dialogues." />

      <section aria-labelledby="format-heading" className="mt-10">
        <h2 id="format-heading" className="font-serif text-2xl font-semibold">
          The format
        </h2>
        <p className="mt-2 text-muted">The speaking test lasts 12 minutes and has three tasks.</p>
        <table className="mt-4 w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-border">
              <th className="py-2 pr-3 font-semibold">Task</th>
              <th className="py-2 pr-3 font-semibold">Time</th>
              <th className="py-2 font-semibold">What you do</th>
            </tr>
          </thead>
          <tbody>
            {TASKS.map((t) => (
              <tr key={t.task} className="border-b border-border align-top">
                <th scope="row" lang="fr" className="whitespace-nowrap py-2 pr-3 font-medium">
                  {t.task}
                </th>
                <td className="py-2 pr-3">{t.time}</td>
                <td className="py-2 text-muted">{t.what}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section aria-labelledby="inside-heading" className="mt-10">
        <h2 id="inside-heading" className="font-serif text-2xl font-semibold">
          What&apos;s inside
        </h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <ToolCard title="Tâche 2: asking for information" text="Phrases, sentence frames and model dialogues." href="/tcf/speaking/tache-2" />
          <ToolCard title="Tâche 3: giving your opinion" text="Phrases, sentence frames and model answers." href="/tcf/speaking/tache-3" />
          {/* One card, two simulators: a link to each. */}
          <div className="rounded-2xl border border-border bg-card p-5">
            <p className="font-serif text-lg font-semibold">Timed simulator</p>
            <p className="mt-1 text-sm text-muted">Practise against the clock and rate yourself.</p>
            <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
              {[2, 3].map((task) => (
                <Link key={task} href={`/tcf/speaking/tache-${task}/simulator`} className="text-accent underline underline-offset-2">
                  Tâche {task} simulator
                </Link>
              ))}
            </p>
          </div>
          <ToolCard title="20-day plan" text="A day-by-day plan for both tasks." href="/tcf/speaking/plan" />
        </div>
      </section>

      <section aria-labelledby="free-heading" className="mt-10">
        <h2 id="free-heading" className="font-serif text-2xl font-semibold">
          What&apos;s free
        </h2>
        <p className="mt-2 text-muted">
          Two housing and city topics: renting a flat for Tâche 2, and big city or smaller town for Tâche 3. For each: its phrases, one sentence frame, a full model, and a timed simulator run, with listen buttons. No account needed.
        </p>
      </section>

      <section aria-labelledby="price-heading" className="mt-10">
        <h2 id="price-heading" className="font-serif text-2xl font-semibold">
          Full access
        </h2>
        <TcfPrice />
      </section>

      <p className="mt-10 border-t border-border pt-6 text-sm text-muted">
        French Properly is an independent site. It isn&apos;t affiliated with or endorsed by France Éducation international, which runs the TCF.
      </p>
    </main>
  );
}
