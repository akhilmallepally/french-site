// The paid Tâche 3 questions. Server component, loaded only after lib/tcf-access.ts's check, inside
// <Suspense>. A visitor without access gets the English titles (public) marked locked, then the
// sign-in panel or the paywall: nothing else of a question. With access, the picker and every run.
import Link from "next/link";
import { AccessUnknown } from "@/components/access-unknown";
import { PaywallPanel } from "@/components/paywall-panel";
import { SignInPanel } from "@/components/sign-in-panel";
import { TCF_PAYWALL_HEADING, TCF_PAYWALL_SUMMARY } from "@/components/tcf/paid-phrasebook";
import type { SimulatorCheck } from "@/components/tcf/run-results";
import { ScenarioPicker } from "@/components/tcf/scenario-picker";
import { SimulatorTask3 } from "@/components/tcf/simulator-t3";
import { LOCKED_CLASS } from "@/lib/lesson-preview";
import { listTcfPrompts, loadTcfFull, TCF_ALL } from "@/lib/tcf";
import { checkTcfAccess } from "@/lib/tcf-access";

export async function PaidPrompts({ path, checklist, titles }: { path: string; checklist: SimulatorCheck[]; titles: Record<string, string> }) {
  const result = await checkTcfAccess({ id: TCF_ALL, access: "premium" });
  if (result.status === "unknown") return <AccessUnknown />;
  if (result.status === "granted") {
    const prompts = loadTcfFull(result.access, "prompt").filter((p) => p.access === "premium");
    const models = loadTcfFull(result.access, "dialogue").filter((d) => d.task === 3 && d.ref);
    const items = prompts.map((p) => {
      const model = models.find((d) => d.ref === p.id);
      return {
        id: p.id,
        title: p.title,
        node: (
          <div>
            {model && (
              <p className="mt-6 text-sm text-muted" data-testid="tcf-prompt-model">
                A model answer to this question:{" "}
                <Link href={`/tcf/speaking/tache-3/dialogues/${model.slug}`} className="font-medium text-accent hover:underline">
                  {model.title}
                </Link>
              </p>
            )}
            <SimulatorTask3 prompt={{ id: p.id, title: p.title, prompt: p.prompt, followUp: p.followUp }} checklist={checklist} titles={titles} />
          </div>
        ),
      };
    });
    return <ScenarioPicker items={items} kind="question" />;
  }
  const locked = listTcfPrompts().filter((p) => p.access === "premium" && p.task === 3);
  return (
    <section aria-labelledby="locked-prompts-heading" className="mt-14 border-t border-border pt-8" data-testid="tcf-locked-prompts">
      <h2 id="locked-prompts-heading" className="font-serif text-2xl font-semibold">
        More questions
      </h2>
      <p className="mt-2 text-muted">Full access adds {locked.length} more questions, each with a model answer and the same timed run.</p>
      <ol className="mt-4 divide-y divide-border rounded-2xl border border-border bg-card">
        {locked.map((p) => (
          <li key={p.id} className="flex items-center justify-between gap-4 px-5 py-3">
            <span className="font-medium">{p.title}</span>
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
export function PaidPromptsSkeleton() {
  return (
    <div className="mt-14 space-y-3" aria-hidden="true">
      {Array.from({ length: 4 }, (_, i) => (
        <div key={i} className="h-12 animate-pulse rounded-2xl bg-border/60" />
      ))}
    </div>
  );
}
