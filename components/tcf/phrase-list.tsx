// The phrase cards of the TCF phrasebooks, shared by the free list, the preview and the full list.
// Server component; the Listen button is the only client part.
import { ListenButton } from "@/components/listen";
import type { TcfPhrase } from "@/lib/tcf";

export function PhraseCard({ p }: { p: TcfPhrase }) {
  return (
    <li className="rounded-2xl border border-border bg-card px-4 py-3" data-testid="tcf-phrase">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p lang="fr" className="font-serif text-lg leading-snug">
            {p.fr}
          </p>
          <p className="mt-0.5 text-sm text-muted">{p.en}</p>
        </div>
        <span className="rounded-full border border-border bg-background px-2.5 py-0.5 text-xs font-medium text-muted">{p.level}</span>
        <span className="h-10 w-10 shrink-0">
          <ListenButton paragraphs={[p.fr]} label={`Listen to: ${p.fr}`} />
        </span>
      </div>
      {p.example && (
        <p className="mt-2 text-sm">
          <span lang="fr">{p.example.fr}</span> <span className="text-muted">({p.example.en})</span>
        </p>
      )}
      {p.note && <p className="mt-1 text-sm text-muted">Tip: {p.note}</p>}
    </li>
  );
}

/** Phrases grouped by category, in order of first appearance. */
export function PhraseGroups({ phrases }: { phrases: TcfPhrase[] }) {
  const categories = [...new Set(phrases.map((p) => p.category))];
  return (
    <>
      {categories.map((category) => (
        <section key={category} className="mt-6">
          <h3 className="font-serif text-2xl font-semibold">{category}</h3>
          <ul className="mt-3 space-y-3">
            {phrases
              .filter((p) => p.category === category)
              .map((p) => (
                <PhraseCard key={p.id} p={p} />
              ))}
          </ul>
        </section>
      ))}
    </>
  );
}
