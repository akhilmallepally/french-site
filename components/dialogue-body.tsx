// A dialogue's lines, vocab and questions. Server component. Loaded only through
// lib/dialogue-access.ts: a free dialogue without reading the request (prerendered whole), a paid one
// after the server-side sign-in and access check, inside <Suspense>.
import type { ReactNode } from "react";
import { AccessUnknown } from "@/components/access-unknown";
import { DialogueScript } from "@/components/dialogue-script";
import { ExercisePlayer } from "@/components/exercise-player";
import { VocabTable } from "@/components/mdx";
import { DIALOGUE_PAYWALL_HEADING, DIALOGUE_PAYWALL_SUMMARY, PaywallPanel } from "@/components/paywall-panel";
import { SignInPanel } from "@/components/sign-in-panel";
import { checkDialogueAccess } from "@/lib/dialogue-access";
import { loadDialoguePreview, questionLanguage, type DialogueFull, type DialogueMeta } from "@/lib/dialogues";
import { LOCKED_CLASS } from "@/lib/lesson-preview";

export async function FreeDialogueBody({ meta }: { meta: DialogueMeta }) {
  const result = await checkDialogueAccess(meta);
  if (result.status !== "granted") return <AccessUnknown />; // never happens for a free dialogue
  return <DialogueContent dialogue={result.dialogue} />;
}

/** A paid dialogue: the first lines, then the sign-in panel or paywall; the whole thing with access. */
export async function GatedDialogueBody({ meta }: { meta: DialogueMeta }) {
  const result = await checkDialogueAccess(meta);
  if (result.status === "unknown") return <AccessUnknown />;
  if (result.status === "signed-out") {
    return (
      <PreviewThenPanel meta={meta}>
        <SignInPanel next={meta.href} offer={result.offer} nowMs={result.nowMs} dialogue />
      </PreviewThenPanel>
    );
  }
  if (result.status === "unpaid") {
    return (
      <PreviewThenPanel meta={meta}>
        <PaywallPanel offer={result.offer} nowMs={result.nowMs} next={meta.href} heading={DIALOGUE_PAYWALL_HEADING} summary={DIALOGUE_PAYWALL_SUMMARY} />
      </PreviewThenPanel>
    );
  }
  return <DialogueContent dialogue={result.dialogue} />;
}

function PreviewThenPanel({ meta, children }: { meta: DialogueMeta; children: ReactNode }) {
  const preview = loadDialoguePreview(meta);
  return (
    <>
      {/* The first lines, faded at the bottom like a lesson preview (components/lesson-body.tsx). */}
      <div className="relative mt-8" data-testid="dialogue-preview">
        <ol aria-label="Preview" className="space-y-3">
          {preview.lines.map((l, i) => (
            <li key={i} className="rounded-2xl border border-border bg-card px-4 py-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">{meta.speakers[l.speaker]}</p>
              <p lang="fr" className="mt-1 font-serif text-lg leading-snug">
                {l.fr}
              </p>
              <p className="mt-0.5 text-sm text-muted">{l.en}</p>
            </li>
          ))}
        </ol>
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-background via-background/70 to-transparent" />
      </div>
      <div className={LOCKED_CLASS}>{children}</div>
    </>
  );
}

/** Stands in while a paid dialogue streams in: no text. */
export function DialogueBodySkeleton({ lines }: { lines: number }) {
  return (
    <div className="mt-8 space-y-3" aria-hidden="true">
      {Array.from({ length: Math.min(16, lines) }, (_, i) => (
        <div key={i} className="h-16 animate-pulse rounded-2xl bg-border/60" />
      ))}
    </div>
  );
}

function DialogueContent({ dialogue }: { dialogue: DialogueFull }) {
  const { meta, lines, vocab, questions } = dialogue;
  const lang = questionLanguage(meta.level);
  return (
    <>
      <DialogueScript lines={lines} speakers={meta.speakers} />
      <section aria-labelledby="vocab-heading" className="mt-10">
        <h2 id="vocab-heading" className="font-serif text-2xl font-semibold">
          Vocabulary
        </h2>
        <VocabTable items={vocab} />
      </section>
      {/* Never saved: no progress, no sync (record={false}). */}
      <ExercisePlayer key={meta.id} lessonId={meta.id} exercises={questions} lang={lang} record={false} />
    </>
  );
}
