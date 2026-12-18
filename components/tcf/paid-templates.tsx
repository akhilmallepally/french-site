// The paid Tâche 2 sentence frames. Server component, loaded only after lib/tcf-access.ts's check,
// inside <Suspense>. A visitor without access gets no paid frame, not even a title: only the sign-in
// panel or the paywall. With access, every paid frame.
import { AccessUnknown } from "@/components/access-unknown";
import { PaywallPanel } from "@/components/paywall-panel";
import { SignInPanel } from "@/components/sign-in-panel";
import { TCF_PAYWALL_HEADING, TCF_PAYWALL_SUMMARY } from "@/components/tcf/paid-phrasebook";
import { TemplateSection } from "@/components/tcf/template-section";
import { LOCKED_CLASS } from "@/lib/lesson-preview";
import { loadTcfFull, TCF_ALL } from "@/lib/tcf";
import { checkTcfAccess } from "@/lib/tcf-access";

export async function PaidTemplates({ path }: { path: string }) {
  const result = await checkTcfAccess({ id: TCF_ALL, access: "premium" });
  if (result.status === "unknown") return <AccessUnknown />;
  if (result.status === "granted") {
    const templates = loadTcfFull(result.access, "template").filter((t) => t.task === 2 && t.access === "premium");
    return (
      <div data-testid="tcf-paid-templates">
        {templates.map((t) => (
          <TemplateSection key={t.id} t={t} />
        ))}
      </div>
    );
  }
  return (
    <div className="mt-12">
      <h2 className="font-serif text-3xl font-semibold">More sentence frames</h2>
      <p className="mt-2 text-muted">Full access adds frames for asking, negotiating and objecting, each with a formal and an informal version.</p>
      <div className={LOCKED_CLASS}>
        {result.status === "signed-out" ? (
          <SignInPanel next={path} offer={result.offer} nowMs={result.nowMs} tcf />
        ) : (
          <PaywallPanel offer={result.offer} nowMs={result.nowMs} next={path} heading={TCF_PAYWALL_HEADING} summary={TCF_PAYWALL_SUMMARY} />
        )}
      </div>
    </div>
  );
}

/** Stands in while the access check runs: no text. */
export function PaidTemplatesSkeleton() {
  return (
    <div className="mt-12 space-y-3" aria-hidden="true">
      {Array.from({ length: 3 }, (_, i) => (
        <div key={i} className="h-32 animate-pulse rounded-2xl bg-border/60" />
      ))}
    </div>
  );
}
