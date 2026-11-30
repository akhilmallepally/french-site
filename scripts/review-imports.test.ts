// The no-leak guarantee for review card text (docs/plans/review.md, section 6 rules): no client code
// imports the card text files, directly or through other modules. The text scan of the build
// (scripts/review-bundle.test.ts) stays as a backup.
// Run: npm run test:review
//
// Client code = every module with a "use client" directive in app/, components/ and lib/, and
// everything it imports (static, export-from, dynamic import(), require), as Next.js bundles it. A
// "use server" module imported from the client is only a reference to a server action, so the walk
// stops there.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, test } from "node:test";
import { clientGraph, forbiddenReached as reached, rel, walkGraph } from "./import-graph.ts";

const forbiddenReached = (base: string, graph: ReturnType<typeof clientGraph>, forbidden = FORBIDDEN) => reached(base, graph, forbidden);

const root = process.cwd();
/** Text-only forbidden in client code: the whole card files and the server module that reads them. */
export const FORBIDDEN = ["lib/generated/review-cards-paid.json", "lib/generated/review-cards-free.json", "lib/review-cards-server.ts"];

export { clientGraph, importsOf, walkGraph, type ClientGraph } from "./import-graph.ts";

describe("client import graph", () => {
  test("finds a planted import, through other modules, and stops at server actions", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "review-imports-"));
    const write = (f: string, text: string) => {
      fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
      fs.writeFileSync(path.join(dir, f), text);
    };
    write("lib/generated/review-cards-paid.json", "{}");
    write("lib/generated/review-cards-free.json", "{}");
    write("lib/review-cards-server.ts", 'import "server-only";\nimport paid from "@/lib/generated/review-cards-paid.json";');
    write("lib/helper.ts", 'export { default } from "./generated/review-cards-free.json";');
    write("components/leaky.tsx", '"use client";\nimport type { X } from "@/lib/review-cards-server";\nconst h = () => import("../lib/helper");');
    write("components/safe.tsx", "'use client';\nimport { act } from \"@/app/actions/review\";");
    write("app/actions/review.ts", '"use server";\nimport "@/lib/review-cards-server";\nexport async function act() {}');
    write("app/page.tsx", 'import "@/lib/review-cards-server";'); // a server component may
    const graph = clientGraph(dir);
    assert.deepEqual(graph.entries.map((f) => rel(dir, f)).sort(), ["components/leaky.tsx", "components/safe.tsx"]);
    assert.deepEqual(forbiddenReached(dir, graph), ["lib/generated/review-cards-free.json (reached from components/leaky.tsx)"],
      "a dynamic import through a re-export is found; a type-only import, a server action and a server component aren't");
  });

  test("the review server actions validate against the id index only: no fs, no lib/lessons.ts, no card text", () => {
    const graph = walkGraph(root, [path.join(root, "app", "actions", "review.ts")], false);
    const files = [...graph.reached.keys()].map((f) => rel(root, f));
    assert.ok(files.includes("lib/generated/review-card-ids.json"), "the id index is imported as a module");
    for (const banned of [...FORBIDDEN, "lib/lessons.ts", "lib/generated/review-published-ids.json"]) assert.ok(!files.includes(banned), `${banned} is reachable`);
    const fsUsers = [...graph.packages].filter(([, specs]) => specs.some((x) => x === "fs" || x === "node:fs" || x.startsWith("node:fs/"))).map(([f]) => rel(root, f));
    assert.deepEqual(fsUsers, [], "no module the action loads reads files");
    console.log(`  review action graph: ${files.length} modules, packages: ${[...new Set([...graph.packages.values()].flat())].sort().join(", ")}`);
  });

  test("the card-text action reads the card files on the server only: no fs, no lib/lessons.ts", () => {
    const graph = walkGraph(root, [path.join(root, "app", "actions", "review-text.ts")], false);
    const files = [...graph.reached.keys()].map((f) => rel(root, f));
    assert.ok(files.includes("lib/review-cards-server.ts") && files.includes("lib/generated/review-cards-paid.json"));
    assert.ok(!files.includes("lib/lessons.ts"));
    assert.ok([...graph.packages.values()].flat().includes("server-only"), "the card module is server-only");
    const fsUsers = [...graph.packages].filter(([, specs]) => specs.some((x) => x === "fs" || x === "node:fs")).map(([f]) => rel(root, f));
    assert.deepEqual(fsUsers, []);
  });

  test("the review store (lib/review.ts) as client code reaches no card text and no lib/lessons.ts", () => {
    const graph = clientGraph(root, ["app", "components", "lib"], ["lib/review.ts"]);
    const files = [...graph.reached.keys()].map((f) => rel(root, f));
    assert.ok(files.includes("lib/review-sync-store.ts") && files.includes("lib/review-wiring.ts") && files.includes("app/actions/review.ts"));
    // The id index (ids and levels, no text) is client code on purpose: /review and /progress build the deck with it.
    assert.ok(files.includes("components/review-session.tsx") && files.includes("app/actions/review-text.ts"), "the text action is a reference, not its code");
    assert.ok(!files.includes("lib/lessons.ts"), "no client module pulls in the disk reader");
    assert.deepEqual(forbiddenReached(root, graph), []);
  });

  test("no client code reaches the review card text or its server module", () => {
    const graph = clientGraph(root);
    assert.ok(graph.entries.length >= 8, `found ${graph.entries.length} client entries`);
    assert.ok([...graph.reached.keys()].some((f) => rel(root, f) === "lib/progress-store.ts"), "the walk follows client imports");
    console.log(`  import graph: ${graph.entries.length} client entries, ${graph.reached.size} client modules`);
    assert.deepEqual(forbiddenReached(root, graph), []);
  });
});
