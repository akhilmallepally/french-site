import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DialogueList } from "@/components/dialogue-list";
import { JsonLd } from "@/components/json-ld";
import { listDialogues } from "@/lib/dialogues";
import { HAS_DIALOGUES } from "@/lib/has-dialogues";
import { LEVEL_INFO, LEVELS, levelToSlug } from "@/lib/lessons";
import { breadcrumbList, pageMetadata } from "@/lib/seo";

type Props = PageProps<"/dialogues/[level]">;

export function generateStaticParams() {
  return LEVELS.map((level) => ({ level: levelToSlug(level) }));
}

const levelFrom = (slug: string) => LEVELS.find((l) => levelToSlug(l) === slug);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const level = levelFrom((await params).level);
  if (!level) return {};
  return {
    ...pageMetadata({
      title: `${level} French dialogues`,
      description: `${level} French conversations with translation, listen buttons, vocabulary and comprehension questions.`,
      path: `/dialogues/${levelToSlug(level)}`,
    }),
    ...(listDialogues().some((d) => d.level === level) ? {} : { robots: { index: false } }),
  };
}

export default async function DialogueLevelPage({ params }: Props) {
  const level = levelFrom((await params).level);
  if (!level || !HAS_DIALOGUES) notFound();
  return (
    <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <JsonLd data={breadcrumbList([{ name: "Dialogues", path: "/dialogues" }, { name: level, path: `/dialogues/${levelToSlug(level)}` }])} />
      <nav className="text-sm text-muted">
        <Link href="/dialogues" className="transition-colors hover:text-accent">
          Dialogues
        </Link>
      </nav>
      <h1 className="mt-4 font-serif text-4xl font-semibold tracking-tight">{level} dialogues</h1>
      <p className="mt-3 text-muted">{LEVEL_INFO[level].name}</p>
      <DialogueList items={listDialogues().filter((d) => d.level === level)} />
    </main>
  );
}
