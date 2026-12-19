// The 20-day plan. Server component, loaded only after lib/tcf-access.ts's check, inside <Suspense>.
// A visitor without access gets days 1 to TCF_PREVIEW.planDays in full (faded at the bottom), then the
// sign-in panel or the paywall; with access, all 20 days. The days reach the client list as props, so
// the HTML and the payload of a visitor without access hold no text of the other days.
import type { ReactNode } from "react";
import { AccessUnknown } from "@/components/access-unknown";
import { PaywallPanel } from "@/components/paywall-panel";
import { SignInPanel } from "@/components/sign-in-panel";
import { TCF_PAYWALL_HEADING, TCF_PAYWALL_SUMMARY } from "@/components/tcf/paid-phrasebook";
import { PlanList, type PlanPhaseView } from "@/components/tcf/plan-list";
import { toDayView } from "@/components/tcf/plan-steps";
import { LOCKED_CLASS } from "@/lib/lesson-preview";
import { loadTcfFull, loadTcfPreview, TCF_ALL, TCF_PLAN_DAYS, type TcfPlanDay } from "@/lib/tcf";
import { checkTcfAccess } from "@/lib/tcf-access";

/** Five days a phase. Only the phases that have days on the page are shown, so a visitor without access sees no later title. */
const PHASES = [
  "Phase 1: The formats and your first runs",
  "Phase 2: Following up, negotiating and taking a position",
  "Phase 3: Sentence frames, models and register",
  "Phase 4: Timed runs and review",
];
const PER_PHASE = TCF_PLAN_DAYS / PHASES.length;

export function phasesOf(days: TcfPlanDay[]): PlanPhaseView[] {
  return PHASES.map((title, n) => ({ title, days: days.filter((d) => Math.ceil(d.day / PER_PHASE) === n + 1).map(toDayView) })).filter((p) => p.days.length > 0);
}

export const PLAN_TEASER = "Days 4 to 20 are part of full access: more sentence frames, model dialogues and answers, and full timed runs.";

export async function PaidPlan({ path }: { path: string }) {
  const result = await checkTcfAccess({ id: TCF_ALL, access: "premium" });
  if (result.status === "unknown") return <AccessUnknown />;
  if (result.status === "granted") {
    const days = loadTcfFull(result.access, "plan");
    return <PlanList phases={phasesOf(days)} total={TCF_PLAN_DAYS} />;
  }
  return (
    <Preview>
      {result.status === "signed-out" ? (
        <SignInPanel next={path} offer={result.offer} nowMs={result.nowMs} tcf />
      ) : (
        <PaywallPanel offer={result.offer} nowMs={result.nowMs} next={path} heading={TCF_PAYWALL_HEADING} summary={TCF_PAYWALL_SUMMARY} />
      )}
    </Preview>
  );
}

function Preview({ children }: { children: ReactNode }) {
  const days = loadTcfPreview().plan;
  return (
    <>
      {/* The first days, faded at the bottom like a lesson preview (components/lesson-body.tsx). */}
      <div className="relative" data-testid="tcf-plan-preview">
        <PlanList phases={phasesOf(days)} total={TCF_PLAN_DAYS} />
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-background via-background/70 to-transparent" />
      </div>
      <p className="mt-6 text-muted">{PLAN_TEASER}</p>
      <div className={LOCKED_CLASS}>{children}</div>
    </>
  );
}

/** Stands in while the access check runs: no text. */
export function PaidPlanSkeleton() {
  return (
    <div className="mt-8 space-y-3" aria-hidden="true">
      {Array.from({ length: 4 }, (_, i) => (
        <div key={i} className="h-28 animate-pulse rounded-2xl bg-border/60" />
      ))}
    </div>
  );
}
