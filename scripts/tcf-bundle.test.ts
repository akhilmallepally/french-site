// Paid TCF text never reaches client JavaScript, a public file or a prerendered page: the
// build-output half of the proof (docs/plans/tcf.md, section 6). Part of npm run test:content, so it
// scans whatever build is there; run it again after npm run build when TCF content changes.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, test } from "node:test";
import matter from "gray-matter";
import { parseTcf, TCF_PREVIEW, type TcfContent } from "../lib/tcf.ts";
import { findLeaks, isShortEntry, walk, type Needle } from "./leak-scan.ts";

const root = process.cwd();
const bare = (s: string) => s.replace(/\*\*/g, "");

/**
 * The private text of the premium items: everything outside the preview. A string that is also in a
 * free or previewed item is public by design and left out.
 */
export function premiumTcfNeedles(content: TcfContent): Needle[] {
  const open: string[] = [];
  const paid: { id: string; fr: string; en: string | null }[] = [];
  const add = (isPublic: boolean, id: string, fr: string, en: string | null = null) => {
    if (isPublic) open.push(bare(fr), ...(en ? [en] : []));
    else paid.push({ id, fr: bare(fr), en });
  };
  const seen = { phrase: { 2: 0, 3: 0 }, template: { 2: 0, 3: 0 } };
  for (const p of content.phrase) {
    const shown = p.access === "free" || seen.phrase[p.task]++ < TCF_PREVIEW.phrases;
    add(shown, p.id, p.fr, p.en);
    if (p.example) add(shown, `${p.id} example`, p.example.fr, p.example.en);
    if (p.note) add(shown, `${p.id} note`, p.note);
  }
  for (const t of content.template) {
    // The preview is the first template of each task.
    const shown = t.access === "free" || seen.template[t.task] < TCF_PREVIEW.templates;
    seen.template[t.task]++;
    for (const f of t.frames) {
      add(shown, t.id, f.text, f.en);
      for (const option of f.options.flat()) add(shown, `${t.id} option`, option);
    }
  }
  for (const d of content.dialogue) d.lines.forEach((l, i) => add(d.access === "free" || i < TCF_PREVIEW.dialogueLines, `${d.id} line ${i + 1}`, l.fr, l.en));
  for (const s of content.scenario) {
    for (const [i, x] of [s.situation, s.opening, ...s.points].entries()) add(s.access === "free", `${s.id} text ${i + 1}`, x.fr, x.en);
    // The English title is public in the list of scenarios; the French title and the role are not.
    if (s.titleFr) add(s.access === "free", `${s.id} title`, s.titleFr);
    add(s.access === "free", `${s.id} role`, s.role);
  }
  for (const p of content.prompt) for (const x of [p.prompt, p.followUp]) add(p.access === "free", p.id, x.fr, x.en);
  for (const w of content.warmup) {
    add(w.access === "free", w.id, w.exercise.prompt);
    add(w.access === "free", `${w.id} explanation`, w.exercise.explanation);
  }
  for (const c of content.checklist) add(c.access === "free", c.id, c.text);
  // A step's text is cut around its links ("[label](href)"), so the needles are the prose the page really renders.
  for (const d of content.plan) {
    const shown = d.access === "free" || d.day <= TCF_PREVIEW.planDays;
    add(shown, `${d.id} title`, d.title);
    for (const t of d.tasks) for (const piece of t.replace(/^\d+ min: /, "").split(/\[[^\]]+\]\([^)]*\)/)) if (piece.trim().length >= 20) add(shown, d.id, piece.trim());
  }
  const publicText = new Set(open);
  return paid
    .map((n) => ({ ...n, fr: publicText.has(n.fr) ? null : n.fr, en: n.en && publicText.has(n.en) ? null : n.en }))
    .filter((n) => n.fr || n.en)
    .map((n) => ({ ...n, ...(n.fr && isShortEntry(n.fr) ? { list: n.id.split(" ")[0].replace(/-\d+$/, "") } : {}) }));
}

