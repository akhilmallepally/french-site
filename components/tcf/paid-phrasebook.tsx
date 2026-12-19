// The paid phrases of one task (Tâche 2 by default). Server component, loaded only after lib/tcf-access.ts's check, inside
// <Suspense>: a visitor without access gets the first TCF_PREVIEW.phrases entries (faded), then the
// sign-in panel or the paywall; with access, every paid entry grouped by category.
import type { ReactNode } from "react";
import { AccessUnknown } from "@/components/access-unknown";
import { PaywallPanel } from "@/components/paywall-panel";
import { SignInPanel } from "@/components/sign-in-panel";
import { PhraseCard, PhraseGroups } from "@/components/tcf/phrase-list";
import { LOCKED_CLASS } from "@/lib/lesson-preview";
import { loadTcfFull, loadTcfPreview, TCF_ALL } from "@/lib/tcf";
import { checkTcfAccess } from "@/lib/tcf-access";

/** Owner's wording (Prompt 165). */
export const TCF_PAYWALL_HEADING = "Unlock the full TCF preparation";
export const TCF_PAYWALL_SUMMARY = "TCF preparation is included in full access, with every paid lesson, reading text and dialogue.";

/** Headings of the paid part of each task's phrasebook. */
const PAID_HEADING = { 2: "The conversation moves", 3: "Structures, arguments and topics" } as const;

export async function PaidPhrasebook({ path, task = 2 }: { path: string; task?: 2 | 3 }) {
  const result = await checkTcfAccess({ id: TCF_ALL, access: "premium" });
  if (result.status === "unknown") return <AccessUnknown />;
  if (result.status === "signed-out") {
    return (
      <PreviewThenPanel task={task}>
        <SignInPanel next={path} offer={result.offer} nowMs={result.nowMs} tcf />
      </PreviewThenPanel>
    );
  }
  if (result.status === "unpaid") {
    return (
      <PreviewThenPanel task={task}>
        <PaywallPanel offer={result.offer} nowMs={result.nowMs} next={path} heading={TCF_PAYWALL_HEADING} summary={TCF_PAYWALL_SUMMARY} />
      </PreviewThenPanel>
    );
  }
  const phrases = loadTcfFull(result.access, "phrase").filter((p) => p.task === task && p.access === "premium");
  return (
    <div data-testid="tcf-paid-phrases">
      <h2 className="mt-12 font-serif text-3xl font-semibold">{PAID_HEADING[task]}</h2>
      <PhraseGroups phrases={phrases} />
    </div>
  );
}

function PreviewThenPanel({ children, task }: { children: ReactNode; task: 2 | 3 }) {
  const preview = loadTcfPreview().phrase.filter((p) => p.task === task);
  return (
    <>
      <h2 className="mt-12 font-serif text-3xl font-semibold">{PAID_HEADING[task]}</h2>
      {/* The first paid entries, faded at the bottom like a lesson preview (components/lesson-body.tsx). */}
      <div className="relative mt-4" data-testid="tcf-phrase-preview">
        <ul aria-label="Preview" className="space-y-3">
          {preview.map((p) => (
            <PhraseCard key={p.id} p={p} />
          ))}
        </ul>
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-background via-background/70 to-transparent" />
      </div>
      <div className={LOCKED_CLASS}>{children}</div>
    </>
  );
}

/** Stands in while the access check runs: no text. */
export function PaidPhrasebookSkeleton() {
  return (
    <div className="mt-12 space-y-3" aria-hidden="true">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="h-20 animate-pulse rounded-2xl bg-border/60" />
      ))}
    </div>
  );
}
