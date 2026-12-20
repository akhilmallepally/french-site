// The launched state of the TCF section. It sets TCF_LAUNCHED to true in lib/tcf-launch.ts (the one
// switch, a bare constant that client code can import), builds the site, starts its own server, checks
// the /tcf pages, the header, home, pricing and level links, and runs the bundle leak scans against that
// build. Then it puts lib/tcf-launch.ts and lib/generated/known-paths.json back, builds the default
// (hidden) state again and checks that state too: no page, RSC or prefetch payload names /tcf, the
// header, home, pricing and level pages are as before, and the sitemap and known paths have no /tcf
// URL. Takes two builds, and leaves .next as npm run build leaves it.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { parseTcf, tcfPaths, TCF_PLAN, TCF_PREVIEW } from "../lib/tcf.ts";
import { freePort, killTree, runDir, startNext } from "./server-control.mjs";

const ROOT = process.cwd();
const RUN_DIR = runDir("tcf-gating");
const KNOWN = path.join(ROOT, "lib", "generated", "known-paths.json");
const FLAGS = ["--experimental-strip-types", "--disable-warning=ExperimentalWarning", "--disable-warning=MODULE_TYPELESS_PACKAGE_JSON"];
const LAUNCH_FILE = path.join(ROOT, "lib", "tcf-launch.ts");
const DEFAULT_ENV = { ...process.env };
delete DEFAULT_ENV.TCF_LAUNCH_TEST;
const LAUNCHED_ENV = DEFAULT_ENV;

/** Runs node with `args`, output to a log in the run folder; throws if it fails. */
function node(name, args, env) {
  const log = path.join(RUN_DIR, `${name}.log`);
  const fd = fs.openSync(log, "a");
  const { status } = spawnSync(process.execPath, args, { env, stdio: ["ignore", fd, fd] });
  fs.closeSync(fd);
  if (status !== 0) throw new Error(`${name} failed (exit ${status}); see ${path.relative(ROOT, log)}`);
}
const knownPaths = (env) => node("known-paths", [...FLAGS, "scripts/build-known-paths.ts"], env);
const build = (name, env) => node(name, [path.join("node_modules", "next", "dist", "bin", "next"), "build"], env);

const normalize = (text) =>
  text
    .replace(/<!-- -->/g, "")
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&");

const failures = [];
let passed = 0;
const check = (name, ok, detail = "") => {
  if (ok) passed++;
  else failures.push(`${name}: ${detail}`);
};

