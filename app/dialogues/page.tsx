import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DialogueList } from "@/components/dialogue-list";
import { JsonLd } from "@/components/json-ld";
import { listDialogues } from "@/lib/dialogues";
import { HAS_DIALOGUES } from "@/lib/has-dialogues";
import { LEVEL_INFO, LEVELS, levelToSlug } from "@/lib/lessons";
import { breadcrumbList, pageMetadata } from "@/lib/seo";

export function generateMetadata(): Metadata {
  return pageMetadata({
    title: "French dialogues with audio and translation",
    description: "French conversations from A1 to C2 with translation, listen buttons, vocabulary and comprehension questions.",
    path: "/dialogues",
  });
}

export default function DialoguesPage() {
  if (!HAS_DIALOGUES) notFound(); // the proxy answers 404 first (lib/known-paths.ts)
  const dialogues = listDialogues();
  return (
    <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <JsonLd data={breadcrumbList([{ name: "Dialogues", path: "/dialogues" }])} />
      <h1 className="font-serif text-4xl font-semibold tracking-tight">Dialogues</h1>
      <p className="mt-3 max-w-2xl text-muted">
        Conversations in French from A1 to C2, with a translation, listen buttons read by your device&apos;s French voice, vocabulary and questions.
      </p>
      {LEVELS.map((level) => (
        <section key={level} id={levelToSlug(level)} aria-labelledby={`${level}-heading`} className="mt-10 scroll-mt-6">
          <h2 id={`${level}-heading`} className="font-serif text-2xl font-semibold">
            <Link href={`/dialogues/${levelToSlug(level)}`} className="hover:text-accent">
              {level} <span className="font-sans text-base font-normal text-muted">· {LEVEL_INFO[level].name}</span>
            </Link>
          </h2>
          <DialogueList items={dialogues.filter((d) => d.level === level)} />
        </section>
      ))}
    </main>
  );
}
