// The body of a paid model dialogue (Tâche 2) or model answer (Tâche 3, `task={3}`). Server component, loaded only after lib/tcf-access.ts's
// check, inside <Suspense>. A visitor without access gets the first TCF_PREVIEW.dialogueLines lines
// (faded), then the sign-in panel or the paywall; with access, the whole dialogue.
import type { ReactNode } from "react";
import { AccessUnknown } from "@/components/access-unknown";
import { PaywallPanel } from "@/components/paywall-panel";
import { SignInPanel } from "@/components/sign-in-panel";
import { ModelDialogue } from "@/components/tcf/model-dialogue";
import { TCF_PAYWALL_HEADING, TCF_PAYWALL_SUMMARY } from "@/components/tcf/paid-phrasebook";
import { LOCKED_CLASS } from "@/lib/lesson-preview";
import { loadTcfFull, loadTcfPreview, type TcfLine } from "@/lib/tcf";
import { checkTcfAccess } from "@/lib/tcf-access";

/** Who the examiner plays, by dialogue slug; the label under each line. */
const EXAMINER_ROLE: Record<string, string> = {
  "flat-to-rent": "landlord",
  "evening-language-course": "secretary",
  "week-long-trip": "travel agent",
  "colleagues-new-gym": "colleague",
  "room-in-flat-share": "friend",
  "car-share-to-lyon": "driver",
};

export const speakersFor = (slug: string, task: 2 | 3 = 2) => (task === 3 ? ["Examiner", "Candidate (you)"] : [`Examiner (${EXAMINER_ROLE[slug] ?? "other speaker"})`, "Candidate (you)"]);

const toLines = (lines: TcfLine[]) => lines.map((l) => ({ speaker: l.s === "examiner" ? 0 : 1, fr: l.fr, en: l.en }));

export async function PaidDialogue({ id, slug, path, task = 2 }: { id: string; slug: string; path: string; task?: 2 | 3 }) {
  const result = await checkTcfAccess({ id, access: "premium" });
  if (result.status === "unknown") return <AccessUnknown />;
  if (result.status === "granted") {
    const d = loadTcfFull(result.access, "dialogue").find((x) => x.id === id);
    if (!d) return null;
    return <ModelDialogue lines={toLines(d.lines)} speakers={speakersFor(slug, task)} ownSpeaker={1} />;
  }
  return (
    <Preview id={id} slug={slug} task={task}>
      {result.status === "signed-out" ? (
        <SignInPanel next={path} offer={result.offer} nowMs={result.nowMs} tcf />
      ) : (
        <PaywallPanel offer={result.offer} nowMs={result.nowMs} next={path} heading={TCF_PAYWALL_HEADING} summary={TCF_PAYWALL_SUMMARY} />
      )}
    </Preview>
  );
}

function Preview({ id, slug, task, children }: { id: string; slug: string; task: 2 | 3; children: ReactNode }) {
  const d = loadTcfPreview().dialogue.find((x) => x.id === id);
  return (
    <>
      {/* The first lines, faded at the bottom like a lesson preview (components/lesson-body.tsx). */}
      <div className="relative" data-testid="tcf-dialogue-preview">
        {d && <ModelDialogue lines={toLines(d.lines)} speakers={speakersFor(slug, task)} ownSpeaker={1} />}
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-background via-background/70 to-transparent" />
      </div>
      <div className={LOCKED_CLASS}>{children}</div>
    </>
  );
}

/** Stands in while the access check runs: no text. */
export function PaidDialogueSkeleton() {
  return (
    <div className="mt-8 space-y-3" aria-hidden="true">
      {Array.from({ length: 4 }, (_, i) => (
        <div key={i} className="h-20 animate-pulse rounded-2xl bg-border/60" />
      ))}
    </div>
  );
}
