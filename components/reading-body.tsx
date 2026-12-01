// A reading text's paragraphs, glossary and questions (docs/plans/reading.md, section 4). Server
// component. The text is loaded only through lib/reading-access.ts: a free text is granted without
// reading the request (so its page is prerendered whole), a premium one only after the server-side
// sign-in and access check, inside <Suspense>.
import { ExercisePlayer } from "@/components/exercise-player";
import { AccessUnknown } from "@/components/access-unknown";
import { PaywallPanel } from "@/components/paywall-panel";
import { SignInPanel } from "@/components/sign-in-panel";
import { checkReadingAccess } from "@/lib/reading-access";
import type { ReadingFull, ReadingMeta } from "@/lib/reading";
import { paragraphAnchor } from "@/lib/reading-labels";

/** A free text: granted at once, no request data. */
export async function FreeReadingBody({ meta }: { meta: ReadingMeta }) {
  const result = await checkReadingAccess(meta);
  if (result.status !== "granted") return <AccessUnknown />; // never happens for a free text
  return <ReadingContent reading={result.reading} />;
}

/**
 * A premium text. Runs at request time inside <Suspense>:
 * - signed out: the sign-in panel; unpaid: the paywall; check failed: "Couldn't check your access";
 * - access: the text, glossary and questions.
 */
export async function GatedReadingBody({ meta }: { meta: ReadingMeta }) {
  const result = await checkReadingAccess(meta);
  if (result.status === "signed-out") return <SignInPanel next={meta.href} offer={result.offer} nowMs={result.nowMs} />;
  if (result.status === "unknown") return <AccessUnknown />;
  if (result.status === "unpaid") return <PaywallPanel offer={result.offer} nowMs={result.nowMs} next={meta.href} />;
  return <ReadingContent reading={result.reading} />;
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
  return (
    <>
      <article lang="fr" aria-label="Texte" className="mt-8 space-y-5" data-testid="reading-text">
        {paragraphs.map((p, i) => (
          <p
            key={i}
            id={paragraphAnchor(i + 1)}
            tabIndex={-1}
            className="scroll-mt-24 rounded-lg font-serif text-lg leading-relaxed text-foreground focus:outline-2 focus:outline-offset-4 focus:outline-accent/60"
          >
            <span className="mr-2 font-sans text-xs font-semibold text-muted">§{i + 1}</span>
            {p}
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
          <dl className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-2">
            {glossary.map((g) => (
              <div key={g.id} className="text-sm">
                <dt lang="fr" className="inline font-semibold">
                  {g.fr}
                </dt>
                <dd className="inline text-muted"> · {g.en}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      <ExercisePlayer key={meta.id} lessonId={meta.id} exercises={questions} lang="fr" />
    </>
  );
}
