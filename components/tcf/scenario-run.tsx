// One Tâche 2 run: the optional warm-up, then the simulator. Server component, used for the free
// run and, after the access check, for each paid scenario. Warm-ups are never saved (record={false}).
import Link from "next/link";
import { ExercisePlayer } from "@/components/exercise-player";
import { Simulator, type SimulatorScenario } from "@/components/tcf/simulator";
import type { SimulatorCheck } from "@/components/tcf/run-results";
import type { GradedExercise } from "@/lib/types";

export type ScenarioModel = { title: string; href: string };

export function ScenarioRun({
  scenario,
  exercises,
  checklist,
  titles,
  free,
  model,
}: {
  scenario: SimulatorScenario;
  exercises: GradedExercise[];
  checklist: SimulatorCheck[];
  titles: Record<string, string>;
  free?: boolean;
  model?: ScenarioModel;
}) {
  return (
    <div>
      {model && (
        <p className="mt-6 text-sm text-muted" data-testid="tcf-scenario-model">
          A model conversation on this topic: <Link href={model.href} className="font-medium text-accent hover:underline">{model.title}</Link>
        </p>
      )}
      {/* The header already draws a divider: the player's own is taken off here. */}
      <div className="[&>section]:mt-10 [&>section]:border-t-0 [&>section]:pt-0">
        <ExercisePlayer lessonId={scenario.id} exercises={exercises} record={false} heading="Warm-up (optional)" />
      </div>
      <Simulator scenario={scenario} checklist={checklist} titles={titles} free={free} />
    </div>
  );
}
