// Renders a .tsx component under plain Node, for tests (Node's type stripping can't read JSX): each
// project file is compiled to CommonJS with the TypeScript compiler, "@/" resolves to the project
// root, and `stubs` replaces modules that need a browser or a server.
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import ts from "typescript";

const root = process.cwd();
const require = createRequire(path.join(root, "package.json"));

/** `T` names the exports the test uses. */
export function loadTsx<T extends object>(file: string, stubs: Record<string, unknown> = {}): T {
  const cache = new Map<string, { exports: unknown }>();
  const load = (full: string): unknown => {
    const seen = cache.get(full);
    if (seen) return seen.exports;
    const compiled: { exports: unknown } = { exports: {} };
    cache.set(full, compiled);
    if (full.endsWith(".json")) return (compiled.exports = JSON.parse(fs.readFileSync(full, "utf8")));
    const code = ts.transpileModule(fs.readFileSync(full, "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    }).outputText;
    const from = (name: string) => {
      if (name in stubs) return stubs[name];
      if (!name.startsWith("@/") && !name.startsWith(".")) return require(name);
      const base = name.startsWith("@/") ? path.join(root, name.slice(2)) : path.join(path.dirname(full), name);
      const found = [base, `${base}.tsx`, `${base}.ts`].find((p) => fs.existsSync(p) && fs.statSync(p).isFile());
      if (!found) throw new Error(`Cannot resolve "${name}" from ${full}`);
      return load(found);
    };
    new Function("require", "module", "exports", code)(from, compiled, compiled.exports);
    return compiled.exports;
  };
  return load(path.join(root, file)) as T;
}