/** Prerendered pages and their payloads under .next/server/app (not server code). */
export function prerenderedFiles(): string[] {
  return walk(path.join(root, ".next", "server", "app")).filter((f) => /\.(html|rsc|body|meta)$/.test(f) || /\.segments[\\/]|__next\./.test(f));
}

const tcfDir = path.join(root, "content", "tcf");

describe("paid TCF text in the build", () => {
  const phrase = (n: number, access: string) => ({ id: `tcf-t2-phrase-${String(n).padStart(3, "0")}`, access, task: 2, level: "B2", category: "c", fr: `Une phrase secrète numéro ${n} ici.`, en: `Secret phrase number ${n} goes here.` });

  test("the needles are the premium items outside the preview, and a planted one is found", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tcf-bundle-"));
    const items = [phrase(1, "free"), ...[2, 3, 4, 5, 6, 7, 8, 9].map((n) => phrase(n, "premium"))];
    fs.writeFileSync(path.join(dir, "p.mdx"), matter.stringify("", { type: "phrase", items }));
    const { content, errors } = parseTcf(dir);
    assert.deepEqual(errors, []);
    const needles = premiumTcfNeedles(content);
    assert.deepEqual(needles.map((n) => n.id), ["tcf-t2-phrase-008", "tcf-t2-phrase-009"], "the free phrase and the six previewed ones are public");
    const out = fs.mkdtempSync(path.join(os.tmpdir(), "tcf-bundle-out-"));
    fs.writeFileSync(path.join(out, "chunk.js"), `e.jsx("p",{children:${JSON.stringify(items[7].fr)}})`);
    fs.writeFileSync(path.join(out, "free.html"), `<p>${items[0].fr}</p>`);
    const leaks = findLeaks([out], needles);
    assert.equal(leaks.length, 1, leaks.join());
    assert.match(leaks[0], /chunk\.js: tcf-t2-phrase-008/);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(out, { recursive: true, force: true });
  });

  test("the paid templates and dialogues are needles, except the preview (the free template, a dialogue's first lines)", () => {
    const { content, errors } = parseTcf(tcfDir);
    assert.deepEqual(errors, []);
    const needles = premiumTcfNeedles(content);
    const ids = new Set(needles.map((n) => n.id));
    const paidTemplates = content.template.filter((t) => t.task === 2 && t.access === "premium");
    const paidDialogues = content.dialogue.filter((d) => d.task === 2 && d.access === "premium");
    assert.ok(paidTemplates.length >= 14 && paidDialogues.length >= 5);
    for (const t of paidTemplates) assert.ok(ids.has(t.id), t.id + " is a needle");
    for (const d of paidDialogues) {
      assert.ok(!ids.has(d.id + " line 1") && !ids.has(d.id + " line 4"), d.id + ": the first four lines are the preview");
      for (const n of [5, 12, d.lines.length]) assert.ok(ids.has(d.id + " line " + n), d.id + " line " + n);
    }
  });

  test("the paid scenarios and their warm-ups are needles, and only the English titles are public", () => {
    const { content, errors } = parseTcf(tcfDir);
    assert.deepEqual(errors, []);
    const needles = premiumTcfNeedles(content);
    const ids = new Set(needles.map((n) => n.id));
    const text = needles.map((n) => [n.fr, n.en].join(" "));
    const paid = content.scenario.filter((s) => s.access === "premium");
    assert.equal(paid.length, 35);
    for (const s of paid) {
      for (const k of ["text 1", "text 2", "text 3", "text 7", "title", "role"]) assert.ok(ids.has(`${s.id} ${k}`), `${s.id} ${k}`);
      assert.ok(!text.some((t) => t.includes(s.title)), s.title + " is public");
      const warmups = content.warmup.filter((w) => w.ref === s.id);
      assert.ok(warmups.length >= 4 && warmups.length <= 5, s.id);
      for (const w of warmups) assert.ok(ids.has(w.id), w.id);
    }
  });

  test("no paid TCF text in .next/static, public/ or any prerendered page", () => {
    const { content, errors } = parseTcf(tcfDir);
    assert.deepEqual(errors, []);
    const needles = premiumTcfNeedles(content);
    const staticDir = path.join(root, ".next", "static");
    if (!fs.existsSync(staticDir)) {
      assert.equal(needles.length, 0, "paid TCF content exists: run npm run build first");
      return;
    }
    const prerendered = [...new Set(prerenderedFiles().map((f) => path.dirname(f)))];
    const leaks = findLeaks([staticDir, path.join(root, "public"), ...prerendered], needles);
    assert.deepEqual(leaks.slice(0, 20), [], `${leaks.length} paid TCF string(s) found`);
    console.log(`  scanned for ${needles.length} paid TCF needles`);
  });
});

