import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { TenseReference } from "@/components/tense-reference";
import { getTenses } from "@/lib/tenses-data";

export const metadata: Metadata = pageMetadata({
  title: "French tenses at C1: rules, usage and tables",
  description:
    "A free C1 reference for 18 French tenses and verb forms: the rule, how each one is used in formal French, an example sentence, and the forms of -er, -ir and key irregular verbs.",
  path: "/tenses",
});

// Static and free: the data (content/tenses/tenses.json) is read at build time.
export default function TensesPage() {
  const tenses = getTenses();
  return (
    <main className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
      <h1 className="font-serif text-4xl font-semibold tracking-tight">French tenses</h1>
      <p className="mt-3 max-w-2xl text-muted">
        A C1 reference to read, not drill. Choose a tense to see its rule, how it&rsquo;s used in formal French, an example, and its
        forms for -er verbs, -ir verbs and key irregular verbs. Tap a verb for an example sentence.
      </p>
      <TenseReference tenses={tenses} />
    </main>
  );
}