async function checks(base) {
  const get = async (p, headers = {}) => {
    const res = await fetch(base + p, { headers });
    return { status: res.status, text: normalize(await res.text()) };
  };
  const { content, errors } = parseTcf(path.join(ROOT, "content", "tcf"));
  check("content parses", errors.length === 0, errors.join(" / "));
  const paths = tcfPaths();
  const free = (list, task = 2) => list.filter((x) => x.access === "free" && x.task === task);
  const T3 = "/tcf/speaking/tache-3";
  const HUB_PLAN_TEXT = "A day-by-day plan for Tâches 2 and 3, about 45 to 60 minutes a day.";
  const TEMPLATES = "/tcf/speaking/tache-2/templates";
  const paidTemplates = content.template.filter((t) => t.task === 2 && t.access === "premium");
  const paidDialogues = content.dialogue.filter((d) => d.task === 2 && d.access === "premium");
  const dialoguePath = (d) => `/tcf/speaking/tache-2/dialogues/${d.slug}`;
  const SIMULATOR = "/tcf/speaking/tache-2/simulator";
  const paidScenarios = content.scenario.filter((x) => x.access === "premium");
  const T3_PHRASEBOOK = `${T3}/phrasebook`;
  const T3_TEMPLATES = `${T3}/templates`;
  const paidT3Dialogues = content.dialogue.filter((d) => d.task === 3 && d.access === "premium");
  const paidT3Prompts = content.prompt.filter((p) => p.access === "premium");
  const t3DialoguePath = (d) => `${T3}/dialogues/${d.slug}`;
  const T3_SIMULATOR = `${T3}/simulator`;
  const LOCKED = [TCF_PLAN, "/tcf/speaking/tache-2/phrasebook", TEMPLATES, SIMULATOR, ...paidDialogues.map(dialoguePath), T3_PHRASEBOOK, T3_TEMPLATES, T3_SIMULATOR, ...paidT3Dialogues.map(t3DialoguePath)];
  const markers = {
    "/tcf/speaking": ["Prepare for the TCF speaking test", "isn't affiliated with or endorsed by France Éducation international", 'href="/pricing"', `href="${TCF_PLAN}"`, `href="${T3}"`, `href="${T3}/simulator"`, 'href="/tcf/speaking/tache-2/simulator"'],
    [T3]: ["Tâche 3: giving your opinion", `href="${T3}/phrasebook"`, `href="${T3}/simulator"`, `href="${TCF_PLAN}"`, "20-day plan", HUB_PLAN_TEXT],
    [`${T3}/phrasebook`]: free(content.phrase, 3).flatMap((p) => [p.fr, p.en]),
    [`${T3}/templates`]: [...free(content.template, 3).flatMap((t) => [t.title, ...t.frames.flatMap((f) => f.options.flat())]), "More sentence frames", "Sign in with Google to continue your TCF preparation"],
    [`${T3}/simulator`]: [...free(content.prompt, 3).map((p) => p.prompt.fr), "stays on this device", "More questions", ...paidT3Prompts.map((p) => p.title), "Sign in with Google to continue your TCF preparation"],
    [`${T3}/dialogues`]: content.dialogue.filter((d) => d.task === 3).flatMap((d) => [`href="${t3DialoguePath(d)}"`, d.title]),
    // A paid model answer shows its title, its setting, its first lines (faded) and the sign-in panel.
    ...Object.fromEntries(paidT3Dialogues.map((d) => [t3DialoguePath(d), [d.title, ...d.lines.slice(0, TCF_PREVIEW.dialogueLines).map((l) => l.en), "Sign in with Google to continue your TCF preparation"]])),
    ...Object.fromEntries(free(content.dialogue, 3).map((d) => [`${T3}/dialogues/${d.slug}`, d.lines.map((l) => l.en)])),
    // The plan: the intro, the first three days in full, the progress line and the button.
    [TCF_PLAN]: ["20-day plan", "Your ticks stay on this device, in this browser, and are lost if you clear your browser data.", "0 of 20 days done", "Clear ticks", ...content.plan.filter((d) => d.day <= TCF_PREVIEW.planDays).map((d) => `Day ${d.day}: ${d.title}`), "Days 4 to 20 are part of full access", "Sign in with Google to continue your TCF preparation"],
    "/tcf/speaking/tache-2": ["Tâche 2: asking for information", 'href="/tcf/speaking/tache-2/phrasebook"', 'href="/tcf/speaking/tache-2/simulator"', `href="${TCF_PLAN}"`, "20-day plan", HUB_PLAN_TEXT],
    "/tcf/speaking/tache-2/simulator": [...free(content.scenario).flatMap((s) => [s.situation.fr, s.opening.fr, ...s.points.map((x) => x.fr)]), ...free(content.checklist).map((c) => c.text), "stays on this device", "More scenarios", ...paidScenarios.map((x) => x.title), "Sign in with Google to continue your TCF preparation"],
    "/tcf/speaking/tache-2/phrasebook": free(content.phrase).flatMap((p) => [p.fr, p.en]),
    [TEMPLATES]: [...free(content.template).flatMap((t) => [t.title, ...t.frames.flatMap((f) => f.options.flat())]), "More sentence frames", "Sign in with Google to continue your TCF preparation"],
    "/tcf/speaking/tache-2/dialogues": [...content.dialogue.filter((d) => d.task === 2).flatMap((d) => [`href="${dialoguePath(d)}"`, d.title])],
    ...Object.fromEntries(free(content.dialogue).map((d) => [dialoguePath(d), d.lines.map((l) => l.en)])),
    // A paid dialogue shows its title, its setting, its first lines (faded) and the sign-in panel.
    ...Object.fromEntries(paidDialogues.map((d) => [dialoguePath(d), [d.title, ...d.lines.slice(0, TCF_PREVIEW.dialogueLines).map((l) => l.en), "Sign in with Google to continue your TCF preparation"]])),
  };
  for (const p of paths) {
    const r = await get(p);
    check("page answers 200", r.status === 200, `${p} ${r.status}`);
    const missing = (markers[p] ?? [`no markers listed for ${p}`]).filter((m) => !r.text.includes(m));
    check("page shows its free content", missing.length === 0, `${p} missing: ${missing.slice(0, 3).join(" | ")}`);
    check("title names both tests", /<title>[^<]*TCF Canada and TCF tout public[^<]*<\/title>/.test(r.text), p);
    // The paid phrasebook, templates and dialogues are marked not free, with their locked part named (checked below).
    if (!LOCKED.includes(p)) check("JSON-LD marks it free", /"isAccessibleForFree":true/.test(r.text), p);
    check("indexable", !/<meta name="robots" content="noindex/.test(r.text), p);
    check("RSC answers 200", (await get(p, { RSC: "1" })).status === 200, p);
  }
  // The paid Tâche 2 phrasebook (Prompt 165): a signed-out visitor sees the free entries, the first
  // TCF_PREVIEW.phrases paid ones and the sign-in panel; no other paid entry is in the HTML, the RSC
  // payload, the prefetch or any segment prefetch.
  {
    const PHRASEBOOK = "/tcf/speaking/tache-2/phrasebook";
    const paid = content.phrase.filter((p) => p.task === 2 && p.access === "premium");
    const shown = paid.slice(0, TCF_PREVIEW.phrases);
    const hidden = paid.slice(TCF_PREVIEW.phrases);
    check("there are paid Tâche 2 phrases to protect", paid.length >= 110 && hidden.length > 0, `${paid.length}`);
    const variants = [
      ["html", {}],
      ["rsc", { RSC: "1" }],
      ["prefetch", { RSC: "1", "Next-Router-Prefetch": "1" }],
      ...["/_tree", "/_full", "/_index", "/_head", PHRASEBOOK].map((k) => [`segment ${k}`, { RSC: "1", "Next-Router-Prefetch": "1", "Next-Router-Segment-Prefetch": k }]),
    ];
    for (const [name, headers] of variants) {
      const r = await get(PHRASEBOOK, headers);
      const leaked = hidden.flatMap((p) => [p.fr, p.en, p.example?.fr, p.example?.en, p.note].filter((x) => x && r.text.includes(x)));
      check(`no paid phrase beyond the preview in ${name}`, leaked.length === 0, leaked.slice(0, 3).join(" | "));
    }
    const page = await get(PHRASEBOOK);
    const lacking = shown.flatMap((p) => [p.fr, p.en]).filter((x) => !page.text.includes(x));
    check("the preview shows the first paid phrases", lacking.length === 0, lacking.slice(0, 3).join(" | "));
    check("the preview is faded", page.text.includes('data-testid="tcf-phrase-preview"') && page.text.includes("from-background via-background/70"), "fade");
    check("the signed-out panel is the TCF sign-in", page.text.includes("Sign in with Google to continue your TCF preparation") && page.text.includes("Sign in to continue") && !page.text.includes("Unlock the full TCF preparation"), "panel");
    check("the panel follows the preview", page.text.indexOf("tcf-phrase-preview") < page.text.indexOf("Sign in with Google to continue your TCF preparation"), "order");
    check("the free entries come first", page.text.indexOf(free(content.phrase)[0].fr) < page.text.indexOf("tcf-phrase-preview"), "order");
    check("the paid part is marked not free", /"cssSelector":"\.lesson-locked"/.test(page.text), "hasPart");
    check("the page is marked not free, with the locked part named", /"isAccessibleForFree":false,"hasPart":\{"@type":"WebPageElement","isAccessibleForFree":false,"cssSelector":"\.lesson-locked"\}/.test(page.text) && !/"isAccessibleForFree":true/.test(page.text), "JSON-LD");
  }
  // The paid Tâche 2 templates and model dialogues (Prompt 169): same proof. No paid frame, option or
  // line beyond the preview in the HTML, the RSC payload, the prefetch or any segment prefetch.
  {
    const variantsOf = (p) => [
      ["html", {}],
      ["rsc", { RSC: "1" }],
      ["prefetch", { RSC: "1", "Next-Router-Prefetch": "1" }],
      ...["/_tree", "/_full", "/_index", "/_head", p].map((k) => [`segment ${k}`, { RSC: "1", "Next-Router-Prefetch": "1", "Next-Router-Segment-Prefetch": k }]),
    ];
    const notFree = /"isAccessibleForFree":false,"hasPart":\{"@type":"WebPageElement","isAccessibleForFree":false,"cssSelector":"\.lesson-locked"\}/;
    check("there are 14 paid templates and 5 paid dialogues to protect", paidTemplates.length >= 14 && paidDialogues.length >= 5, `${paidTemplates.length} / ${paidDialogues.length}`);
    // Template needles: whole frames, titles and every option that isn't also in a free template.
    const open = new Set(free(content.template).flatMap((t) => t.frames.flatMap((f) => f.options.flat())));
    const templateNeedles = paidTemplates.flatMap((t) => [t.title, ...t.frames.flatMap((f) => [f.text, f.en, ...f.options.flat().filter((o) => o.length >= 12 && !open.has(o))])]);
    for (const [name, headers] of variantsOf(TEMPLATES)) {
      const r = await get(TEMPLATES, headers);
      const leaked = templateNeedles.filter((x) => r.text.includes(x));
      check(`no paid template in ${name}`, leaked.length === 0, leaked.slice(0, 3).join(" | "));
    }
    const templates = await get(TEMPLATES);
    check("the templates page shows the panel after the free template", templates.text.indexOf(free(content.template)[0].title) < templates.text.indexOf("Sign in with Google to continue your TCF preparation") && !templates.text.includes("Unlock the full TCF preparation"), "order");
    check("the templates page is marked not free, with the locked part named", notFree.test(templates.text) && !/"isAccessibleForFree":true/.test(templates.text), "JSON-LD");
    for (const d of paidDialogues) {
      const p = dialoguePath(d);
      // Lines after the preview: the English, and the longest unbold piece of the French.
      const longest = (fr) => fr.split("**").reduce((a, b) => (b.length > a.length ? b : a), "");
      const hidden = d.lines.slice(TCF_PREVIEW.dialogueLines).flatMap((l) => [l.en, longest(l.fr)]).filter((x) => x.length >= 15);
      for (const [name, headers] of variantsOf(p)) {
        const r = await get(p, headers);
        const leaked = hidden.filter((x) => r.text.includes(x));
        check(`no paid line beyond the preview in ${d.slug} (${name})`, leaked.length === 0, leaked.slice(0, 3).join(" | "));
      }
      const page = await get(p);
      check(`${d.slug}: the preview is faded and followed by the sign-in panel`, page.text.includes('data-testid="tcf-dialogue-preview"') && page.text.includes("from-background via-background/70") && page.text.indexOf("tcf-dialogue-preview") < page.text.indexOf("Sign in with Google to continue your TCF preparation"), "preview");
      check(`${d.slug}: shows four lines`, (page.text.match(/data-testid="model-dialogue"/g) ?? []).length === 1 && page.text.split('<li class="flex items-start gap-3').length - 1 === TCF_PREVIEW.dialogueLines, "lines");
      check(`${d.slug} is marked not free, with the locked part named`, notFree.test(page.text) && !/"isAccessibleForFree":true/.test(page.text), "JSON-LD");
    }
  }
  // The paid Tâche 2 scenarios (Prompt 171): the free run, the English titles marked locked and the
  // sign-in panel are public; nothing else of a scenario or warm-up is in the HTML, the RSC payload,
  // the prefetch or any segment prefetch.
  {
    const variants = [
      ["html", {}],
      ["rsc", { RSC: "1" }],
      ["prefetch", { RSC: "1", "Next-Router-Prefetch": "1" }],
      ...["/_tree", "/_full", "/_index", "/_head", SIMULATOR].map((k) => [`segment ${k}`, { RSC: "1", "Next-Router-Prefetch": "1", "Next-Router-Segment-Prefetch": k }]),
    ];
    const long = (list) => list.filter((x) => typeof x === "string" && x.length >= 12);
    const needles = paidScenarios.flatMap((x) => [
      x.titleFr, x.role, x.situation.fr, x.situation.en, x.opening.fr, x.opening.en, ...x.points.flatMap((p) => [p.fr, p.en]),
      ...content.warmup.filter((w) => w.ref === x.id).flatMap((w) => [w.exercise.prompt, w.exercise.explanation, ...w.exercise.answers]),
    ]);
    check("there are 35 paid scenarios with warm-ups to protect", paidScenarios.length === 35 && content.warmup.filter((w) => w.access === "premium").length >= 160, String(paidScenarios.length));
    for (const [name, headers] of variants) {
      const r = await get(SIMULATOR, headers);
      const leaked = long(needles).filter((x) => r.text.includes(x));
      check(`no paid scenario text in ${name}`, leaked.length === 0, leaked.slice(0, 3).join(" | "));
      const titlesMissing = paidScenarios.filter((x) => !r.text.includes(x.title));
      if (name === "html") check("every paid title is listed", titlesMissing.length === 0, titlesMissing.map((x) => x.title).slice(0, 3).join(" | "));
    }
    const page = await get(SIMULATOR);
    const free0 = free(content.scenario)[0];
    check("the simulator shows the free run first, then the locked titles, then the panel", page.text.indexOf(free0.situation.fr) > 0 && page.text.indexOf(free0.situation.fr) < page.text.indexOf("tcf-locked-scenarios") && page.text.indexOf("tcf-locked-scenarios") < page.text.indexOf("Sign in with Google to continue your TCF preparation"), "order");
    check("each paid title is marked locked", (page.text.match(/>Locked</g) ?? []).length === paidScenarios.length, String((page.text.match(/>Locked</g) ?? []).length));
    check("no picker and no Random button", !page.text.includes("tcf-scenario-picker") && !page.text.includes("Random scenario"), "picker");
    check("the simulator page is marked not free, with the locked part named", /"isAccessibleForFree":false,"hasPart":\{"@type":"WebPageElement","isAccessibleForFree":false,"cssSelector":"\.lesson-locked"\}/.test(page.text) && !/"isAccessibleForFree":true/.test(page.text), "JSON-LD");
    check("the signed-out panel is the TCF sign-in", page.text.includes("Sign in to continue") && !page.text.includes("Unlock the full TCF preparation"), "panel");
  }

  // The paid Tâche 3 phrasebook and templates (Prompt 175): same proof. A signed-out visitor sees the free
  // entries, the first TCF_PREVIEW.phrases paid ones (faded) and the sign-in panel; on the templates page
  // the free template and the panel. Nothing else paid is in the HTML, the RSC payload, the prefetch or
  // any segment prefetch.
  {
    const variantsOf = (p) => [
      ["html", {}],
      ["rsc", { RSC: "1" }],
      ["prefetch", { RSC: "1", "Next-Router-Prefetch": "1" }],
      ...["/_tree", "/_full", "/_index", "/_head", p].map((k) => [`segment ${k}`, { RSC: "1", "Next-Router-Prefetch": "1", "Next-Router-Segment-Prefetch": k }]),
    ];
    const notFree = /"isAccessibleForFree":false,"hasPart":\{"@type":"WebPageElement","isAccessibleForFree":false,"cssSelector":"\.lesson-locked"\}/;
    const PANEL = "Sign in with Google to continue your TCF preparation";
    const paid3 = content.phrase.filter((p) => p.task === 3 && p.access === "premium");
    const shown3 = paid3.slice(0, TCF_PREVIEW.phrases);
    const hidden3 = paid3.slice(TCF_PREVIEW.phrases);
    check("there are 71 paid Tâche 3 phrases to protect", paid3.length === 71 && hidden3.length === 65, String(paid3.length));
    // What the page shows on purpose: the free entries and the preview. A hidden string that is part of that text is public.
    const publicText = [...free(content.phrase, 3), ...shown3].flatMap((p) => [p.fr, p.en, p.example?.fr, p.example?.en, p.note]).filter(Boolean).join(" | ");
    const needles3 = hidden3.flatMap((p) => [p.fr, p.en, p.example?.fr, p.example?.en, p.note]).filter((x) => x && !publicText.includes(x));
    check("the hidden Tâche 3 phrases have needles of their own", needles3.length >= 200, String(needles3.length));
    for (const [name, headers] of variantsOf(T3_PHRASEBOOK)) {
      const r = await get(T3_PHRASEBOOK, headers);
      const leaked = needles3.filter((x) => r.text.includes(x));
      check(`no paid Tâche 3 phrase beyond the preview in ${name}`, leaked.length === 0, leaked.slice(0, 3).join(" | "));
    }
    const pb = await get(T3_PHRASEBOOK);
    const lacking = shown3.flatMap((p) => [p.fr, p.en]).filter((x) => !pb.text.includes(x));
    check("the Tâche 3 preview shows the first six paid phrases", lacking.length === 0, lacking.slice(0, 3).join(" | "));
    check("the Tâche 3 preview has exactly six paid entries and is faded", pb.text.includes('data-testid="tcf-phrase-preview"') && pb.text.includes("from-background via-background/70") && (pb.text.split('data-testid="tcf-phrase"').length - 1) === free(content.phrase, 3).length + TCF_PREVIEW.phrases, "fade");
    check("the Tâche 3 panel is the TCF sign-in, after the preview", pb.text.includes(PANEL) && pb.text.includes("Sign in to continue") && !pb.text.includes("Unlock the full TCF preparation") && pb.text.indexOf("tcf-phrase-preview") < pb.text.indexOf(PANEL), "panel");
    check("the free Tâche 3 entries come first", pb.text.indexOf(free(content.phrase, 3)[0].fr) < pb.text.indexOf("tcf-phrase-preview"), "order");
    check("the Tâche 3 phrasebook is marked not free, with the locked part named", notFree.test(pb.text) && !/"isAccessibleForFree":true/.test(pb.text), "JSON-LD");
    check("no paid Tâche 3 category heading", !hidden3.some((p) => !shown3.some((q) => q.category === p.category) && pb.text.includes(`>${p.category}</h3>`)), "categories");

    const paidT3Templates = content.template.filter((t) => t.task === 3 && t.access === "premium");
    check("there are 6 paid Tâche 3 templates to protect", paidT3Templates.length === 6, String(paidT3Templates.length));
    const open3 = new Set(free(content.template, 3).flatMap((t) => t.frames.flatMap((f) => f.options.flat())));
    const tplNeedles = paidT3Templates.flatMap((t) => [t.title, ...t.frames.flatMap((f) => [f.text, f.en, ...f.options.flat().filter((o) => o.length >= 12 && !open3.has(o)), ...f.optionsEn.flat().filter((o) => o.length >= 12)])]);
    for (const [name, headers] of variantsOf(T3_TEMPLATES)) {
      const r = await get(T3_TEMPLATES, headers);
      const leaked = tplNeedles.filter((x) => r.text.includes(x));
      check(`no paid Tâche 3 template in ${name}`, leaked.length === 0, leaked.slice(0, 3).join(" | "));
    }
    const tp = await get(T3_TEMPLATES);
    check("the Tâche 3 templates page shows the free template, then the panel", tp.text.indexOf(free(content.template, 3)[0].title) > 0 && tp.text.indexOf(free(content.template, 3)[0].title) < tp.text.indexOf(PANEL) && !tp.text.includes("Unlock the full TCF preparation") && !tp.text.includes('data-testid="tcf-phrase-preview"'), "order");
    check("the Tâche 3 templates page shows one template only", (tp.text.match(/data-testid="tcf-template"/g) ?? []).length === 1, "count");
    check("the Tâche 3 templates page is marked not free, with the locked part named", notFree.test(tp.text) && !/"isAccessibleForFree":true/.test(tp.text), "JSON-LD");
  }

  // The paid Tâche 3 prompts and model answers (Prompt 177). The simulator shows the free run, the six
  // English titles marked locked and the sign-in panel; a paid model page shows its first four lines
  // (faded) and the panel. Nothing else of a paid question, follow-up or model line is in the HTML,
  // the RSC payload, the prefetch or any segment prefetch.
  {
    const variantsOf = (p) => [
      ["html", {}],
      ["rsc", { RSC: "1" }],
      ["prefetch", { RSC: "1", "Next-Router-Prefetch": "1" }],
      ...["/_tree", "/_full", "/_index", "/_head", p].map((k) => [`segment ${k}`, { RSC: "1", "Next-Router-Prefetch": "1", "Next-Router-Segment-Prefetch": k }]),
    ];
    const notFree = /"isAccessibleForFree":false,"hasPart":\{"@type":"WebPageElement","isAccessibleForFree":false,"cssSelector":"\.lesson-locked"\}/;
    const PANEL = "Sign in with Google to continue your TCF preparation";
    check("there are 11 paid Tâche 3 prompts and models to protect", paidT3Prompts.length === 11 && paidT3Dialogues.length === 11, `${paidT3Prompts.length} / ${paidT3Dialogues.length}`);
    const longest = (fr) => fr.split("**").reduce((a, b) => (b.length > a.length ? b : a), "");

    // The simulator: only titles.
    const promptNeedles = paidT3Prompts.flatMap((p) => [p.prompt.fr, p.prompt.en, p.followUp.fr, p.followUp.en]);
    const modelNeedles = paidT3Dialogues.flatMap((d) => d.lines.flatMap((l) => [l.en, longest(l.fr)])).filter((x) => x.length >= 15);
    for (const [name, headers] of variantsOf(T3_SIMULATOR)) {
      const r = await get(T3_SIMULATOR, headers);
      const leaked = [...promptNeedles, ...modelNeedles].filter((x) => r.text.includes(x));
      check(`no paid Tâche 3 question or model text in the simulator (${name})`, leaked.length === 0, leaked.slice(0, 3).join(" | "));
      if (name === "html") {
        const missing = paidT3Prompts.filter((p) => !r.text.includes(p.title));
        check("every paid Tâche 3 title is listed on the simulator", missing.length === 0, missing.map((p) => p.title).join(" | "));
      }
    }
    const sim = await get(T3_SIMULATOR);
    const free0 = free(content.prompt, 3)[0];
    check("the Tâche 3 simulator shows the free run first, then the locked titles, then the panel", sim.text.indexOf(free0.prompt.fr) > 0 && sim.text.indexOf(free0.prompt.fr) < sim.text.indexOf("tcf-locked-prompts") && sim.text.indexOf("tcf-locked-prompts") < sim.text.indexOf(PANEL), "order");
    check("each paid Tâche 3 title is marked locked", (sim.text.match(/>Locked</g) ?? []).length === 11, String((sim.text.match(/>Locked</g) ?? []).length));
    check("no picker and no Random question button", !sim.text.includes("tcf-prompt-picker") && !sim.text.includes("Random question"), "picker");
    check("the Tâche 3 simulator is marked not free, with the locked part named", notFree.test(sim.text) && !/"isAccessibleForFree":true/.test(sim.text), "JSON-LD");
    check("the Tâche 3 simulator panel is the TCF sign-in", sim.text.includes("Sign in to continue") && !sim.text.includes("Unlock the full TCF preparation"), "panel");
    check("the free Tâche 3 run is still marked free and has its timer", sim.text.includes(">Free<") && /4:30|4 minutes 30/.test(sim.text), "free run");

    // The list of model answers: the free model and six locked titles; no model text.
    const LIST = `${T3}/dialogues`;
    for (const [name, headers] of variantsOf(LIST)) {
      const r = await get(LIST, headers);
      const leaked = [...promptNeedles, ...modelNeedles].filter((x) => r.text.includes(x));
      check(`no paid Tâche 3 model text in the list (${name})`, leaked.length === 0, leaked.slice(0, 3).join(" | "));
    }
    const list = await get(LIST);
    check("the list has the free model and eleven locked titles", (list.text.match(/>Locked</g) ?? []).length === 11 && (list.text.match(/>Free</g) ?? []).length === 1 && paidT3Dialogues.every((d) => list.text.includes(d.title) && list.text.includes(`href="${t3DialoguePath(d)}"`)), "list");

    // Each paid model page.
    for (const d of paidT3Dialogues) {
      const p = t3DialoguePath(d);
      const hidden = d.lines.slice(TCF_PREVIEW.dialogueLines).flatMap((l) => [l.en, longest(l.fr)]).filter((x) => x.length >= 15);
      const followUp = paidT3Prompts.find((x) => x.id === d.ref).followUp;
      for (const [name, headers] of variantsOf(p)) {
        const r = await get(p, headers);
        const leaked = [...hidden, followUp.fr, followUp.en].filter((x) => r.text.includes(x));
        check(`no paid line beyond the preview in ${d.slug} (${name})`, leaked.length === 0, leaked.slice(0, 3).join(" | "));
      }
      const page = await get(p);
      check(`${d.slug}: the question is line 1, the preview is faded and followed by the sign-in panel`, page.text.includes(d.lines[0].fr) && page.text.includes('data-testid="tcf-dialogue-preview"') && page.text.includes("from-background via-background/70") && page.text.indexOf("tcf-dialogue-preview") < page.text.indexOf(PANEL) && !page.text.includes("Unlock the full TCF preparation"), "preview");
      check(`${d.slug}: shows four lines`, (page.text.match(/data-testid="model-dialogue"/g) ?? []).length === 1 && page.text.split('<li class="flex items-start gap-3').length - 1 === TCF_PREVIEW.dialogueLines, "lines");
      check(`${d.slug} is marked not free, with the locked part named`, notFree.test(page.text) && !/"isAccessibleForFree":true/.test(page.text), "JSON-LD");
    }
  }

  // The 20-day plan (Prompt 181): days 1 to 3 in full (faded), the sign-in panel; nothing of days 4 to 20
  // in the HTML, the RSC payload, the prefetch or any segment prefetch.
  {
    const variantsOf = (p) => [
      ["html", {}],
      ["rsc", { RSC: "1" }],
      ["prefetch", { RSC: "1", "Next-Router-Prefetch": "1" }],
      ...["/_tree", "/_full", "/_index", "/_head", p].map((k) => [`segment ${k}`, { RSC: "1", "Next-Router-Prefetch": "1", "Next-Router-Segment-Prefetch": k }]),
    ];
    const notFree = /"isAccessibleForFree":false,"hasPart":\{"@type":"WebPageElement","isAccessibleForFree":false,"cssSelector":"\.lesson-locked"\}/;
    const PANEL = "Sign in with Google to continue your TCF preparation";
    check("there are 20 plan days to protect", content.plan.length === 20 && content.plan.every((d) => d.access === "premium"), String(content.plan.length));
    const prose = (d) => d.tasks.flatMap((t) => t.replace(/^\d+ min: /, "").split(/\[[^\]]+\]\([^)]*\)/)).map((x) => x.trim()).filter((x) => x.length >= 20);
    const shownDays = content.plan.filter((d) => d.day <= TCF_PREVIEW.planDays);
    const hiddenDays = content.plan.filter((d) => d.day > TCF_PREVIEW.planDays);
    const publicText = shownDays.flatMap((d) => [d.title, ...prose(d)]).join(" | ");
    const needlesPlan = hiddenDays.flatMap((d) => [d.title, ...prose(d)]).filter((x) => !publicText.includes(x));
    check("the hidden days have needles of their own", needlesPlan.length >= 50, String(needlesPlan.length));
    for (const [name, headers] of variantsOf(TCF_PLAN)) {
      const r = await get(TCF_PLAN, headers);
      const leaked = needlesPlan.filter((x) => r.text.includes(x));
      check(`no text of days 4 to 20 in the plan (${name})`, leaked.length === 0, leaked.slice(0, 3).join(" | "));
      // The titles of later phases are hidden too.
      check(`no later phase title in the plan (${name})`, !/Phase [234]:/.test(r.text), name);
    }
    const page = await get(TCF_PLAN);
    const lacking = shownDays.flatMap((d) => [`Day ${d.day}: ${d.title}`, ...prose(d)]).filter((x) => !page.text.includes(x));
    check("the plan shows days 1 to 3 in full", lacking.length === 0, lacking.slice(0, 3).join(" | "));
    check("the plan shows exactly three days, three checkboxes and one phase", (page.text.match(/data-testid="tcf-plan-day"/g) ?? []).length === 3 && (page.text.match(/type="checkbox"/g) ?? []).length === 3 && (page.text.match(/id="phase-\d"/g) ?? []).length === 1, "count");
    check("the plan preview is faded and followed by the sign-in panel", page.text.includes('data-testid="tcf-plan-preview"') && page.text.includes("from-background via-background/70") && page.text.indexOf("tcf-plan-preview") < page.text.indexOf(PANEL) && !page.text.includes("Unlock the full TCF preparation"), "preview");
    check("the plan page is marked not free, with the locked part named", notFree.test(page.text) && !/"isAccessibleForFree":true/.test(page.text), "JSON-LD");
    check("the plan keeps its progress line and its Clear ticks button", page.text.includes("0 of 20 days done") && page.text.includes("Clear ticks"), "progress");
  }
  for (const p of ["/tcf/nope", "/tcf/tache-2", "/tcf/speaking/tache-3/dialogues/nope", "/tcf/speaking/tache-2/dialogues/nope", "/tcf/speaking/tache-2/dialogues/__none__"]) {
    const r = await get(p);
    check("unknown path is a 404", r.status === 404, `${p} ${r.status}`);
  }
  const hub = await fetch(base + "/tcf", { redirect: "manual" });
  check("/tcf is a temporary redirect to /tcf/speaking", hub.status === 307 && hub.headers.get("location") === "/tcf/speaking", `${hub.status} ${hub.headers.get("location")}`);
  const sitemap = await get("/sitemap.xml");
  check("sitemap leaves the redirect out", !sitemap.text.includes("/tcf</loc>"), "/tcf");
  const unlisted = paths.filter((p) => !sitemap.text.includes(`${p}</loc>`));
  check("sitemap lists every page", unlisted.length === 0, unlisted.join(", "));
  await linkChecks(get, paths);
}