describe("paid Tâche 3 text in the build (Prompt 175)", () => {
  test("the paid phrases beyond the first six and the six paid templates are needles; the six previewed phrases are public", () => {
    const { content, errors } = parseTcf(tcfDir);
    assert.deepEqual(errors, []);
    const needles = premiumTcfNeedles(content);
    const ids = new Set(needles.map((n) => n.id.split(" ")[0]));
    const paid = content.phrase.filter((p) => p.task === 3 && p.access === "premium");
    assert.equal(paid.length, 71);
    paid.slice(0, TCF_PREVIEW.phrases).forEach((p) => assert.ok(!ids.has(p.id), p.id + " is in the preview"));
    paid.slice(TCF_PREVIEW.phrases).forEach((p) => assert.ok(ids.has(p.id), p.id + " is a needle"));
    for (const t of content.template.filter((x) => x.task === 3 && x.access === "premium")) assert.ok(ids.has(t.id), t.id + " is a needle");
    assert.ok(!ids.has("tcf-t3-template-001"), "the free template is public");
  });
});

describe("paid Tâche 3 prompts and model answers in the build (Prompt 177)", () => {
  test("the model lines after the first four and the follow-ups are needles; the English titles are public", () => {
    const { content, errors } = parseTcf(tcfDir);
    assert.deepEqual(errors, []);
    const needles = premiumTcfNeedles(content);
    const ids = new Set(needles.map((n) => n.id));
    const text = needles.map((n) => [n.fr, n.en].join(" "));
    const models = content.dialogue.filter((d) => d.task === 3 && d.access === "premium");
    const prompts = content.prompt.filter((p) => p.access === "premium");
    assert.equal(models.length, 11);
    assert.equal(prompts.length, 11);
    for (const d of models) {
      assert.ok(!ids.has(d.id + " line 1") && !ids.has(d.id + " line 4"), d.id + ": the first four lines are the preview");
      for (const n of [5, 12, d.lines.length]) assert.ok(ids.has(d.id + " line " + n), d.id + " line " + n);
    }
    // The question is line 1 of its model, so it is public there; its follow-up is not.
    for (const p of prompts) {
      assert.ok(ids.has(p.id), p.id + " has a needle (the follow-up)");
      assert.ok(!text.some((t) => t.includes(p.prompt.fr)), p.id + " question is in the preview");
      assert.ok(text.some((t) => t.includes(p.followUp.fr)), p.id + " follow-up is private");
      assert.ok(!text.some((t) => t.includes(p.title)), p.title + " is public");
    }
  });
});

describe("the 20-day plan in the build (Prompt 181)", () => {
  test("the text of days 4 to 20 is needled; days 1 to 3 are public", () => {
    const { content, errors } = parseTcf(tcfDir);
    assert.deepEqual(errors, []);
    const needles = premiumTcfNeedles(content);
    const ids = new Set(needles.map((n) => n.id));
    assert.equal(content.plan.length, 20);
    for (const d of content.plan) {
      const isNeedle = ids.has(`${d.id} title`) || ids.has(d.id);
      assert.equal(isNeedle, d.day > TCF_PREVIEW.planDays, `day ${d.day}`);
      if (d.day > TCF_PREVIEW.planDays) assert.ok(ids.has(`${d.id} title`) && ids.has(d.id), `day ${d.day}: title and steps`);
    }
  });
});

