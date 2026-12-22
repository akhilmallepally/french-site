import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { JsonLd } from "@/components/json-ld";
import { tcfMetadata, tcfResource } from "@/components/tcf/meta";
import { PaidPlan, PaidPlanSkeleton } from "@/components/tcf/paid-plan";
import { Crumbs, PageHeader } from "@/components/tcf/parts";
import { LOCKED_CLASS } from "@/lib/lesson-preview";
import { breadcrumbList } from "@/lib/seo";
import { TCF_PLAN, tcfVisible } from "@/lib/tcf";

const TITLE = "20-day speaking plan";
const DESCRIPTION = "A suggested 20-day plan for Tâche 2 and Tâche 3 of the TCF speaking test: about 45 to 60 minutes a day, with phrases, sentence frames, model answers and timed runs. The first three days are free to read.";

export function generateMetadata(): Metadata {
  return tcfMetadata(TITLE, DESCRIPTION, TCF_PLAN);
}

export default function PlanPage() {
  if (!tcfVisible()) notFound(); // the proxy answers 404 first (lib/known-paths.ts)
  return (
    <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <JsonLd data={[tcfResource(TITLE, DESCRIPTION, TCF_PLAN, `.${LOCKED_CLASS}`), breadcrumbList([{ name: "TCF", path: "/tcf/speaking" }, { name: "20-day plan", path: TCF_PLAN }])]} />
      <Crumbs items={[{ name: "TCF", href: "/tcf/speaking" }]} />
      <PageHeader
        title="20-day plan"
        intro="A suggested plan for Tâche 2 and Tâche 3, with about 45 to 60 minutes a day. Change it to fit your week: swap days, repeat one or skip one."
      />
      <p className="mt-4 text-sm text-muted">Tick each day when you finish it. Your ticks stay on this device, in this browser, and are lost if you clear your browser data.</p>
      <Suspense fallback={<PaidPlanSkeleton />}>
        <PaidPlan path={TCF_PLAN} />
      </Suspense>
    </main>
  );
}
