import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/json-ld";
import { tcfMetadata, tcfResource } from "@/components/tcf/meta";
import { Crumbs, PageHeader } from "@/components/tcf/parts";
import { breadcrumbList } from "@/lib/seo";
import { listTcfDialogues, tcfVisible } from "@/lib/tcf";

const PATH = "/tcf/speaking/tache-3/dialogues";
const TITLE = "Tâche 3 model answers";
const DESCRIPTION = "Model French answers for Tâche 3 of the TCF speaking test, with translation, audio and the key moves in bold: one free answer, and more with full access.";

export function generateMetadata(): Metadata {
  return tcfMetadata(TITLE, DESCRIPTION, PATH);
}

export default function DialogueListPage() {
  if (!tcfVisible()) notFound();
  const dialogues = listTcfDialogues(3);
  return (
    <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <JsonLd data={[tcfResource(TITLE, DESCRIPTION, PATH), breadcrumbList([{ name: "TCF", path: "/tcf/speaking" }, { name: "Tâche 3", path: "/tcf/speaking/tache-3" }, { name: "Model answers", path: PATH }])]} />
      <Crumbs items={[{ name: "TCF", href: "/tcf/speaking" }, { name: "Tâche 3", href: "/tcf/speaking/tache-3" }]} />
      <PageHeader title="Model answers" intro="Listen to a whole answer, then hide your lines and give it yourself." />
      <ol className="mt-8 divide-y divide-border rounded-2xl border border-border bg-card">
        {dialogues.map((d) => (
          <li key={d.id} className="flex items-center justify-between gap-4 px-5 py-3.5">
            <Link href={d.href} className="font-medium hover:text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
              {d.title}
            </Link>
            {d.access === "free" ? (
              <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-900">Free</span>
            ) : (
              <span className="rounded-full border border-border px-2.5 py-0.5 text-xs font-medium text-muted">Locked</span>
            )}
          </li>
        ))}
      </ol>
    </main>
  );
}
