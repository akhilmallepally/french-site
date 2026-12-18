import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { JsonLd } from "@/components/json-ld";
import { tcfMetadata, tcfResource } from "@/components/tcf/meta";
import { PaidScenarios, PaidScenariosSkeleton } from "@/components/tcf/paid-scenarios";
import { Crumbs, PageHeader } from "@/components/tcf/parts";
import { ScenarioRun } from "@/components/tcf/scenario-run";
import { LOCKED_CLASS } from "@/lib/lesson-preview";
import { breadcrumbList } from "@/lib/seo";
import { listTcfScenarios, loadTcfFree, tcfVisible } from "@/lib/tcf";

const PATH = "/tcf/speaking/tache-2/simulator";
const TITLE = "Tâche 2 timed simulator";
const DESCRIPTION = "A timed practice run for Tâche 2 of the TCF speaking test with a warm-up, points to ask about and a self-rating checklist: a free run on renting a flat, and more scenarios with full access.";

export function generateMetadata(): Metadata {
  return tcfMetadata(TITLE, DESCRIPTION, PATH);
}

export default function SimulatorPage() {
  if (!tcfVisible()) notFound();
  const scenarios = loadTcfFree("scenario");
  const warmups = loadTcfFree("warmup");
  const checklist = loadTcfFree("checklist")
    .filter((c) => c.task === 2)
    .map(({ id, text }) => ({ id, text }));
  // Titles are public: they name saved runs, free or paid.
  const titles = Object.fromEntries(listTcfScenarios().map((s) => [s.id, s.title]));
  return (
    <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <JsonLd data={[tcfResource(TITLE, DESCRIPTION, PATH, `.${LOCKED_CLASS}`), breadcrumbList([{ name: "TCF", path: "/tcf/speaking" }, { name: "Tâche 2", path: "/tcf/speaking/tache-2" }, { name: "Timed simulator", path: PATH }])]} />
      <Crumbs items={[{ name: "TCF", href: "/tcf/speaking" }, { name: "Tâche 2", href: "/tcf/speaking/tache-2" }]} />
      <PageHeader title="Timed simulator" intro="Prepare for 2 minutes, then ask your questions aloud for 3 minutes 30, and rate yourself. Nothing is recorded." />
      {scenarios.map(({ id, title, role, situation, opening, points }) => (
        // Only free runs are loaded here, so each one is marked free.
        <ScenarioRun
          key={id}
          scenario={{ id, title, role, situation, opening, points }}
          exercises={warmups.filter((w) => w.ref === id).map((w) => w.exercise)}
          checklist={checklist}
          titles={titles}
          free
        />
      ))}
      <Suspense fallback={<PaidScenariosSkeleton />}>
        <PaidScenarios path={PATH} checklist={checklist} titles={titles} />
      </Suspense>
    </main>
  );
}
