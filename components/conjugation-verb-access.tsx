"use client";
// A premium verb's page (/conjugation/envoyer): the lock and the usual link to /pricing for learners
// without access, the neutral state when the check failed, and the Practise button with access.
import Link from "next/link";
import { ConjLockPanel, focusRing, useConjugationAccess } from "@/components/conjugation-access";

export function ConjugationVerbAccess({ slug, inf }: { slug: string; inf: string }) {
  const { access, retry } = useConjugationAccess();
  if (access !== "yes") return <ConjLockPanel access={access} retry={retry} what={inf} />;
  return (
    <div className="flex min-h-28 flex-col items-center justify-center rounded-2xl border border-border bg-card px-5 py-6 text-center">
      <p className="text-sm text-muted">Every tense of this verb is open to you in the trainer.</p>
      <Link
        href={`/conjugation?verb=${slug}`}
        className={`mt-3 inline-flex min-h-11 items-center justify-center rounded-full bg-accent px-6 py-2.5 font-medium text-white transition hover:opacity-90 ${focusRing}`}
      >
        Practise <span lang="fr" className="ml-1">{inf}</span>
      </Link>
    </div>
  );
}
