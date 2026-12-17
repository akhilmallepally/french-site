// Writes lib/generated/tcf-published-ids.json: every TCF id ever published, so an id can't be removed,
// renamed or used again for something else. Run: npm run build:tcf-ids (works in PowerShell).
// validate:content fails when a published id has gone or a new one isn't listed (tcfIdProblems).
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parseTcf, type TcfContent } from "../lib/tcf.ts";

export const TCF_PUBLISHED_FILE = path.join(process.cwd(), "lib", "generated", "tcf-published-ids.json");
export const TCF_IDS_COMMAND = "npm run build:tcf-ids";

export const tcfIds = (content: TcfContent): string[] => Object.values(content).flatMap((items: { id: string }[]) => items.map((x) => x.id)).sort();

const published = (file: string): string[] => (JSON.parse(fs.readFileSync(file, "utf8")) as { ids: string[] }).ids;

export function tcfIdProblems(content: TcfContent, file = TCF_PUBLISHED_FILE): string[] {
  const rel = path.relative(process.cwd(), file);
  if (!fs.existsSync(file)) return [`${rel} is missing. Run: ${TCF_IDS_COMMAND}`];
  const now = new Set(tcfIds(content));
  const listed = new Set(published(file));
  const gone = [...listed].filter((id) => !now.has(id));
  const fresh = [...now].filter((id) => !listed.has(id));
  return [
    ...(gone.length ? [`${gone.length} published TCF id(s) no longer exist (ids are permanent): ${gone.slice(0, 8).join(", ")}`] : []),
    ...(fresh.length ? [`${fresh.length} TCF id(s) aren't published yet: ${fresh.slice(0, 8).join(", ")}. Run: ${TCF_IDS_COMMAND}`] : []),
  ];
}

// CLI (skipped when another script imports this file). Ids are only ever added.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { content, errors } = parseTcf(path.join(process.cwd(), "content", "tcf"));
  if (errors.length) {
    console.error(errors.join("\n"));
    process.exit(1);
  }
  const old = fs.existsSync(TCF_PUBLISHED_FILE) ? published(TCF_PUBLISHED_FILE) : [];
  const ids = [...new Set([...old, ...tcfIds(content)])].sort();
  fs.writeFileSync(TCF_PUBLISHED_FILE, JSON.stringify({ ids }, null, 1) + "\n");
  console.log(`Wrote ${path.relative(process.cwd(), TCF_PUBLISHED_FILE)}: ${ids.length} ids.`);
}
