// The lesson article, vocab tables and exercises. Server component. It loads the full body only with a
// LessonAccess, so for a paid lesson it runs only after the server-side sign-in and entitlement check;
// without access, only the public preview (no vocab, no exercises) is loaded.
import type { ReactNode } from "react";
import { MDXRemote } from "next-mdx-remote/rsc";
import remarkGfm from "remark-gfm";
import { ExercisePlayer } from "@/components/exercise-player";
import { Example, mdxComponents, VocabTable } from "@/components/mdx";
import { SignInPanel } from "@/components/sign-in-panel";
import { PaywallPanel } from "@/components/paywall-panel";
import { checkLessonAccess } from "@/lib/auth";
import { AccessUnknown } from "@/components/access-unknown";
import { getLessonById, loadLessonFull, loadLessonPreview, loadLessonUpcomingHeadings, type LessonAccess, type LessonMeta } from "@/lib/lessons";
import { LOCKED_CLASS, splitLessonBody } from "@/lib/lesson-preview";

/** The "Computer voice, may not be perfect." note, by the first Listen button of a pronunciation lesson. */
function noteTaker(initial: boolean) {
  let left = initial;
  return () => {
    const note = left;
    left = false;
    return note;
  };
}

const PROSE =
  "prose prose-lg mt-8 max-w-none prose-headings:font-serif prose-headings:font-semibold prose-headings:text-foreground prose-p:text-foreground prose-li:text-foreground prose-strong:text-foreground prose-a:text-accent prose-a:underline-offset-2";
const MDX_OPTIONS = { mdxOptions: { remarkPlugins: [remarkGfm] } };

/**
 * Renders the full lesson. Requires proof of access (lib/auth.ts). For a paid lesson (`paid`), the
 * part a visitor without access doesn't see (from the second teaching section on, and the exercises)
 * sits in LOCKED_CLASS, the element its structured data names as the paywalled part.
 */
export function LessonBody({ access, paid = false }: { access: LessonAccess; paid?: boolean }) {
  const lesson = loadLessonFull(access);
  const pronunciation = getLessonById(lesson.id)?.tags.includes("pronunciation") ?? false;
  const parts = paid ? splitLessonBody(lesson.body) : { head: lesson.body, rest: "" };
  // Each part takes the note only if no earlier part has a Listen button (the parts render separately).
  const takeHeadNote = noteTaker(pronunciation);
  const takeRestNote = noteTaker(pronunciation && !/<(Example|VocabTable)\b/.test(parts.head));
  const components = (takeNote: () => boolean) => ({
    ...mdxComponents,
    VocabTable: ({ group }: { group?: string }) => <VocabTable items={lesson.vocab} group={group} note={takeNote()} />,
    Example: (props: { fr: string; en: string }) => <Example {...props} note={takeNote()} />,
  });
  const exercises = lesson.exercises.length > 0 && <ExercisePlayer key={lesson.id} lessonId={lesson.id} exercises={lesson.exercises} />;
  return (
    <>
      <article className={PROSE}>
        <MDXRemote source={parts.head} components={components(takeHeadNote)} options={MDX_OPTIONS} />
        {paid && parts.rest.trim() && (
          <div className={LOCKED_CLASS}>
            <MDXRemote source={parts.rest} components={components(takeRestNote)} options={MDX_OPTIONS} />
          </div>
        )}
      </article>

      {paid ? exercises && <div className={LOCKED_CLASS}>{exercises}</div> : exercises}
    </>
  );
}

/**
 * A paid lesson's public preview (lib/lesson-preview.ts): the objective and the start of the first
 * teaching section, with no recaps, vocab tables, vocab data or exercises. The same for every
 * visitor without access. A pointer-events-none gradient fades the bottom three lines into the page
 * background without changing layout height.
 */
export function LessonPreview({ meta }: { meta: LessonMeta }) {
  const preview = loadLessonPreview(meta);
  const takeNote = noteTaker(meta.tags.includes("pronunciation"));
  return (
    <article className={`${PROSE} relative`} data-testid="lesson-preview">
      <MDXRemote
        source={preview.body}
        components={{ ...mdxComponents, Example: (props: { fr: string; en: string }) => <Example {...props} note={takeNote()} /> }}
        options={MDX_OPTIONS}
      />
      <div
        aria-hidden="true"
        className="not-prose pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-background via-background/70 to-transparent"
      />
    </article>
  );
}

/**
 * A gated lesson. Runs at request time inside <Suspense>:
 * - Signed out: the public preview, then SignInPanel
 * - Signed in unpaid: the public preview, then PaywallPanel with live founder count and checkout
 * - Access check failed: "Couldn't check your access" with Retry (no paywall, no lesson)
 * - Paid: loads and renders the full lesson body and exercises
 */
export async function GatedLessonBody({ meta }: { meta: LessonMeta }) {
  const result = await checkLessonAccess(meta);

  if (result.status === "unknown") return <AccessUnknown />;
  if (result.status === "unpaid") {
    const upcomingHeadings = loadLessonUpcomingHeadings(meta);
    return (
      <PreviewThenPanel meta={meta}>
        <PaywallPanel
          offer={result.offer}
          nowMs={result.nowMs}
          next={meta.href}
          upcomingHeadings={upcomingHeadings}
          buttonLabelPrefix="Keep learning"
        />
      </PreviewThenPanel>
    );
  }
  if (result.status === "signed-out") {
    const upcomingHeadings = loadLessonUpcomingHeadings(meta);
    return (
      <PreviewThenPanel meta={meta}>
        <SignInPanel next={meta.href} offer={result.offer} nowMs={result.nowMs} upcomingHeadings={upcomingHeadings} />
      </PreviewThenPanel>
    );
  }

  return <LessonBody access={result.access} paid />;
}

/** The public preview, then the unlock panel where the rest of the lesson would be (the locked part). */
function PreviewThenPanel({ meta, children }: { meta: LessonMeta; children: ReactNode }) {
  return (
    <>
      <LessonPreview meta={meta} />
      <div className={LOCKED_CLASS}>{children}</div>
    </>
  );
}

/** Shown while the gated body streams in. No lesson content. */
export function LessonBodySkeleton() {
  return (
    <div className="mt-8 space-y-4" aria-hidden="true">
      <div className="h-4 w-3/4 animate-pulse rounded-full bg-border/60" />
      <div className="h-4 w-full animate-pulse rounded-full bg-border/60" />
      <div className="h-4 w-5/6 animate-pulse rounded-full bg-border/60" />
      <div className="mt-8 h-40 animate-pulse rounded-2xl border border-border bg-card/60" />
    </div>
  );
}
