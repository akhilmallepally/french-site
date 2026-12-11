import type { Metadata } from "next";
import Link from "next/link";
import { pageMetadata } from "@/lib/seo";
import { ConjugationTrainer } from "@/components/conjugation-trainer";

export const metadata: Metadata = pageMetadata({
  title: "French conjugation trainer",
  description: "Practise the forms of the 100 most common French verbs in 13 tenses, A1 to B2. The first 20 verbs are free in the présent and the passé composé.",
  path: "/conjugation",
});

// Static: the verbs are fetched in the browser from public/conjugation, and premium verbs and tenses are
// locked in the page only (docs/plans/conjugation.md).
export default function ConjugationPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <h1 className="font-serif text-4xl font-semibold tracking-tight">Conjugation</h1>
      <p className="mt-3 max-w-2xl text-muted">
        Practise the forms of the 100 most common verbs: choose a verb and a tense and type every form, or take a mixed drill of ten
        quick questions.
      </p>
      <p className="mt-2 text-sm text-muted">
        Want tense rules, C1 usage notes and regular endings first?{" "}
        <Link href="/tenses" className="font-medium text-accent underline underline-offset-2 hover:opacity-80">
          Browse the 18 French tenses →
        </Link>
      </p>
      <ConjugationTrainer />
    </main>
  );
}
