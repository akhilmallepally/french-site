// The paid Tâche 2 scenarios. Server component, loaded only after lib/tcf-access.ts's check, inside
// <Suspense>. A visitor without access gets the English titles (public) marked locked, then the
// sign-in panel or the paywall: nothing else of a scenario. With access, the picker and every run.
import { AccessUnknown } from "@/components/access-unknown";
import { PaywallPanel } from "@/components/paywall-panel";
import { SignInPanel } from "@/components/sign-in-panel";
import { TCF_PAYWALL_HEADING, TCF_PAYWALL_SUMMARY } from "@/components/tcf/paid-phrasebook";
import type { SimulatorCheck } from "@/components/tcf/run-results";
import { ScenarioPicker } from "@/components/tcf/scenario-picker";
import { ScenarioRun } from "@/components/tcf/scenario-run";
import { LOCKED_CLASS } from "@/lib/lesson-preview";
import { listTcfDialogues, listTcfScenarios, loadTcfFull, TCF_ALL } from "@/lib/tcf";
import { checkTcfAccess } from "@/lib/tcf-access";

export async function PaidScenarios({ path, checklist, titles }: { path: string; checklist: SimulatorCheck[]; titles: Record<string, string> }) {
  const result = await checkTcfAccess({ id: TCF_ALL, access: "premium" });
  if (result.status === "unknown") return <AccessUnknown />;
  if (result.status === "granted") {
    const scenarios = loadTcfFull(result.access, "scenario").filter((s) => s.access === "premium");
    const warmups = loadTcfFull(result.access, "warmup");
    const dialogues = listTcfDialogues(2);
    const items = scenarios.map((s) => {
      const model = dialogues.find((d) => d.slug === s.model);
      return {
        id: s.id,
        title: s.title,
        titleFr: s.titleFr ?? s.title,
        register: s.register,
        node: (
          <ScenarioRun
            scenario={{ id: s.id, title: s.title, role: s.role, situation: s.situation, opening: s.opening, points: s.points }}
            exercises={warmups.filter((w) => w.ref === s.id).map((w) => w.exercise)}
            checklist={checklist}
            titles={titles}
            model={model && { title: model.title, href: model.href }}
          />
        ),
      };
    });
    return <ScenarioPicker items={items} />;
  }
  const locked = listTcfScenarios().filter((s) => s.access === "premium");
  return (
    <section aria-labelledby="locked-scenarios-heading" className="mt-14 border-t border-border pt-8" data-testid="tcf-locked-scenarios">
      <h2 id="locked-scenarios-heading" className="font-serif text-2xl font-semibold">
        More scenarios
      </h2>
      <p className="mt-2 text-muted">Full access adds {locked.length} more scenarios, each with an optional warm-up and the same timed run.</p>
      <ol className="mt-4 divide-y divide-border rounded-2xl border border-border bg-card">
        {locked.map((s) => (
          <li key={s.id} className="flex items-center justify-between gap-4 px-5 py-3">
            <span className="font-medium">{s.title}</span>
            <span className="rounded-full border border-border px-2.5 py-0.5 text-xs font-medium text-muted">Locked</span>
          </li>
        ))}
      </ol>
      <div className={LOCKED_CLASS}>
        {result.status === "signed-out" ? (
          <SignInPanel next={path} offer={result.offer} nowMs={result.nowMs} tcf />
        ) : (
          <PaywallPanel offer={result.offer} nowMs={result.nowMs} next={path} heading={TCF_PAYWALL_HEADING} summary={TCF_PAYWALL_SUMMARY} />
        )}
      </div>
    </section>
  );
}

/** Stands in while the access check runs: no text. */
export function PaidScenariosSkeleton() {
  return (
    <div className="mt-14 space-y-3" aria-hidden="true">
      {Array.from({ length: 4 }, (_, i) => (
        <div key={i} className="h-12 animate-pulse rounded-2xl bg-border/60" />
      ))}
    </div>
  );
}
