// The client import graph, shared by scripts/review-imports.test.ts and scripts/reading-imports.test.ts.
// Client code = every module with a "use client" directive in app/, components/ and lib/, and everything it
// imports (static, export-from, dynamic import(), require), as Next.js bundles it. A "use server" module
// imported from the client is only a reference to a server action, so the walk stops there.
import fs from "node:fs";
import path from "node:path";

const SOURCE = /\.(tsx?|jsx?|mjs|cjs)$/;
const EXTENSIONS = ["", ".ts", ".tsx", ".js", ".jsx", ".mjs", ".json", "/index.ts", "/index.tsx", "/index.js"];
const IMPORT = /\b(?:import|export)\s+(?:type\s+)?(?:[\w*{}\s,$]+?\s+from\s+)?["']([^"']+)["']|\bimport\(\s*["']([^"']+)["']\s*\)|\brequire\(\s*["']([^"']+)["']\s*\)/g;

export function directive(text: string): "client" | "server" | null {
  const m = /^(?:\s|\/\/[^\n]*\n|\/\*[\s\S]*?\*\/)*["']use (client|server)["']/.exec(text);
  return m ? (m[1] as "client" | "server") : null;
}

/** Module specifiers a file imports at run time (type-only imports are erased, so they're skipped). */
export function importsOf(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(IMPORT)) {
    if (/^\s*(import|export)\s+type\s/.test(m[0])) continue;
    out.push(m[1] ?? m[2] ?? m[3]);
  }
  return out;
}

export function resolve(fromFile: string, spec: string, base: string): string | null {
  let target: string;
  if (spec.startsWith("@/")) target = path.join(base, spec.slice(2));
  else if (spec.startsWith(".")) target = path.resolve(path.dirname(fromFile), spec);
  else return null; // a package
  for (const ext of EXTENSIONS) {
    const f = target + ext;
    if (fs.existsSync(f) && fs.statSync(f).isFile()) return f;
  }
  // "./x.ts" written with its extension but not on disk, or a missing file: nothing to follow.
  return null;
}

export function walkDir(d: string): string[] {
  if (!fs.existsSync(d)) return [];
  return fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(d, e.name);
    if (e.isDirectory()) return e.name === "node_modules" || e.name.startsWith(".") ? [] : walkDir(p);
    return SOURCE.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [p] : [];
  });
}

export type ClientGraph = { entries: string[]; reached: Map<string, string> };

/** Every module reachable from client code, with the client entry it was reached from. */
export function clientGraph(base: string, dirs = ["app", "components", "lib"], extraEntries: string[] = []): ClientGraph {
  const files = dirs.flatMap((d) => walkDir(path.join(base, d)));
  const entries = [...files.filter((f) => directive(fs.readFileSync(f, "utf8")) === "client"), ...extraEntries.map((e) => path.join(base, e))];
  return walkGraph(base, entries, true);
}

/**
 * Every module reachable from `entries`. With `stopAtServer`, a "use server" module other than an
 * entry is a leaf (the client only gets a reference to it). Bare specifiers (packages, node:fs) are
 * kept in `packages` by the file that imports them.
 */
export function walkGraph(base: string, entries: string[], stopAtServer: boolean): ClientGraph & { packages: Map<string, string[]> } {
  const reached = new Map<string, string>();
  const packages = new Map<string, string[]>();
  const stack = entries.map((e) => [e, e] as const);
  while (stack.length) {
    const [file, entry] = stack.pop()!;
    if (reached.has(file)) continue;
    reached.set(file, entry);
    if (!SOURCE.test(file)) continue; // JSON: a leaf
    const text = fs.readFileSync(file, "utf8");
    if (stopAtServer && file !== entry && directive(text) === "server") continue; // a server action reference
    for (const spec of importsOf(text)) {
      const next = resolve(file, spec, base);
      if (next && !reached.has(next)) stack.push([next, entry]);
      else if (!next && !spec.startsWith(".") && !spec.startsWith("@/")) packages.set(file, [...(packages.get(file) ?? []), spec]);
    }
  }
  return { entries, reached, packages };
}

export const rel = (base: string, f: string) => path.relative(base, f).split(path.sep).join("/");

export function forbiddenReached(base: string, graph: ClientGraph, forbidden: string[]): string[] {
  return [...graph.reached]
    .filter(([f]) => forbidden.includes(rel(base, f)))
    .map(([f, entry]) => `${rel(base, f)} (reached from ${rel(base, entry)})`);
}
