import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/json-ld";
import { ListenButton, SlowSwitch } from "@/components/listen";
import { tcfMetadata, tcfResource } from "@/components/tcf/meta";
import { Crumbs, PageHeader } from "@/components/tcf/parts";
import { breadcrumbList } from "@/lib/seo";
import { loadTcfFree, tcfVisible } from "@/lib/tcf";

const PATH = "/tcf/speaking/tache-3/phrasebook";
const TITLE = "Tâche 3 phrasebook";
const DESCRIPTION = "Free French words and phrases for comparing city and town life in Tâche 3 of the TCF speaking test, with translations, examples and audio.";

export function generateMetadata(): Metadata {
  return tcfMetadata(TITLE, DESCRIPTION, PATH);
}

export default function PhrasebookPage() {
  if (!tcfVisible()) notFound();
  const phrases = loadTcfFree("phrase").filter((p) => p.task === 3);
  const categories = [...new Set(phrases.map((p) => p.category))];
  return (
    <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <JsonLd data={[tcfResource(TITLE, DESCRIPTION, PATH), breadcrumbList([{ name: "TCF", path: "/tcf/speaking" }, { name: "Tâche 3", path: "/tcf/speaking/tache-3" }, { name: "Phrasebook", path: PATH }])]} />
      <Crumbs items={[{ name: "TCF", href: "/tcf/speaking" }, { name: "Tâche 3", href: "/tcf/speaking/tache-3" }]} />
      <PageHeader free title="Phrasebook: city or town" intro="Words and moves for comparing city and town life. Say each one aloud, then use it in an argument of your own." />
      <div className="mt-4 flex justify-end">
        <SlowSwitch />
      </div>
      {categories.map((category) => (
        <section key={category} className="mt-6">
          <h2 className="font-serif text-2xl font-semibold">{category}</h2>
          <ul className="mt-3 space-y-3">
            {phrases
              .filter((p) => p.category === category)
              .map((p) => (
                <li key={p.id} className="rounded-2xl border border-border bg-card px-4 py-3" data-testid="tcf-phrase">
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
              ))}
          </ul>
        </section>
      ))}
    </main>
  );
}
