import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ExercisePlayer } from "@/components/exercise-player";
import { JsonLd } from "@/components/json-ld";
import { tcfMetadata, tcfResource } from "@/components/tcf/meta";
import { Crumbs, PageHeader } from "@/components/tcf/parts";
import { Simulator } from "@/components/tcf/simulator";
import { breadcrumbList } from "@/lib/seo";
import { loadTcfFree, tcfVisible } from "@/lib/tcf";

const PATH = "/tcf/speaking/tache-2/simulator";
const TITLE = "Tâche 2 timed simulator";
const DESCRIPTION = "A free timed practice run for Tâche 2 of the TCF speaking test on renting a flat, with a warm-up, points to ask about and a self-rating checklist.";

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
  return (
    <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <JsonLd data={[tcfResource(TITLE, DESCRIPTION, PATH), breadcrumbList([{ name: "TCF", path: "/tcf/speaking" }, { name: "Tâche 2", path: "/tcf/speaking/tache-2" }, { name: "Timed simulator", path: PATH }])]} />
      <Crumbs items={[{ name: "TCF", href: "/tcf/speaking" }, { name: "Tâche 2", href: "/tcf/speaking/tache-2" }]} />
      <PageHeader title="Timed simulator" intro="Prepare for 2 minutes, then ask your questions aloud for 3 minutes 30, and rate yourself. Nothing is recorded." />
      {scenarios.map(({ id, title, role, situation, opening, points }) => {
        const exercises = warmups.filter((w) => w.ref === id).map((w) => w.exercise);
        return (
          <div key={id}>
            {/* Never saved: no progress, no sync (record={false}). */}
            {/* The header already draws a divider: the player's own is taken off here. */}
            <div className="[&>section]:mt-10 [&>section]:border-t-0 [&>section]:pt-0">
              <ExercisePlayer lessonId={id} exercises={exercises} record={false} heading="Warm-up (optional)" />
            </div>
            {/* Only free runs are loaded here, so each one is marked free. */}
            <Simulator scenario={{ id, title, role, situation, opening, points }} checklist={checklist} free />
          </div>
        );
      })}
    </main>
  );
}
