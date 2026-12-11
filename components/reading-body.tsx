// A reading text's paragraphs, glossary and questions (docs/plans/reading.md, section 4). Server
// component. The text is loaded only through lib/reading-access.ts: a free text is granted without
// reading the request (so its page is prerendered whole), a premium one only after the server-side
// sign-in and access check, inside <Suspense>.
import type { ReactNode } from "react";
import { ExercisePlayer } from "@/components/exercise-player";
import { ListenAllButton, ListenButton, SlowSwitch } from "@/components/listen";
import { AccessUnknown } from "@/components/access-unknown";
import { PaywallPanel } from "@/components/paywall-panel";
import { SignInPanel } from "@/components/sign-in-panel";
import { LOCKED_CLASS } from "@/lib/lesson-preview";
import { checkReadingAccess } from "@/lib/reading-access";
import { loadReadingPreview, type ReadingFull, type ReadingMeta } from "@/lib/reading";
import { paragraphAnchor } from "@/lib/reading-labels";

/** A free text: granted at once, no request data. */
export async function FreeReadingBody({ meta }: { meta: ReadingMeta }) {
  const result = await checkReadingAccess(meta);
  if (result.status !== "granted") return <AccessUnknown />; // never happens for a free text
  return <ReadingContent reading={result.reading} />;
}

/**
 * A premium text. Runs at request time inside <Suspense>:
 * - signed out: the 2-paragraph preview + glossary excerpt, then SignInPanel inside .lesson-locked
 * - unpaid: the 2-paragraph preview + glossary excerpt, then PaywallPanel inside .lesson-locked
 * - check failed: "Couldn't check your access"
 * - access: the full text, glossary and questions
 */
export async function GatedReadingBody({ meta }: { meta: ReadingMeta }) {
  const result = await checkReadingAccess(meta);
  if (result.status === "unknown") return <AccessUnknown />;
  if (result.status === "signed-out") {
    return (
      <ReadingPreviewThenPanel meta={meta}>
        <SignInPanel next={meta.href} offer={result.offer} nowMs={result.nowMs} />
      </ReadingPreviewThenPanel>
    );
  }
  if (result.status === "unpaid") {
    return (
      <ReadingPreviewThenPanel meta={meta}>
        <PaywallPanel offer={result.offer} nowMs={result.nowMs} next={meta.href} />
      </ReadingPreviewThenPanel>
    );
  }
  return <ReadingContent reading={result.reading} />;
}

function ReadingPreviewThenPanel({ meta, children }: { meta: ReadingMeta; children: ReactNode }) {
  const preview = loadReadingPreview(meta);
  return (
    <>
      <article lang="fr" aria-label="Extrait" className="relative mt-8 space-y-5" data-testid="reading-preview">
        {preview.paragraphs.map((p, i) => (
          <p
            key={i}
            id={paragraphAnchor(i + 1)}
            className="font-serif text-lg leading-relaxed text-foreground"
          >
            <span className="mr-2 font-sans text-xs font-semibold text-muted">§{i + 1}</span>
            {p}
          </p>
        ))}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-background via-background/70 to-transparent"
        />
      </article>

      {preview.glossary.length > 0 && (
        <section aria-labelledby="preview-glossary-heading" className="mt-8 rounded-2xl border border-border bg-card/60 p-5">
          <h2 id="preview-glossary-heading" lang="fr" className="text-sm font-semibold">
            Vocabulaire
          </h2>
          <dl className="mt-2 grid gap-x-6 sm:grid-cols-2">
            {preview.glossary.map((g) => (
              <div key={g.id} className="py-2 text-sm">
                <dt lang="fr" className="inline font-semibold">
                  {g.fr}
                </dt>
                <dd className="inline text-muted"> · {g.en}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      <div className={LOCKED_CLASS}>{children}</div>
    </>
  );
}

/** Stands in while a premium text streams in: about the text's height, and no text. */
export function ReadingBodySkeleton({ words }: { words: number }) {
  const lines = Math.min(40, Math.max(8, Math.round(words / 13)));
  return (
    <div className="mt-8 space-y-3" aria-hidden="true" data-testid="reading-skeleton">
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} className={`h-4 animate-pulse rounded-full bg-border/60 ${i % 5 === 4 ? "w-2/3" : "w-full"}`} />
      ))}
    </div>
  );
}

function ReadingContent({ reading }: { reading: ReadingFull }) {
  const { meta, paragraphs, questions, glossary } = reading;
  // Listen buttons (Prompt 96) only where the text is already shown: they read these same strings and
  // fetch nothing. Their places (this row, each paragraph's right padding or margin, each glossary
  // row's end) are kept even before a voice is known, so nothing moves.
  return (
    <>
      <div lang="fr" className="mt-8 flex min-h-10 items-center justify-between gap-2" data-testid="reading-listen">
        <ListenAllButton paragraphs={paragraphs} />
        <SlowSwitch label="Lent" />
      </div>
      <article lang="fr" aria-label="Texte" className="mt-4 space-y-5" data-testid="reading-text">
        {paragraphs.map((p, i) => (
          <p
            key={i}
            id={paragraphAnchor(i + 1)}
            tabIndex={-1}
            className="relative scroll-mt-24 rounded-lg pr-10 font-serif text-lg leading-relaxed text-foreground focus:outline-2 focus:outline-offset-4 focus:outline-accent/60 lg:pr-0"
          >
            <span className="mr-2 font-sans text-xs font-semibold text-muted">§{i + 1}</span>
            {p}
            <ListenButton paragraphs={[p]} label={`Écouter le paragraphe ${i + 1}`} stopLabel="Arrêter" className="absolute -top-1.5 right-0 lg:-right-14" />
          </p>
        ))}
      </article>

      <p className="mt-6 sm:hidden">
        <a href="#practice" lang="fr" className="text-sm font-medium text-accent underline underline-offset-2">
          Aller aux questions ↓
        </a>
      </p>

      {glossary.length > 0 && (
        <section aria-labelledby="glossary-heading" className="mt-10 rounded-2xl border border-border bg-card/60 p-5">
          <h2 id="glossary-heading" lang="fr" className="text-sm font-semibold">
            Vocabulaire
          </h2>
          <dl className="mt-2 grid gap-x-6 sm:grid-cols-2">
            {glossary.map((g) => (
              <div key={g.id} className="relative min-h-10 py-2.5 pr-10 text-sm">
                <dt lang="fr" className="inline font-semibold">
                  {g.fr}
                </dt>
                <dd className="inline text-muted">
                  {" "}
                  · {g.en}
                  <ListenButton text={g.fr} label="Écouter" stopLabel="Arrêter" lang="fr" className="absolute right-0 top-0" />
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      <ExercisePlayer key={meta.id} lessonId={meta.id} exercises={questions} lang="fr" />
    </>
  );
}
