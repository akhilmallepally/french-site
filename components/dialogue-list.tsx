// The dialogues of one level, as the two listing pages show them: metadata only. Paid ones show the
// same lock as paid reading texts (it streams in, and disappears for learners with access).
import Link from "next/link";
import { Suspense } from "react";
import { AccessLock, LockSlot } from "@/components/access-lock";
import { ComingSoon } from "@/components/lesson-ui";
import type { DialogueMeta } from "@/lib/dialogues";

export function DialogueList({ items }: { items: DialogueMeta[] }) {
  if (!items.length) {
    return (
      <p className="mt-3 text-muted">
        <ComingSoon />
      </p>
    );
  }
  return (
    <ol className="mt-3 divide-y divide-border rounded-2xl border border-border bg-card">
      {items.map((d) => (
        <li key={d.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 py-3.5" data-testid="dialogue-item">
          <div className="min-w-0 basis-full sm:basis-0 sm:grow">
            <Link href={d.href} className="font-medium hover:text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
              {d.title}
            </Link>
            <p className="text-sm text-muted">{d.setting}</p>
          </div>
          {d.access === "free" ? (
            <span className="inline-flex h-6 min-w-[8.5rem] items-center">
              <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-900">Free</span>
            </span>
          ) : (
            <Suspense fallback={<LockSlot subject={d.title} locked={null} />}>
              <AccessLock subject={d.title} />
            </Suspense>
          )}
        </li>
      ))}
    </ol>
  );
}