// Batch 9 (Prompt 182): the links to the section, shown only when TCF_LAUNCHED is true.
const TCF_NAV = [
  ["Overview", "/tcf/speaking"],
  ["Tâche 2: Asking for information", "/tcf/speaking/tache-2"],
  ["Tâche 3: Giving your opinion", "/tcf/speaking/tache-3"],
  ["20-day plan", "/tcf/speaking/plan"],
];
const PAID_BULLET = "TCF speaking prep for Tâches 2 and 3: phrases, model answers and a timed simulator";
const FREE_BULLET = "A free TCF topic: housing";
const HOME_CARD = "Practise Tâches 2 and 3 with phrases, model answers and a timed simulator. The housing topic is free.";
const PRIVACY_LINE = "The TCF section saves your simulator results, the last scenario or question you practised and your ticked plan days in your browser's local storage, on this device only. They aren't sent to us, and clearing your browser data deletes them.";
const C1_LINE = "For the speaking part of the TCF, see the TCF speaking prep: timed practice for Tâches 2 and 3.";
const headerOf = (html) => /<header[\s\S]*?<\/header>/.exec(html)?.[0] ?? "";
const visible = (html) => html.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ");
const countOf = (text, needle) => text.split(needle).length - 1;
const inOrder = (text, needles, from = 0) => {
  let at = from;
  for (const n of needles) {
    const i = text.indexOf(n, at);
    if (i < 0) return false;
    at = i + n.length;
  }
  return true;
};

