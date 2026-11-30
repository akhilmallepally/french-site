// Premium reading text, questions and glossary never reach client JavaScript (docs/plans/reading.md,
// section 3). The import-graph half of the proof; scripts/reading-bundle.test.ts scans the build.
// Run: npm run test:reading
//
// - No client module (a "use client" file, or anything it imports) reaches the reading loader, the
//   gate or the server-side access check.
// - Only lib/reading.ts reads content/reading; only lib/reading-access.ts calls loadReadingFull; only
//   lib/reading-gate.ts creates a ReadingAccess; lib/reading-access.ts is server-only.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, test } from "node:test";
import { clientGraph, forbiddenReached, rel, walkDir } from "./import-graph.ts";

const root = process.cwd();

/** Modules client code must never reach: the reading loader, the gate and the server-side check. */
export const READING_FORBIDDEN = ["lib/reading.ts", "lib/reading-gate.ts", "lib/reading-access.ts"];

/** Every app, components and lib source file (tests excluded), as [relative path, text]. */
function sources(base = root): [string, string][] {
  return ["app", "components", "lib"].flatMap((d) => walkDir(path.join(base, d))).map((f) => [rel(base, f), fs.readFileSync(f, "utf8")]);
}

describe("reading: the client import graph", () => {
  test("the walk finds a planted import of the reading loader through another module", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "reading-imports-"));
    const write = (f: string, text: string) => {
      fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
      fs.writeFileSync(path.join(dir, f), text);
    };
    write("lib/reading.ts", 'import fs from "node:fs";\nexport const listReadings = () => [];');
    write("lib/reading-name.ts", 'export const READING_SECTION_NAME = "Reading";');
    write("lib/helper.ts", 'export { listReadings } from "./reading";');
    write("components/leaky.tsx", '"use client";\nimport { listReadings } from "@/lib/helper";');
    write("components/fine.tsx", '"use client";\nimport { READING_SECTION_NAME } from "@/lib/reading-name";');
    const graph = clientGraph(dir);
    assert.deepEqual(forbiddenReached(dir, graph, READING_FORBIDDEN), ["lib/reading.ts (reached from components/leaky.tsx)"]);
  });

  test("no client module reaches the reading loader, the gate or the access check", () => {
    const graph = clientGraph(root);
    assert.ok(graph.entries.length > 10, `found ${graph.entries.length} client entries`);
    assert.deepEqual(forbiddenReached(root, graph, READING_FORBIDDEN), []);
  });
});

describe("reading: who reads the text and who grants access", () => {
  const files = sources();

  test("only lib/reading.ts names the content/reading folder", () => {
    const readers = files.filter(([, s]) => /["'`]content["'`]\s*,\s*["'`]reading["'`]|content\/reading/.test(s)).map(([f]) => f);
    assert.deepEqual(readers, ["lib/reading.ts"]);
  });

  test("only lib/reading-access.ts calls loadReadingFull, and it's server-only", () => {
    const callers = files.filter(([f, s]) => f !== "lib/reading.ts" && /\bloadReadingFull\(/.test(s)).map(([f]) => f);
    assert.deepEqual(callers, ["lib/reading-access.ts"]);
    const access = files.find(([f]) => f === "lib/reading-access.ts")![1];
    assert.match(access, /^import "server-only";/);
    assert.match(access, /decideReadingAccess\(meta, \{\s*currentUser: \(\) => getCurrentUser\(\),\s*entitlement: \(userId\) => hasActiveEntitlement\(userId, "lessons"\),/);
    assert.match(access, /if \(result\.status === "unknown"\) return \{ status: "unknown" \};/, "unknown access is its own state");
  });

  test("only lib/reading-gate.ts creates a ReadingAccess", () => {
    // An object literal { grant: "reading-access", … } (the ReadingAccess type itself says "readonly grant").
    const makers = files.filter(([, s]) => /\{\s*grant:\s*"reading-access"/.test(s)).map(([f]) => f);
    assert.deepEqual(makers, ["lib/reading-gate.ts"]);
  });
});
