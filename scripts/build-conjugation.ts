// Writes the conjugation trainer's static data (served from the CDN, no server work):
//   public/conjugation/index.json         the verb list (rank, free flag), persons, tenses and levels
//   public/conjugation/verbs/<slug>.json  one verb: meaning, auxiliary, participle and every tense
//   scripts/conjugation-published-ids.json  every verb slug published so far (never shrinks)
// Run: npm run build:conjugation     (works in PowerShell; no shell commands)
// The same list always gives byte-identical files; test:conjugation fails when they're out of date.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { auxiliaries, auxOf, bareForms, conjugate } from "../lib/conjugate.ts";
import { FREE_TENSES, FREE_VERB_COUNT, IMPERATIVE_PERSONS, PERSONS, TENSES, type ConjugationIndex, type VerbFile } from "../lib/conjugation.ts";
import { displayInfinitive, verbSlug, VERBS } from "../lib/conjugation-verbs.ts";

export const CONJUGATION_DIR = path.join(process.cwd(), "public", "conjugation");
export const PUBLISHED_FILE = path.join(process.cwd(), "scripts", "conjugation-published-ids.json");

export function buildVerbFiles(): VerbFile[] {
  const aux = auxiliaries(VERBS);
  return [...VERBS]
    .sort((a, b) => a.rank - b.rank)
    .map((d) => {
      return {
        slug: verbSlug(d),
        inf: displayInfinitive(d),
        en: d.en,
        rank: d.rank,
        free: d.rank <= FREE_VERB_COUNT,
        pronominal: !!d.pronominal,
        aux: auxOf(d),
        ...(d.auxAlso ? { auxAlso: d.auxAlso } : {}),
        pp: bareForms(d).pp,
        tenses: conjugate(d, aux),
      };
    });
}

/** Header fields on one line, then one line per tense: small, and readable in a diff. */
export function serializeVerb(f: VerbFile): string {
  const { tenses, ...head } = f;
  const fields = Object.entries(head).map(([k, val]) => `${JSON.stringify(k)}: ${JSON.stringify(val)}`);
  const lines = Object.entries(tenses).map(([k, val]) => `    ${JSON.stringify(k)}: ${JSON.stringify(val)}`);
  return `{\n  ${fields.join(", ")},\n  "tenses": {\n${lines.join(",\n")}\n  }\n}\n`;
}

export function serializeIndex(files: VerbFile[]): string {
  const index: ConjugationIndex = {
    persons: PERSONS,
    imperativePersons: IMPERATIVE_PERSONS,
    tenses: TENSES,
    freeTenses: FREE_TENSES,
    verbs: files.map(({ slug, inf, en, rank, free, pronominal }) => ({ slug, inf, en, rank, free, pronominal })),
  };
  const { verbs, ...head } = index;
  const fields = Object.entries(head).map(([k, val]) => `  ${JSON.stringify(k)}: ${JSON.stringify(val)}`);
  return `{\n${fields.join(",\n")},\n  "verbs": [\n${verbs.map((x) => `    ${JSON.stringify(x)}`).join(",\n")}\n  ]\n}\n`;
}

export type ConjugationBuild = { texts: Map<string, string>; published: string; missing: string[] };

/** Every output file by its path relative to public/conjugation, plus the published-id list. */
export function buildConjugation(publishedFile = PUBLISHED_FILE): ConjugationBuild {
  const files = buildVerbFiles();
  const texts = new Map<string, string>();
  texts.set("index.json", serializeIndex(files));
  for (const f of files) texts.set(`verbs/${f.slug}.json`, serializeVerb(f));
  const slugs = files.map((f) => f.slug);
  const old: string[] = fs.existsSync(publishedFile) ? JSON.parse(fs.readFileSync(publishedFile, "utf8")) : [];
  const missing = old.filter((s) => !slugs.includes(s));
  const all = [...old, ...slugs.filter((s) => !old.includes(s))];
  return { texts, published: JSON.stringify(all, null, 2) + "\n", missing };
}

const readLf = (file: string) => (fs.existsSync(file) ? fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n") : null);

/** Files that differ from a fresh build, plus stray files in verbs/. Empty when up to date. */
export function staleConjugationFiles(dir = CONJUGATION_DIR, publishedFile = PUBLISHED_FILE): string[] {
  const build = buildConjugation(publishedFile);
  const stale = [...build.texts].filter(([rel, text]) => readLf(path.join(dir, rel)) !== text).map(([rel]) => rel);
  const verbsDir = path.join(dir, "verbs");
  if (fs.existsSync(verbsDir)) {
    for (const name of fs.readdirSync(verbsDir)) if (!build.texts.has(`verbs/${name}`)) stale.push(`verbs/${name} (not in the verb list)`);
  }
  if (readLf(publishedFile) !== build.published) stale.push(path.basename(publishedFile));
  return stale;
}

function main() {
  const build = buildConjugation();
  if (build.missing.length) {
    console.error(`Published verb slugs are missing from the list (slugs are permanent): ${build.missing.join(", ")}`);
    process.exit(1);
  }
  const verbsDir = path.join(CONJUGATION_DIR, "verbs");
  fs.mkdirSync(verbsDir, { recursive: true });
  for (const name of fs.readdirSync(verbsDir)) if (!build.texts.has(`verbs/${name}`)) fs.rmSync(path.join(verbsDir, name));
  for (const [rel, text] of build.texts) fs.writeFileSync(path.join(CONJUGATION_DIR, rel), text);
  fs.writeFileSync(PUBLISHED_FILE, build.published);
  const sizes = [...build.texts].map(([rel, t]) => ({ rel, bytes: Buffer.byteLength(t) }));
  const verbSizes = sizes.filter((s) => s.rel.startsWith("verbs/")).map((s) => s.bytes);
  const total = sizes.reduce((n, s) => n + s.bytes, 0);
  console.log(`Wrote ${sizes.length} files to public/conjugation (${(total / 1024).toFixed(1)} KB).`);
  console.log(`index.json ${(sizes[0].bytes / 1024).toFixed(1)} KB; verb files ${(Math.min(...verbSizes) / 1024).toFixed(1)} to ${(Math.max(...verbSizes) / 1024).toFixed(1)} KB.`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();
