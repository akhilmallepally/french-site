// Reads the static conjugation tables (public/conjugation, written by npm run build:conjugation) for the
// server-rendered verb pages and the sitemap. The trainer page fetches the same files in the browser.
import fs from "node:fs";
import path from "node:path";
import { answerKey, FREE_TENSES, type ConjugationIndex, type IndexVerb, type VerbFile } from "./conjugation.ts";

const DIR = path.join(process.cwd(), "public", "conjugation");

let index: ConjugationIndex | null = null;

export function conjugationIndex(): ConjugationIndex {
  index ??= JSON.parse(fs.readFileSync(path.join(DIR, "index.json"), "utf8")) as ConjugationIndex;
  return index;
}

export function indexVerb(slug: string): IndexVerb | null {
  return conjugationIndex().verbs.find((v) => v.slug === slug) ?? null;
}

/** A free verb's file, cut down to its free tenses (only these reach a free verb's page). */
export function freeVerbTables(slug: string): (Pick<VerbFile, "slug" | "inf" | "en" | "aux" | "pronominal"> & { tenses: { id: (typeof FREE_TENSES)[number]; cells: (string | string[])[] }[]; agreement: string[] }) | null {
  const meta = indexVerb(slug);
  if (!meta?.free) return null;
  const file = JSON.parse(fs.readFileSync(path.join(DIR, "verbs", `${slug}.json`), "utf8")) as VerbFile;
  return {
    slug: file.slug,
    inf: file.inf,
    en: file.en,
    aux: file.aux,
    pronominal: file.pronominal,
    tenses: FREE_TENSES.map((id) => ({ id, cells: file.tenses[id] ?? [] })),
    // With être (and only être), the passé composé's agreement, shown with elle and elles.
    agreement: file.aux === "être" && !file.auxAlso ? (["elle", "elles"] as const).map((s) => answerKey(file, "passe-compose", s).expected[0]) : [],
  };
}

export const verbHref = (slug: string) => `/conjugation/${slug}`;