/** Every sentence-length string in the TCF content, free and paid, as needles (for the client-chunk scan). */
function allTcfTextNeedles(content: TcfContent): Needle[] {
  const seen = new Set<string>();
  const visit = (value: unknown) => {
    if (typeof value === "string") {
      const text = bare(value).trim();
      if (text.length >= 20 && text.split(/\s+/).length >= 3 && !text.includes("](")) seen.add(text);
    } else if (Array.isArray(value)) value.forEach(visit);
    else if (value && typeof value === "object") Object.values(value).forEach(visit);
  };
  visit(content);
  return [...seen].map((fr, i) => ({ id: `tcf text ${i + 1}`, fr, en: null }));
}

describe("the TCF launch switch and the client bundle (Prompt 182)", () => {
  const staticDir = path.join(root, ".next", "static");
  const launched = /TCF_LAUNCHED\s*=\s*true/.test(fs.readFileSync(path.join(root, "lib", "tcf-launch.ts"), "utf8"));
  const chunkFiles = () => walk(staticDir).filter((f) => f.endsWith(".js"));

  test("lib/tcf-launch.ts is the bare constant and imports nothing", () => {
    const src = fs.readFileSync(path.join(root, "lib", "tcf-launch.ts"), "utf8");
    assert.match(src.trim(), /^export const TCF_LAUNCHED = (false|true);$/);
    assert.ok(!/\bimport\b/.test(src));
  });

  test("the header, home, pricing and level code import the switch from lib/tcf-launch, never from lib/tcf", () => {
    for (const f of ["components/site-nav.tsx", "app/page.tsx", "app/pricing/page.tsx", "app/lessons/[level]/page.tsx", "app/privacy/page.tsx"]) {
      const src = fs.readFileSync(path.join(root, f), "utf8");
      assert.ok(!/from "@\/lib\/tcf"/.test(src), `${f} imports lib/tcf`);
    }
  });

  test("no client chunk contains lib/tcf.ts code or any TCF content text", () => {
    if (!fs.existsSync(staticDir)) return assert.fail("no build: run npm run build first");
    const files = chunkFiles();
    // Strings that exist only in lib/tcf.ts (its loader and its errors): their presence means the file was bundled.
    const code = ["Invalid TCF files (run npm run validate:content)", "loadTcfFull needs a TcfAccess", "points to an unknown scenario or prompt", "the body must be empty: everything goes in the frontmatter"];
    const found = files.flatMap((f) => {
      const text = fs.readFileSync(f, "utf8");
      return code.filter((c) => text.includes(c)).map((c) => `${path.relative(root, f)}: ${c}`);
    });
    assert.deepEqual(found, [], "lib/tcf.ts code in a client chunk");
    const { content, errors } = parseTcf(tcfDir);
    assert.deepEqual(errors, []);
    const needles = allTcfTextNeedles(content);
    assert.ok(needles.length > 500, `${needles.length} needles`);
    const leaks = findLeaks([staticDir], needles);
    assert.deepEqual(leaks.slice(0, 10), [], `${leaks.length} TCF text string(s) in client chunks`);
    console.log(`  scanned ${files.length} client files for ${needles.length} TCF strings`);
  });

  test("with the switch off, no client chunk names a /tcf route or the TCF speaking prep (the header and links are cut from the build)", { skip: launched }, () => {
    if (!fs.existsSync(staticDir)) return assert.fail("no build: run npm run build first");
    const found = chunkFiles().flatMap((f) => {
      const text = fs.readFileSync(f, "utf8");
      return ["/tcf", "TCF speaking prep", "20-day plan"].filter((c) => text.includes(c)).map((c) => `${path.relative(root, f)}: ${c}`);
    });
    assert.deepEqual(found, []);
  });

  test("with the switch on, the header chunk has the four TCF links (the test sees the launched build)", { skip: !launched }, () => {
    const hit = chunkFiles().some((f) => fs.readFileSync(f, "utf8").includes("/tcf/speaking/tache-3"));
    assert.ok(hit);
  });
});