async function linkChecks(get, paths) {
  const home = await get("/");
  const header = headerOf(home.text);
  // Desktop row: Lessons, Reading, Conjugation, TCF, Pricing, More (then the account control).
  check("header: the row runs Lessons, Reading, Conjugation, TCF, Pricing, More", inOrder(visible(header), ["Lessons", "Reading", "Conjugation", "TCF", "Pricing", "More"]), visible(header).slice(0, 120));
  check("header: the TCF button is a dropdown like More", /aria-expanded="false"[^>]*>TCF<svg/.test(header.replace(/aria-controls="[^"]*"/g, "")) && /aria-expanded="false"[^>]*>More<svg/.test(header.replace(/aria-controls="[^"]*"/g, "")), "button");
  check("header: no badge on the TCF item", !/TCF<\/button>\s*<span|(free|new)<\/span>/i.test(header), "badge");
  const list = (/>TCF<svg[\s\S]*?<\/ul>/.exec(header) ?? [""])[0];
  check("header: the TCF dropdown has the four links, in order", inOrder(list, TCF_NAV.flatMap(([label, href]) => [`href="${href}"`, `>${label}<`])), list.slice(0, 200));
  check("header: no badge or extra item in the dropdown", countOf(list, "<li>") === 4, String(countOf(list, "<li>")));
  // Mobile menu: a TCF group after Conjugation with the same four links.
  const group = (/aria-label="TCF"[\s\S]*?<\/ul>/.exec(header) ?? [""])[0];
  check("mobile menu: the TCF group has the same four links, in order", inOrder(group, TCF_NAV.flatMap(([label, href]) => [`href="${href}"`, `>${label}<`])), group.slice(0, 200));
  const menu = header.slice(header.indexOf('<ul class="lg:hidden">'));
  check("header: launched, the mobile menu list is lg:hidden", header.includes('<ul class="lg:hidden">'), "ul");
  check("mobile menu: the TCF group sits after Conjugation and before Daily review", inOrder(menu, ['>Conjugation<', '>TCF<', 'aria-label="TCF"', '>Daily review<']), "order");
  check("every TCF link is in the header twice (desktop and mobile)", TCF_NAV.every(([, href]) => countOf(header, `href="${href}"`) === 2), TCF_NAV.map(([, h]) => countOf(header, `href="${h}"`)).join());

  // Home: one card in the section that lists the sections.
  const homeText = visible(home.text);
  const card = /<a[^>]*href="\/tcf\/speaking"[^>]*>(?:(?!<\/a>)[\s\S])*?TCF speaking prep(?:(?!<\/a>)[\s\S])*?<\/a>/.exec(home.text.slice(home.text.indexOf("<main")));
  check("home: one TCF card, titled and worded as agreed, linking to the overview", !!card && visible(card[0]).includes("TCF speaking prep") && visible(card[0]).includes(HOME_CARD) && countOf(home.text.slice(home.text.indexOf("<main")), 'href="/tcf/speaking"') === 1, homeText.slice(0, 120));
  // Prompt 183: the TCF card is a strip below the four-card grid, not a fifth card inside it.
  const main = home.text.slice(home.text.indexOf("<main"));
  const gridStart = main.indexOf('<section class="grid gap-5 pb-24 sm:grid-cols-2 lg:grid-cols-4">');
  const gridEnd = main.indexOf("</section>", gridStart);
  const grid = main.slice(gridStart, gridEnd);
  const afterGrid = main.slice(gridEnd);
  check("home: the grid keeps its class and its four cards", gridStart >= 0 && (grid.match(/<h2 class="font-serif text-xl font-semibold/g) ?? []).length === 4, String(gridStart));
  check("home: no TCF card inside the grid", !grid.includes("TCF") && !grid.includes("/tcf"), "grid");
  check("home: the TCF strip sits below the grid, outside it, with the agreed text and link", /^<\/section>\s*<section[^>]*>\s*<a[^>]*href="\/tcf\/speaking"/.test(afterGrid) && visible(afterGrid).includes("TCF speaking prep") && visible(afterGrid).includes(HOME_CARD), afterGrid.slice(0, 160));
  check("home: the strip uses the card's border, radius, padding and colours", /<a[^>]*class="group block rounded-2xl border border-border bg-card p-6 transition hover:border-accent\/40 hover:shadow-sm[^"]*"[^>]*href="\/tcf\/speaking"|<a[^>]*href="\/tcf\/speaking"[^>]*class="group block rounded-2xl border border-border bg-card p-6 transition hover:border-accent\/40 hover:shadow-sm/.test(afterGrid), "card classes");
  // The header uses the lg breakpoint when launched, and no md one.
  const classes = [...header.matchAll(/class="([^"]*)"/g)].map((m) => m[1]).join(" ");
  check("header: launched, the desktop row and the menu button use lg classes", classes.includes("lg:flex") && classes.includes("lg:hidden") && classes.includes("lg:contents") && classes.includes("lg:block"), "lg");
  check("header: launched, no md: class is left in the header", !/\bmd:/.test(classes), (classes.match(/\bmd:[^\s"]*/g) ?? []).join());
  // Privacy: the one sentence, once.
  const privacy = visible((await get("/privacy")).text);
  check("privacy: the TCF sentence shows exactly once", countOf(privacy, PRIVACY_LINE) === 1, String(countOf(privacy, PRIVACY_LINE)));
  check("privacy: the sentence is in section 5, before section 6", inOrder(privacy, ["5. Cookies & Local Storage", PRIVACY_LINE, "6. Your Rights"]), "order");

  // Pricing: the paid bullet after the dialogue (or reading) bullet, the free one last.
  const pricing = await get("/pricing");
  const pText = visible(pricing.text);
  const anchor = pText.includes("Listening dialogues at every level, A1 to C2") ? "Listening dialogues at every level, A1 to C2" : "reading texts with comprehension questions";
  check("pricing: the paid TCF bullet follows the dialogue or reading bullet", inOrder(pText, [anchor, PAID_BULLET, "Listen to the vocabulary"]), anchor);
  check("pricing: the free TCF bullet is last in the free list", inOrder(pText, ["Exercises with instant feedback", FREE_BULLET, "Start Free Lessons"]), "free");
  check("pricing: each TCF bullet appears once", countOf(pText, PAID_BULLET) === 1 && countOf(pText, FREE_BULLET) === 1, "count");

  // The C1 level page, and only that page.
  const c1 = await get("/lessons/c1");
  check("C1 level page: the TCF line, with the link on 'TCF speaking prep'", visible(c1.text).includes(C1_LINE) && /see the\s*(?:<!-- -->)?\s*<a[^>]*href="\/tcf\/speaking"[^>]*>TCF speaking prep<\/a>: timed practice/.test(c1.text), "line");
  for (const level of ["a1", "b2", "c2"]) check(`${level} level page has no TCF line`, !visible((await get(`/lessons/${level}`)).text).includes("For the speaking part of the TCF"), level);

  // Every new link resolves.
  const hrefs = new Set([...TCF_NAV.map(([, h]) => h), "/tcf/speaking"]);
  for (const href of hrefs) check("a new TCF link answers 200", (await get(href)).status === 200, href);
  check("the four menu links are all TCF pages", TCF_NAV.every(([, h]) => paths.includes(h)), "paths");
}

// The default state, on a server of its own after the rebuild: nothing names or links to /tcf.
async function hiddenChecks(base) {
  const get = async (p, headers = {}) => {
    const res = await fetch(base + p, { headers });
    return { status: res.status, text: normalize(await res.text()) };
  };
  const pages = ["/", "/pricing", "/privacy", "/lessons", "/lessons/a1", "/lessons/b2", "/lessons/c1", "/lessons/c2", "/lessons/c1/exam-oral-presentation", "/lessons/c1/exam-written-tasks", "/reading", "/conjugation", "/sitemap.xml"];
  for (const p of pages) {
    for (const [name, headers] of [["html", {}], ["rsc", { RSC: "1" }], ["prefetch", { RSC: "1", "Next-Router-Prefetch": "1" }]]) {
      const r = await get(p, headers);
      // A bare prefetch request (no segment header) is a 404 on some pages in any state; the answer's text is still checked below.
      if (name !== "prefetch") check("hidden: page answers 200", r.status === 200, `${p} [${name}] ${r.status}`);
      check("hidden: no /tcf, TCF speaking prep or TCF in the page", !/\/tcf|TCF speaking prep|\bTCF\b/.test(r.text), `${p} [${name}]`);
    }
  }
  // The header as it was: these links, in this order, and nothing else.
  const header = headerOf((await get("/")).text);
  const hrefs = [...header.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
  const before = ["/", "/lessons", "/reading", "/conjugation", "/pricing", "/tenses", "/mistakes", "/progress", "/placement", "/review"];
  const missing = before.filter((h) => !hrefs.includes(h));
  check("hidden: the header keeps its links", missing.length === 0, missing.join(", "));
  check("hidden: the header has no TCF dropdown or group", !/>TCF</.test(header) && !/aria-label="TCF"/.test(header), "header");
  check("hidden: the row is Lessons, Reading, Conjugation, Pricing, More", inOrder(visible(header), ["Lessons", "Reading", "Conjugation", "Pricing", "More"]), visible(header).slice(0, 100));
  const pricing = visible((await get("/pricing")).text);
  check("hidden: no TCF bullet on the pricing page", !pricing.includes("TCF"), "pricing");
  const home = await get("/");
  check("hidden: no TCF sentence on the privacy page", !visible((await get("/privacy")).text).includes("TCF"), "privacy");
  check("hidden: four cards on the home page", (home.text.slice(home.text.indexOf("<main")).match(/<h2 class="font-serif text-xl font-semibold/g) ?? []).length === 4, "cards");
  const known = fs.readFileSync(KNOWN, "utf8");
  check("hidden: known-paths has no /tcf URL", !known.includes("/tcf") && JSON.parse(known).tcf.length === 0, "known-paths");
  const sitemap = await get("/sitemap.xml");
  check("hidden: the sitemap has no /tcf URL", !sitemap.text.includes("/tcf"), "sitemap");
  for (const p of ["/tcf", "/tcf/speaking", "/tcf/speaking/plan", "/tcf/speaking/tache-2", "/tcf/speaking/tache-3"]) check("hidden: /tcf pages are 404s", (await get(p)).status === 404, p);
  // Prompt 183: every page, html and RSC, is the same as on a build of the current commit.
  await baselineChecks(base);
}

// ---- The baseline: a build of the current commit (git HEAD), built here for each run and removed when the snapshot is taken ----
const SAME_PAGES = ["/", "/pricing", "/privacy", "/lessons", "/lessons/a1", "/lessons/a2", "/lessons/b1", "/lessons/b2", "/lessons/c1", "/lessons/c2", "/lessons/c1/exam-oral-presentation", "/lessons/c1/exam-written-tasks", "/reading", "/conjugation", "/practice", "/review", "/progress", "/tenses", "/mistakes", "/placement", "/terms"];
// Two builds of the same source can split their JavaScript and CSS differently and number their modules differently.
// Those are build artifacts, not page content: the HTML is compared without its asset links and scripts (the
// flight data in those scripts is what the RSC request returns, and that is compared on its own, with module ids masked).
const sameNorm = (t, html = false) =>
  (html
    ? t
        .replace(/<link rel="stylesheet"[^>]*>/g, "")
        .replace(/<link rel="preload" as="script"[^>]*>/g, "")
        .replace(/<script[\s\S]*?<\/script>/g, "")
        // Streaming: whether an empty suspense boundary is flushed as its own block depends on timing.
        .replace(/<div hidden id="S:\d+"><\/div>/g, "")
    : t.replace(/\bI\[\d+,/g, "I[N,")
  )
    .replace(/\/_next\/static\/[^"'\s\\)]*/g, "/_next/static/X")
    .replace(/"b":"[^"]*"/g, '"b":"X"')
    .replace(/\\?"buildId\\?":\\?"[^"\\]*\\?"/g, "BID")
    .replace(/dpl=[^"&\s]*/g, "")
    // The founder countdown moves with the clock.
    .replace(/(data-testid="founder-time-left">)[^<]*/g, "$1T")
    .replace(/opengraph-image\?[0-9a-f]+/g, "opengraph-image?H")
    .replace(/"nowMs\\?":\d+/g, '"nowMs":0')
    .replace(/\b1[67]\d{11}\b/g, "TS");

function runIn(cwd, name, command, args) {
  const log = path.join(RUN_DIR, `${name}.log`);
  const fd = fs.openSync(log, "a");
  const { status } = spawnSync(command, args, { cwd, env: DEFAULT_ENV, stdio: ["ignore", fd, fd] });
  fs.closeSync(fd);
  if (status !== 0) throw new Error(`${name} failed (exit ${status}); see ${path.relative(ROOT, log)}`);
}

async function baselineSnapshot() {
  const head = spawnSync("git", ["rev-parse", "--short", "HEAD"], { cwd: ROOT, encoding: "utf8" }).stdout.trim();
  // Inside test-output (Turbopack won't build a folder whose node_modules link points outside its root); removed again below, so eslint never sees its .next.
  const dir = path.join(ROOT, "test-output", `tcf-baseline-${head}`);
  {
    console.log(`Building the baseline (git ${head})…`);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    const tar = path.join(path.dirname(dir), `tcf-baseline-${head}.tar`);
    runIn(ROOT, "baseline-archive", "git", ["archive", "--format=tar", "-o", tar, "HEAD"]);
    // A relative name: GNU tar reads "C:" in an absolute Windows path as a remote host.
    runIn(dir, "baseline-extract", "tar", ["-xf", `../${path.basename(tar)}`]);
    fs.rmSync(tar, { force: true });
    fs.symlinkSync(path.join(ROOT, "node_modules"), path.join(dir, "node_modules"), "junction");
    for (const f of fs.readdirSync(ROOT)) if (f.startsWith(".env")) fs.copyFileSync(path.join(ROOT, f), path.join(dir, f));
    runIn(dir, "baseline-build", process.execPath, [path.join("node_modules", "next", "dist", "bin", "next"), "build"]);
  }
  const port = await freePort();
  const log = fs.openSync(path.join(RUN_DIR, "server-baseline.log"), "a");
  const { spawn } = await import("node:child_process");
  const child = spawn(process.execPath, [path.join("node_modules", "next", "dist", "bin", "next"), "start", "-p", String(port)], { cwd: dir, env: DEFAULT_ENV, stdio: ["ignore", log, log] });
  child.unref();
  try {
    const base = `http://localhost:${port}`;
    for (let i = 0; i < 300; i++) {
      try {
        const r = await fetch(base + "/");
        await r.arrayBuffer();
        if (r.status === 200) break;
      } catch {}
      await new Promise((r) => setTimeout(r, 200));
    }
    const out = {};
    for (const p of SAME_PAGES) for (const [v, h] of [["html", {}], ["rsc", { RSC: "1" }]]) {
      const r = await fetch(base + p, { headers: h, redirect: "manual" });
      out[`${p} [${v}]`] = `${r.status}\n${sameNorm(await r.text(), v === "html")}`;
    }
    const sm = await fetch(base + "/sitemap.xml");
    out.sitemapLocs = [...(await sm.text()).matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => m[1]).join("\n");
    return out;
  } finally {
    killTree(child.pid);
    await new Promise((r) => setTimeout(r, 500));
    removeBaseline(dir);
  }
}

/** Removes the baseline folder, taking the node_modules junction out first so that nothing can follow it. */
function removeBaseline(dir) {
  const link = path.join(dir, "node_modules");
  try {
    if (fs.lstatSync(link).isSymbolicLink()) fs.rmdirSync(link);
    else return;
  } catch (error) {
    if (error.code !== "ENOENT") return;
  }
  fs.rmSync(dir, { recursive: true, force: true });
}

async function baselineChecks(base) {
  let before;
  try {
    before = await baselineSnapshot();
  } catch (error) {
    failures.push(`baseline: ${error.message}`);
    for (const f of fs.readdirSync(path.join(ROOT, "test-output"))) if (f.startsWith("tcf-baseline-") && !f.endsWith(".tar")) removeBaseline(path.join(ROOT, "test-output", f));
    return;
  }
  for (const p of SAME_PAGES) for (const [v, h] of [["html", {}], ["rsc", { RSC: "1" }]]) {
    const r = await fetch(base + p, { headers: h, redirect: "manual" });
    const now = `${r.status}\n${sameNorm(await r.text(), v === "html")}`;
    const was = before[`${p} [${v}]`];
    let i = 0;
    while (i < now.length && now[i] === was[i]) i++;
    check(`hidden: ${p} [${v}] is identical to the current commit's build`, now === was, `first difference at ${i}: now "${now.slice(Math.max(0, i - 40), i + 60)}" / was "${was.slice(Math.max(0, i - 40), i + 60)}"`);
  }
  const sm = await fetch(base + "/sitemap.xml");
  const locs = [...(await sm.text()).matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => m[1]).join("\n");
  check("hidden: the sitemap lists the same URLs as the current commit's build", locs === before.sitemapLocs, "sitemap");
}

const original = fs.readFileSync(KNOWN);
const launchOriginal = fs.readFileSync(LAUNCH_FILE, "utf8");
if (!/^export const TCF_LAUNCHED = false;\s*$/.test(launchOriginal)) {
  console.error("lib/tcf-launch.ts must be the one line `export const TCF_LAUNCHED = false;` before this test runs (it flips it and puts it back).");
  process.exit(1);
}
const restoreFile = () => {
  fs.writeFileSync(KNOWN, original);
  fs.writeFileSync(LAUNCH_FILE, launchOriginal);
};
process.on("SIGINT", () => {
  restoreFile();
  process.exit(1);
});

let server = null;
let built = false;
try {
  fs.writeFileSync(LAUNCH_FILE, "export const TCF_LAUNCHED = true;\n");
  knownPaths(LAUNCHED_ENV);
  built = true;
  console.log("Building the launched state…");
  build("build-launched", LAUNCHED_ENV);
  const port = await freePort();
  server = await startNext({ port, logFile: path.join(RUN_DIR, "server.log"), env: LAUNCHED_ENV });
  await checks(server.url);
  console.log("Scanning the launched build for paid text…");
  node("bundle-scans", [...FLAGS, "--test", "scripts/tcf-bundle.test.ts", "scripts/reading-bundle.test.ts", "scripts/dialogue-bundle.test.ts", "scripts/review-bundle.test.ts"], LAUNCHED_ENV);
  passed++;
} catch (error) {
  failures.push(error.message);
} finally {
  if (server) killTree(server.pid);
  restoreFile();
  if (built) {
    console.log("Building the default (hidden) state again…");
    let hidden = null;
    try {
      build("build-default", DEFAULT_ENV);
      console.log("Checking the hidden state…");
      hidden = await startNext({ port: await freePort(), logFile: path.join(RUN_DIR, "server-hidden.log"), env: DEFAULT_ENV });
      await hiddenChecks(hidden.url);
      node("bundle-scans-hidden", [...FLAGS, "--test", "scripts/tcf-bundle.test.ts"], DEFAULT_ENV);
      passed++;
    } catch (error) {
      failures.push(`${error.message}. If the build failed, .next still holds the launched build: run npm run build.`);
    } finally {
      if (hidden) killTree(hidden.pid);
    }
  }
}

console.log(`\nTCF launched state: ${passed} passed, ${failures.length} failed.`);
for (const f of failures) console.log(`  ${f}`);
process.exit(failures.length ? 1 : 0);
