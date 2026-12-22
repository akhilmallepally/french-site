// The paid Tâche 2 phrasebook, templates and model dialogues (npm run test:sections): the TCF sign-in panel and paywall before and
// after the price switch, the other sign-in panels unchanged, and what each kind of visitor is given.
import assert from "node:assert/strict";
import fs from "node:fs";
import { describe, test } from "node:test";
import { createElement, type FunctionComponent, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { parseTcf, TCF_ALL, TCF_PLAN_DAYS, TCF_PREVIEW, tcfPaths } from "../lib/tcf.ts";
import { parseStep } from "../components/tcf/plan-steps.ts";
import { loadTsx } from "./render-tsx.ts";

const ends = "2026-12-31T16:59:00.000Z";
const offer = { state: "founder", chargeCents: 800, currency: "USD", founderCents: 800, founderCap: 100, spotsLeft: 50, founderEndsAt: ends, yearlyCents: 1200, yearly: { chargeCents: 1200, currency: "USD" } };
const before = Date.parse(ends) - 60_000;
const after = Date.parse(ends) + 60_000;
const text = (html: string) => html.replace(/<!-- -->/g, "").replace(/&#x27;/g, "'").replace(/&amp;/g, "&");
const checkout = { "@/components/checkout-button": { CheckoutButton: (p: { children?: unknown; label?: string }) => createElement("button", null, (p.label ?? p.children) as string) } };

describe("the TCF sign-in panel", () => {
  type SignIn = { SignInPanel: FunctionComponent<{ next: string; offer: object; nowMs: number; dialogue?: boolean; tcf?: boolean }> };
  const signIn = loadTsx<SignIn>("components/sign-in-panel.tsx", checkout);
  const render = (nowMs: number, flags: { dialogue?: boolean; tcf?: boolean }) =>
    text(renderToStaticMarkup(createElement(signIn.SignInPanel, { next: "/tcf/speaking/tache-2/phrasebook", offer, nowMs, ...flags })));

  for (const [when, nowMs, price, gone] of [
    ["before the switch", before, "$8 founding price until 31 December", "Yearly access"],
    ["after the switch", after, "Yearly access: $12 a year", "founding price"],
  ] as const) {
    test(when, () => {
      const html = render(nowMs, { tcf: true });
      assert.match(html, /<h2[^>]*>Sign in with Google to continue your TCF preparation<\/h2>/);
      assert.ok(html.includes("Two TCF topics are free. Signing in with Google lets you unlock the full TCF preparation, and you'll come straight back here."), html);
      assert.ok(html.includes(price), html);
      assert.ok(!html.includes(gone), gone);
      assert.ok(html.includes("Sign in to continue"));
      assert.ok(html.includes("next=%2Ftcf%2Fspeaking%2Ftache-2%2Fphrasebook"));
      assert.ok(!html.includes("B1") && !html.includes("A1 and A2") && !html.includes("Free dialogues"), "no lesson or dialogue wording");
    });
  }

  test("lesson and dialogue panels render as before", () => {
    const lesson = render(before, {});
    assert.ok(lesson.includes("Sign in with Google to read this lesson") && lesson.includes("B1–C2"));
    const dialogue = render(before, { dialogue: true });
    assert.ok(dialogue.includes("Sign in with Google to listen to this dialogue") && dialogue.includes("Free dialogues are open to everyone."));
    assert.ok(!lesson.includes("TCF") && !dialogue.includes("TCF") && !lesson.includes("housing") && !dialogue.includes("housing"));
  });
});

describe("the TCF paywall", () => {
  type Paywall = { PaywallPanel: FunctionComponent<{ offer: object; nowMs: number; heading?: string; summary?: string }> };
  const paywall = loadTsx<Paywall>("components/paywall-panel.tsx", checkout);
  const { TCF_PAYWALL_HEADING, TCF_PAYWALL_SUMMARY } = loadTsx<{ TCF_PAYWALL_HEADING: string; TCF_PAYWALL_SUMMARY: string }>("components/tcf/paid-phrasebook.tsx", {
    ...stubs({}),
  });

  for (const [when, nowMs, shown, gone] of [
    ["before the switch", before, ["Founder Lifetime Access", "$8"], ["Yearly Access"]],
    ["after the switch", after, ["Yearly Access", "$12"], ["Founder Lifetime Access"]],
  ] as const) {
    test(when, () => {
      const html = text(renderToStaticMarkup(createElement(paywall.PaywallPanel, { offer, nowMs, heading: TCF_PAYWALL_HEADING, summary: TCF_PAYWALL_SUMMARY })));
      assert.match(html, /<h2[^>]*>Unlock the full TCF preparation<\/h2>/);
      assert.ok(html.includes("TCF preparation is included in full access, with every paid lesson, reading text and dialogue."), html);
      assert.ok(html.includes("<button"), "the buy button stays");
      for (const t of shown) assert.ok(html.includes(t), t);
      for (const t of gone) assert.ok(!html.includes(t), t);
    });
  }
});

type Result = { status: "granted"; access: { grant: "tcf-access"; scope: string } } | { status: "signed-out" | "unpaid"; offer: object; nowMs: number } | { status: "unknown" };

function stubs(result: Partial<Record<"r", Result>>) {
  return {
    ...checkout,
    "@/lib/tcf-access": { checkTcfAccess: async () => result.r },
    "@/components/access-unknown": { AccessUnknown: () => createElement("p", null, "ACCESS-UNKNOWN") },
    "@/components/listen": { ListenButton: () => createElement("button", null, "Listen"), SlowSwitch: () => createElement("span", null, "Slow"), PlayDialogueButton: () => createElement("button", null, "Play") },
  };
}

describe("what each visitor is given on the paid phrasebook", () => {
  const { content, errors } = parseTcf("content/tcf");
  const paid = content.phrase.filter((p) => p.task === 2 && p.access === "premium");
  const shown = paid.slice(0, TCF_PREVIEW.phrases);
  const hidden = paid.slice(TCF_PREVIEW.phrases);
  const html = async (r: Result) => {
    const mod = loadTsx<{ PaidPhrasebook: (p: { path: string }) => Promise<ReactElement> }>("components/tcf/paid-phrasebook.tsx", stubs({ r }));
    return text(renderToStaticMarkup(await mod.PaidPhrasebook({ path: "/tcf/speaking/tache-2/phrasebook" })));
  };

  test("the content parses and has the paid entries", () => {
    assert.deepEqual(errors, []);
    assert.ok(paid.length >= 55 && hidden.length > 0, String(paid.length));
  });

  test("a granted visitor sees every paid entry, grouped by category", async () => {
    const out = await html({ status: "granted", access: { grant: "tcf-access", scope: TCF_ALL } });
    for (const p of paid) {
      assert.ok(out.includes(p.fr) && out.includes(p.en), p.id);
      assert.ok(out.includes(`Listen to: ${p.fr}`) || out.includes("Listen"), p.id);
    }
    for (const category of new Set(paid.map((p) => p.category))) assert.ok(out.includes(`>${category}</h3>`), category);
    assert.equal((out.match(/data-testid="tcf-phrase"/g) ?? []).length, paid.length);
    assert.ok(!out.includes("lesson-locked") && !out.includes("Sign in with Google"));
  });

  for (const status of ["signed-out", "unpaid"] as const) {
    test(`a ${status} visitor sees six faded entries, then the panel, and nothing else`, async () => {
      const out = await html({ status, offer, nowMs: before });
      assert.equal((out.match(/data-testid="tcf-phrase"/g) ?? []).length, TCF_PREVIEW.phrases);
      for (const p of shown) assert.ok(out.includes(p.fr), p.id);
      for (const p of hidden) assert.ok(!out.includes(p.fr) && !out.includes(p.en) && !(p.example && out.includes(p.example.fr)), p.id);
      assert.ok(out.indexOf("from-background via-background/70") > 0 && out.indexOf("from-background") < out.indexOf("lesson-locked"));
      const panel = status === "signed-out" ? "Sign in with Google to continue your TCF preparation" : "Unlock the full TCF preparation";
      assert.ok(out.indexOf("lesson-locked") < out.indexOf(panel), panel);
    });
  }

  test("when access can't be checked, no paid entry and no paywall", async () => {
    const out = await html({ status: "unknown" });
    assert.ok(out.includes("ACCESS-UNKNOWN") && !out.includes("tcf-phrase") && !out.includes("Unlock"));
  });
});

const strip = (html: string) => text(html).replace(/<[^>]+>/g, '');
const plain = (fr: string) => fr.replace(/\*\*/g, '');
const granted = (scope: string): Result => ({ status: 'granted', access: { grant: 'tcf-access', scope } });
const NOT_FREE = [['signed-out', 'Sign in with Google to continue your TCF preparation'], ['unpaid', 'Unlock the full TCF preparation']] as const;

describe('what each visitor is given on the paid templates', () => {
  const { content } = parseTcf('content/tcf');
  const paid = content.template.filter((t) => t.task === 2 && t.access === 'premium');
  const html = async (r: Result) => {
    const mod = loadTsx<{ PaidTemplates: (p: { path: string }) => Promise<ReactElement> }>('components/tcf/paid-templates.tsx', stubs({ r }));
    return text(renderToStaticMarkup(await mod.PaidTemplates({ path: '/tcf/speaking/tache-2/templates' })));
  };

  test('there are 14 paid templates, each with a vous and a tu version and a level', () => {
    assert.equal(paid.length, 14);
    for (const t of paid) assert.ok(t.frames.length === 2 && /vous/.test(t.frames[0].label) && /tu/.test(t.frames[1].label) && t.frames.every((f) => f.optionsEn), t.id);
  });

  test('a granted visitor sees every template, with its title, level, labels and every choice', async () => {
    const out = await html(granted(TCF_ALL));
    assert.equal((out.match(/data-testid="tcf-template"/g) ?? []).length, paid.length);
    for (const t of paid) {
      assert.ok(out.includes('>' + t.title + '</h2>') && out.includes('>' + t.level + '</span>'), t.id);
      for (const f of t.frames) {
        assert.ok(out.includes(f.label), t.id + ' ' + f.label);
        for (const option of f.options.flat()) assert.ok(out.includes(option), t.id + ': ' + option);
      }
    }
    assert.ok(!out.includes('lesson-locked') && !out.includes('Sign in with Google'));
  });

  for (const [status, panel] of NOT_FREE) {
    test('a ' + status + ' visitor sees no paid template, only the panel', async () => {
      const out = await html({ status, offer, nowMs: before });
      assert.ok(out.includes(panel), panel);
      assert.ok(out.indexOf('lesson-locked') < out.indexOf(panel));
      assert.ok(!out.includes('tcf-template'));
      for (const t of paid) {
        assert.ok(!out.includes(t.title), t.id);
        for (const f of t.frames) assert.ok(!out.includes(f.text) && !out.includes(f.en) && f.options.flat().every((o) => !out.includes(o)), t.id);
      }
    });
  }

  test("when access can't be checked, no paid template and no paywall", async () => {
    const out = await html({ status: 'unknown' });
    assert.ok(out.includes('ACCESS-UNKNOWN') && !out.includes('tcf-template') && !out.includes('Unlock'));
  });
});

describe('what each visitor is given on the paid model dialogues', () => {
  const { content } = parseTcf('content/tcf');
  const paid = content.dialogue.filter((d) => d.task === 2 && d.access === 'premium');
  const html = async (d: (typeof paid)[number], r: Result) => {
    const mod = loadTsx<{ PaidDialogue: (p: { id: string; slug: string; path: string }) => Promise<ReactElement> }>('components/tcf/paid-dialogue.tsx', stubs({ r }));
    return text(renderToStaticMarkup(await mod.PaidDialogue({ id: d.id, slug: d.slug, path: '/tcf/speaking/tache-2/dialogues/' + d.slug })));
  };

  test('there are five paid dialogues of 22 to 30 lines, opened by the examiner', () => {
    assert.equal(paid.length, 5);
    for (const d of paid) assert.ok(d.lines.length >= 22 && d.lines.length <= 30 && d.lines[0].s === 'examiner', d.id + ' ' + d.lines.length);
  });

  test('a granted visitor sees every line, in French and English, and the examiner role', async () => {
    for (const d of paid) {
      const out = await html(d, granted(d.id));
      const flat = strip(out);
      assert.equal((out.match(/<li /g) ?? []).length, d.lines.length, d.id);
      d.lines.forEach((l, i) => assert.ok(flat.includes(plain(l.fr)) && flat.includes(l.en), d.id + ' line ' + (i + 1)));
      assert.ok(out.includes('Examiner (') && out.includes('Play'), d.id);
      assert.ok(!out.includes('lesson-locked') && !out.includes('Sign in with Google'), d.id);
    }
  });

  for (const [status, panel] of NOT_FREE) {
    test('a ' + status + ' visitor sees four faded lines, then the panel, and nothing else', async () => {
      for (const d of paid) {
        const out = await html(d, { status, offer, nowMs: before });
        const flat = strip(out);
        assert.equal((out.match(/<li /g) ?? []).length, TCF_PREVIEW.dialogueLines, d.id);
        d.lines.slice(0, TCF_PREVIEW.dialogueLines).forEach((l) => assert.ok(flat.includes(plain(l.fr)) && flat.includes(l.en), d.id));
        d.lines.slice(TCF_PREVIEW.dialogueLines).forEach((l, i) => assert.ok(!flat.includes(plain(l.fr)) && !flat.includes(l.en), d.id + ' line ' + (i + 5)));
        assert.ok(out.indexOf('from-background via-background/70') > 0 && out.indexOf('from-background') < out.indexOf('lesson-locked'), d.id);
        assert.ok(out.indexOf('lesson-locked') < out.indexOf(panel), d.id + ' ' + panel);
      }
    });
  }

  test("when access can't be checked, no line and no paywall", async () => {
    const out = await html(paid[0], { status: 'unknown' });
    assert.ok(out.includes('ACCESS-UNKNOWN') && !out.includes('<li ') && !out.includes('Unlock'));
  });
});

describe('what each visitor is given on the paid scenarios', () => {
  const { content } = parseTcf('content/tcf');
  const paid = content.scenario.filter((s) => s.access === 'premium');
  const warmups = (id: string) => content.warmup.filter((w) => w.ref === id);
  // The exercise player and the simulator need a browser: stand-ins print the text they are given.
  const scenarioStubs = (r: Result) => ({
    ...stubs({ r }),
    '@/components/exercise-player': { ExercisePlayer: (p: { exercises: { prompt: string }[]; record?: boolean }) => createElement('div', { 'data-record': String(p.record) }, p.exercises.map((e) => e.prompt).join(' | ')) },
    '@/components/tcf/simulator': {
      Simulator: (p: { scenario: { id: string; title: string; role: string; situation: { fr: string; en: string }; opening: { fr: string }; points: { fr: string }[] } }) =>
        createElement('section', { 'data-scenario': p.scenario.id }, [p.scenario.title, p.scenario.role, p.scenario.situation.fr, p.scenario.situation.en, p.scenario.opening.fr, ...p.scenario.points.map((x) => x.fr)].join(' | ')),
    },
    '@/components/tcf/run-results': { picked: () => '', ring: '' },
  });
  type Item = { id: string; title: string; titleFr: string; register: string; node: ReactElement };
  const paidScenarios = async (r: Result) => {
    const mod = loadTsx<{ PaidScenarios: (p: { path: string; checklist: { id: string; text: string }[]; titles: Record<string, string> }) => Promise<ReactElement<{ items: Item[] }>> }>('components/tcf/paid-scenarios.tsx', scenarioStubs(r));
    return mod.PaidScenarios({ path: '/tcf/speaking/tache-2/simulator', checklist: [], titles: {} });
  };

  test('there are 35 paid scenarios: 24 with vous and 11 with tu, each with six points and four or five warm-up items', () => {
    assert.equal(paid.length, 35);
    assert.equal(paid.filter((s) => s.register === 'vous').length, 24);
    assert.equal(paid.filter((s) => s.register === 'tu').length, 11);
    for (const s of paid) assert.ok(s.points.length === 6 && warmups(s.id).length >= 4 && warmups(s.id).length <= 5, s.id);
  });

  test('a granted visitor can open every scenario: its text, its warm-up items and, where there is one, its model', async () => {
    const out = await paidScenarios(granted(TCF_ALL));
    const items = out.props.items;
    assert.deepEqual(items.map((i) => i.id), paid.map((s) => s.id));
    for (const s of paid) {
      const item = items.find((i) => i.id === s.id)!;
      assert.ok(item.title === s.title && item.titleFr === s.titleFr, s.id);
      const html = strip(renderToStaticMarkup(item.node));
      for (const x of [s.role, s.situation.fr, s.situation.en, s.opening.fr, ...s.points.map((p) => p.fr)]) assert.ok(html.includes(x), s.id + ': ' + x);
      for (const w of warmups(s.id)) assert.ok(html.includes(w.exercise.prompt), w.id);
      assert.ok(html.includes('data-record="false"') || renderToStaticMarkup(item.node).includes('data-record="false"'), s.id + ': warm-ups aren\'t saved');
      const model = s.model ? content.dialogue.find((d) => d.slug === s.model) : undefined;
      if (model) assert.ok(renderToStaticMarkup(item.node).includes('href="/tcf/speaking/tache-2/dialogues/' + model.slug + '"'), s.id + ' links to its model');
      else assert.ok(!renderToStaticMarkup(item.node).includes('tcf-scenario-model'), s.id + ' has no model link');
    }
    assert.equal(items.filter((i) => paid.find((s) => s.id === i.id)?.model).length, 5);
  });

  test('the picker lists every scenario and a Random button, and shows no run until one is chosen', () => {
    const picker = loadTsx<{ ScenarioPicker: FunctionComponent<{ items: { id: string; title: string; titleFr: string; register: 'vous' | 'tu'; node: ReactElement }[] }> }>('components/tcf/scenario-picker.tsx', { '@/components/tcf/run-results': { picked: () => '', ring: '' } });
    const out = text(renderToStaticMarkup(createElement(picker.ScenarioPicker, { items: paid.map((s) => ({ id: s.id, title: s.title, titleFr: s.titleFr ?? s.title, register: s.register, node: createElement('p', null, s.situation.fr) })) })));
    assert.ok(out.includes('Random scenario') && out.includes('Nothing chosen yet'));
    for (const s of paid) assert.ok(out.includes(s.title) && out.includes(s.titleFr!), s.id);
    for (const s of paid) assert.ok(!out.includes(s.situation.fr), s.id + ' is shown before it is chosen');
    assert.equal((out.match(/aria-pressed="false"/g) ?? []).length, paid.length);
  });

  for (const [status, panel] of NOT_FREE) {
    test('a ' + status + ' visitor sees the English titles marked locked, then the panel, and nothing else of a scenario', async () => {
      const out = await paidScenarios({ status, offer, nowMs: before });
      const html = text(renderToStaticMarkup(out));
      for (const s of paid) {
        assert.ok(html.includes(s.title), s.id + ' title');
        for (const x of [s.titleFr, s.role, s.situation.fr, s.situation.en, s.opening.fr, s.opening.en, ...s.points.flatMap((p) => [p.fr, p.en]), ...warmups(s.id).flatMap((w) => [w.exercise.prompt, w.exercise.explanation])]) assert.ok(!html.includes(x!), s.id + ' leaks: ' + x);
      }
      assert.equal((html.match(/>Locked</g) ?? []).length, paid.length);
      assert.ok(!html.includes('tcf-scenario-picker') && !html.includes('Random scenario') && !html.includes('data-scenario'));
      assert.ok(html.indexOf('lesson-locked') < html.indexOf(panel), panel);
      assert.ok(html.indexOf(paid[paid.length - 1].title) < html.indexOf('lesson-locked'), 'the titles come before the panel');
    });
  }

  test("when access can't be checked, no title, no scenario and no paywall", async () => {
    const out = text(renderToStaticMarkup(await paidScenarios({ status: 'unknown' })));
    assert.ok(out.includes('ACCESS-UNKNOWN') && !out.includes('Locked') && !out.includes('Unlock') && !out.includes(paid[0].title));
  });
});

// ---- Tâche 3 (Prompt 175): the paid phrasebook and templates ----

describe('what each visitor is given on the paid Tâche 3 phrasebook', () => {
  const { content, errors } = parseTcf('content/tcf');
  const paid = content.phrase.filter((p) => p.task === 3 && p.access === 'premium');
  const freeT3 = content.phrase.filter((p) => p.task === 3 && p.access === 'free');
  const shown = paid.slice(0, TCF_PREVIEW.phrases);
  const hidden = paid.slice(TCF_PREVIEW.phrases);
  const PATH = '/tcf/speaking/tache-3/phrasebook';
  const html = async (r: Result) => {
    const mod = loadTsx<{ PaidPhrasebook: (p: { path: string; task?: 2 | 3 }) => Promise<ReactElement> }>('components/tcf/paid-phrasebook.tsx', stubs({ r }));
    return text(renderToStaticMarkup(await mod.PaidPhrasebook({ path: PATH, task: 3 })));
  };

  test('the content parses; 71 paid entries continue the free ids; every field is set', () => {
    assert.deepEqual(errors, []);
    assert.equal(paid.length, 71);
    assert.equal(freeT3.length, 12);
    paid.forEach((p, i) => {
      assert.equal(p.id, 'tcf-t3-phrase-' + String(13 + i).padStart(3, '0'));
      assert.ok(['B2', 'C1', 'C2'].includes(p.level) && ['formal', 'neutral', 'both'].includes(p.register!) && p.example && p.category, p.id);
    });
    assert.equal(new Set(paid.map((p) => p.fr)).size, paid.length, 'no repeated French');
    const other = new Set(content.phrase.filter((p) => !(p.task === 3 && p.access === 'premium')).map((p) => p.fr.toLowerCase()));
    for (const p of paid) assert.ok(!other.has(p.fr.toLowerCase()), p.id + ' repeats a free Tâche 3 or a Tâche 2 entry');
  });

  test('the structure categories come first, and the three structures the owner named are all there', () => {
    const cats = [...new Set(paid.map((p) => p.category))];
    assert.deepEqual(cats.slice(0, 3), ['Subjunctive', 'Gérondif and participle phrases', 'Conditional']);
    assert.equal(cats.filter((c) => c.startsWith('Topic: ')).length, 7);
    const all = paid.map((p) => p.fr).join(' | ');
    for (const x of ['indispensable que', 'Bien que', 'à condition que', 'Je doute que', 'sans que', 'Tout en', 'Il faudrait', 'permettrait de', 'Si les cours étaient', 'Si l\'on avait', 'Quand bien même', 'ait anticipé']) assert.ok(all.includes(x), x);
  });

  test('the preview is the first six paid entries, in file order', () => {
    assert.deepEqual(shown.map((p) => p.id), ['tcf-t3-phrase-013', 'tcf-t3-phrase-014', 'tcf-t3-phrase-015', 'tcf-t3-phrase-016', 'tcf-t3-phrase-017', 'tcf-t3-phrase-018']);
  });

  test('a granted visitor sees every paid Tâche 3 entry, grouped by category, with a Listen button each', async () => {
    const out = await html(granted(TCF_ALL));
    for (const p of paid) assert.ok(out.includes(p.fr) && out.includes(p.en) && out.includes(p.example!.fr) && out.includes(p.example!.en), p.id);
    for (const category of new Set(paid.map((p) => p.category))) assert.ok(out.includes('>' + category + '</h3>'), category);
    assert.equal((out.match(/data-testid="tcf-phrase"/g) ?? []).length, paid.length);
    assert.equal((out.match(/>Listen</g) ?? []).length, paid.length);
    assert.ok(out.includes('Structures, arguments and topics') && !out.includes('lesson-locked') && !out.includes('Sign in with Google'));
    for (const p of paid.filter((x) => x.note)) assert.ok(out.includes(p.note!), p.id + ' note');
  });

  test('a granted visitor sees no Tâche 2 entry here', async () => {
    const out = await html(granted(TCF_ALL));
    for (const p of content.phrase.filter((x) => x.task === 2 && x.access === 'premium').slice(0, 20)) assert.ok(!out.includes(p.fr), p.id);
  });

  for (const [status, panel] of NOT_FREE) {
    test('a ' + status + ' visitor sees six faded entries, then the panel, and nothing else', async () => {
      const out = await html({ status, offer, nowMs: before });
      assert.equal((out.match(/data-testid="tcf-phrase"/g) ?? []).length, TCF_PREVIEW.phrases);
      for (const p of shown) assert.ok(out.includes(p.fr) && out.includes(p.en), p.id);
      for (const p of hidden) assert.ok(!out.includes(p.en) && !(p.example && out.includes(p.example.fr)) && !out.includes('>' + p.category + '</h3>'), p.id);
      assert.ok(out.indexOf('from-background via-background/70') > 0 && out.indexOf('from-background') < out.indexOf('lesson-locked'));
      assert.ok(out.indexOf('lesson-locked') < out.indexOf(panel), panel);
      assert.ok(out.includes('next=%2Ftcf%2Fspeaking%2Ftache-3%2Fphrasebook') || status === 'unpaid', 'sign-in comes back to this page');
    });
  }

  test("when access can't be checked, no paid entry and no paywall", async () => {
    const out = await html({ status: 'unknown' });
    assert.ok(out.includes('ACCESS-UNKNOWN') && !out.includes('tcf-phrase') && !out.includes('Unlock'));
  });
});

describe('what each visitor is given on the paid Tâche 3 templates', () => {
  const { content } = parseTcf('content/tcf');
  const paid = content.template.filter((t) => t.task === 3 && t.access === 'premium');
  const freeT3 = content.template.filter((t) => t.task === 3 && t.access === 'free');
  const html = async (r: Result) => {
    const mod = loadTsx<{ PaidTemplates: (p: { path: string; task?: 2 | 3 }) => Promise<ReactElement> }>('components/tcf/paid-templates.tsx', stubs({ r }));
    return text(renderToStaticMarkup(await mod.PaidTemplates({ path: '/tcf/speaking/tache-3/templates', task: 3 })));
  };

  test('there are six paid templates after the free one, each with a formal and a neutral version, English for every choice and a level', () => {
    assert.equal(freeT3.length, 1);
    assert.equal(paid.length, 6);
    assert.deepEqual(paid.map((t) => t.id), ['tcf-t3-template-002', 'tcf-t3-template-003', 'tcf-t3-template-004', 'tcf-t3-template-005', 'tcf-t3-template-006', 'tcf-t3-template-007']);
    for (const t of paid) assert.ok(t.frames.length === 2 && t.frames[0].label === 'Formal' && t.frames[1].label === 'Neutral' && t.frames.every((f) => f.optionsEn) && ['B2', 'C1', 'C2'].includes(t.level), t.id);
  });

  test('every combination of every frame fills every gap, in French and in English', () => {
    const product = (lists: string[][]): number[][] => lists.reduce<number[][]>((acc, list) => acc.flatMap((p) => list.map((_, i) => [...p, i])), [[]]);
    let n = 0;
    for (const t of paid) for (const f of t.frames) for (const pick of product(f.options)) {
      const fr = f.text.replace(/\{(\d+)\}/g, (_, g) => f.options[g - 1][pick[g - 1]]);
      const en = f.en.replace(/\{(\d+)\}/g, (_, g) => f.optionsEn![g - 1][pick[g - 1]]);
      assert.ok(!/[{}]/.test(fr + en) && !/\b(de|que|je|le|la|ce) [aeiouyéèêh]/i.test(fr) && !/\b(de|à) (le|les)\b/.test(fr) && !/\bsi (il|ils)\b/.test(fr) && !/\bque (on|il|elle)\b/.test(fr), t.id + ': ' + fr);
      n++;
    }
    assert.equal(n, 294);
  });

  test('a granted visitor sees every paid template, with its title, level, labels and every choice', async () => {
    const out = await html(granted(TCF_ALL));
    assert.equal((out.match(/data-testid="tcf-template"/g) ?? []).length, paid.length);
    for (const t of paid) {
      assert.ok(out.includes('>' + t.title + '</h2>') && out.includes('>' + t.level + '</span>'), t.id);
      for (const f of t.frames) {
        assert.ok(out.includes(f.label), t.id + ' ' + f.label);
        for (const option of f.options.flat()) assert.ok(out.includes(option), t.id + ': ' + option);
      }
    }
    assert.ok(out.includes('Listen') && !out.includes('lesson-locked') && !out.includes('Sign in with Google'));
  });

  for (const [status, panel] of NOT_FREE) {
    test('a ' + status + ' visitor sees no paid template, only the panel', async () => {
      const out = await html({ status, offer, nowMs: before });
      assert.ok(out.includes(panel) && out.indexOf('lesson-locked') < out.indexOf(panel));
      assert.ok(!out.includes('tcf-template') && out.includes('formal and a neutral version'));
      for (const t of paid) {
        assert.ok(!out.includes(t.title), t.id);
        for (const f of t.frames) assert.ok(!out.includes(f.text) && !out.includes(f.en) && f.options.flat().every((o) => !out.includes(o)), t.id);
      }
    });
  }

  test("when access can't be checked, no paid template and no paywall", async () => {
    const out = await html({ status: 'unknown' });
    assert.ok(out.includes('ACCESS-UNKNOWN') && !out.includes('tcf-template') && !out.includes('Unlock'));
  });
});

// ---- Tâche 3 (Prompt 177): the paid prompts, model answers and simulator questions ----

describe('the paid Tâche 3 prompts and model answers', () => {
  const { content, errors } = parseTcf('content/tcf');
  const prompts = content.prompt.filter((p) => p.access === 'premium');
  const models = content.dialogue.filter((d) => d.task === 3 && d.access === 'premium');
  const b = (s: string) => s.replace(/\*\*/g, '');

  test('eleven paid prompts, each with a model answer that starts with the prompt and has the follow-up in the right place', async () => {
    assert.deepEqual(errors, []);
    const { countWords } = await import('../lib/word-count.ts');
    assert.deepEqual(prompts.map((p) => p.id), ['tcf-t3-prompt-002', 'tcf-t3-prompt-003', 'tcf-t3-prompt-004', 'tcf-t3-prompt-005', 'tcf-t3-prompt-006', 'tcf-t3-prompt-007', 'tcf-t3-prompt-008', 'tcf-t3-prompt-009', 'tcf-t3-prompt-010', 'tcf-t3-prompt-011', 'tcf-t3-prompt-012']);
    assert.equal(models.length, 11);
    for (const p of prompts) {
      const m = models.find((d) => d.ref === p.id)!;
      assert.ok(m, p.id + ' has a model');
      assert.equal(m.title, p.title);
      assert.equal(m.lines[0].s, 'examiner');
      assert.equal(m.lines[0].fr, p.prompt.fr, p.id + ' line 1 is the prompt');
      assert.equal(m.lines[0].en, p.prompt.en);
      const at = m.lines.findIndex((l, i) => i > 0 && l.s === 'examiner');
      assert.equal(m.lines[at].fr, p.followUp.fr, p.id + ' follow-up line');
      assert.equal(m.lines[at].en, p.followUp.en);
      assert.ok(m.lines.slice(1, at).every((l) => l.s === 'candidate') && m.lines.slice(at + 1).every((l) => l.s === 'candidate') && at === m.lines.length - 1 - m.lines.slice(at + 1).length);
      const mono = m.lines.slice(1, at).reduce((n, l) => n + countWords(b(l.fr)), 0);
      const answer = m.lines.slice(at + 1).reduce((n, l) => n + countWords(b(l.fr)), 0);
      assert.ok(mono >= 450 && mono <= 550, p.id + ' monologue ' + mono);
      assert.ok(answer >= 60 && answer <= 90, p.id + ' answer ' + answer);
      assert.ok(m.lines.every((l) => l.en.trim() && (l.s === 'candidate' || !/\*\*/.test(l.fr))), p.id + ': English for every line, no bold on the examiner');
      assert.ok(m.lines.slice(1, at).filter((l) => /\*\*/.test(l.fr)).length >= 12, p.id + ' key moves in bold');
    }
  });

  test('nothing the owner ruled out is in the French of the models', () => {
    const french = models.flatMap((d) => d.lines.map((l) => b(l.fr))).join('\n');
    for (const bad of ['en résulte que [^.]* s\'en ', 'qu\'on anticipe', 'tout en [a-zé]+ant, il (faut|convient)', 'l\'imparfait du subjonctif']) assert.ok(!new RegExp(bad).test(french), bad);
  });
});

describe('what each visitor is given on a paid Tâche 3 model answer', () => {
  const { content } = parseTcf('content/tcf');
  const paid = content.dialogue.filter((d) => d.task === 3 && d.access === 'premium');
  const html = async (d: (typeof paid)[number], r: Result) => {
    const mod = loadTsx<{ PaidDialogue: (p: { id: string; slug: string; path: string; task?: 2 | 3 }) => Promise<ReactElement> }>('components/tcf/paid-dialogue.tsx', stubs({ r }));
    return text(renderToStaticMarkup(await mod.PaidDialogue({ id: d.id, slug: d.slug, path: '/tcf/speaking/tache-3/dialogues/' + d.slug, task: 3 })));
  };

  test('a granted visitor sees every line of every model, in French and English, with Examiner and Candidate labels', async () => {
    for (const d of paid) {
      const out = await html(d, granted(TCF_ALL));
      const flat = strip(out);
      assert.equal((out.match(/<li /g) ?? []).length, d.lines.length, d.id);
      d.lines.forEach((l, i) => assert.ok(flat.includes(plain(l.fr)) && flat.includes(l.en), d.id + ' line ' + (i + 1)));
      assert.ok(out.includes('>Examiner<') && out.includes('Candidate (you)') && out.includes('Play'), d.id);
      assert.ok(!out.includes('lesson-locked') && !out.includes('Sign in with Google'), d.id);
    }
  });

  for (const [status, panel] of NOT_FREE) {
    test('a ' + status + ' visitor sees the first four lines faded, then the panel, and nothing else', async () => {
      for (const d of paid) {
        const out = await html(d, { status, offer, nowMs: before });
        const flat = strip(out);
        assert.equal((out.match(/<li /g) ?? []).length, TCF_PREVIEW.dialogueLines, d.id);
        d.lines.slice(0, 4).forEach((l) => assert.ok(flat.includes(plain(l.fr)) && flat.includes(l.en), d.id));
        d.lines.slice(4).forEach((l, i) => assert.ok(!flat.includes(plain(l.fr)) && !flat.includes(l.en), d.id + ' line ' + (i + 5)));
        assert.ok(out.indexOf('from-background via-background/70') > 0 && out.indexOf('from-background') < out.indexOf('lesson-locked'), d.id);
        assert.ok(out.indexOf('lesson-locked') < out.indexOf(panel), d.id + ' ' + panel);
      }
    });
  }

  test("when access can't be checked, no line and no paywall", async () => {
    const out = await html(paid[0], { status: 'unknown' });
    assert.ok(out.includes('ACCESS-UNKNOWN') && !out.includes('<li ') && !out.includes('Unlock'));
  });
});

describe('what each visitor is given on the Tâche 3 simulator questions', () => {
  const { content } = parseTcf('content/tcf');
  const paid = content.prompt.filter((p) => p.access === 'premium');
  const promptStubs = (r: Result) => ({
    ...stubs({ r }),
    '@/components/tcf/simulator-t3': {
      SimulatorTask3: (p: { prompt: { id: string; title: string; prompt: { fr: string; en: string }; followUp: { fr: string; en: string } }; titles?: Record<string, string>; free?: boolean }) =>
        createElement('section', { 'data-prompt': p.prompt.id, 'data-free': String(!!p.free), 'data-titles': Object.keys(p.titles ?? {}).length }, [p.prompt.title, p.prompt.prompt.fr, p.prompt.followUp.fr].join(' | ')),
    },
    '@/components/tcf/run-results': { picked: () => '', ring: '' },
  });
  type Item = { id: string; title: string; node: ReactElement };
  const paidPrompts = async (r: Result) => {
    const mod = loadTsx<{ PaidPrompts: (p: { path: string; checklist: { id: string; text: string }[]; titles: Record<string, string> }) => Promise<ReactElement<{ items: Item[]; kind?: string }>> }>('components/tcf/paid-prompts.tsx', promptStubs(r));
    return mod.PaidPrompts({ path: '/tcf/speaking/tache-3/simulator', checklist: [], titles: Object.fromEntries(content.prompt.map((p) => [p.id, p.title])) });
  };

  test('a granted visitor can open every prompt: its question, its follow-up and a link to its model', async () => {
    const out = await paidPrompts(granted(TCF_ALL));
    assert.equal(out.props.kind, 'question');
    assert.deepEqual(out.props.items.map((i) => i.id), paid.map((p) => p.id));
    for (const p of paid) {
      const item = out.props.items.find((i) => i.id === p.id)!;
      const html = text(renderToStaticMarkup(item.node));
      assert.ok(html.includes(p.prompt.fr) && html.includes(p.followUp.fr) && html.includes('data-free="false"'), p.id);
      const model = content.dialogue.find((d) => d.ref === p.id)!;
      assert.ok(html.includes('href="/tcf/speaking/tache-3/dialogues/' + model.slug + '"'), p.id + ' links to its model');
      assert.ok(html.includes('data-titles="' + content.prompt.length + '"'), 'every run knows every public title');
    }
  });

  test('the picker lists every question and a Random question button, and shows no run until one is chosen', () => {
    const picker = loadTsx<{ ScenarioPicker: FunctionComponent<{ items: { id: string; title: string; node: ReactElement }[]; kind?: string }> }>('components/tcf/scenario-picker.tsx', { '@/components/tcf/run-results': { picked: () => '', ring: '' } });
    const out = text(renderToStaticMarkup(createElement(picker.ScenarioPicker, { kind: 'question', items: paid.map((p) => ({ id: p.id, title: p.title, node: createElement('p', null, p.prompt.fr) })) })));
    assert.ok(out.includes('Random question') && out.includes('More questions') && out.includes('Nothing chosen yet') && out.includes('tcf-prompt-picker'));
    assert.ok(!out.includes('Random scenario') && !out.includes('scenario'));
    for (const p of paid) assert.ok(out.includes(p.title) && !out.includes(p.prompt.fr), p.id);
    assert.equal((out.match(/aria-pressed="false"/g) ?? []).length, paid.length);
  });

  test('a saved run records the prompt id and the task', () => {
    const src = fs.readFileSync('components/tcf/simulator-t3.tsx', 'utf8');
    assert.ok(/task: 3, scenario: prompt\.id/.test(src) && /initTimer\(3\)/.test(src) && /saveLastScenario\(prompt\.id\)/.test(src));
  });

  for (const [status, panel] of NOT_FREE) {
    test('a ' + status + ' visitor sees the eleven English titles marked locked, then the panel, and nothing else of a question', async () => {
      const html = text(renderToStaticMarkup(await paidPrompts({ status, offer, nowMs: before })));
      for (const p of paid) {
        assert.ok(html.includes(p.title), p.id + ' title');
        for (const x of [p.prompt.fr, p.prompt.en, p.followUp.fr, p.followUp.en]) assert.ok(!html.includes(x), p.id + ': ' + x);
      }
      assert.equal((html.match(/>Locked</g) ?? []).length, 11);
      assert.ok(html.includes('More questions') && html.includes('Full access adds 11 more questions'));
      assert.ok(!html.includes('tcf-prompt-picker') && !html.includes('Random question') && !html.includes('data-prompt'));
      assert.ok(html.indexOf('lesson-locked') < html.indexOf(panel), panel);
      assert.ok(html.indexOf(paid[5].title) < html.indexOf('lesson-locked'), 'the titles come before the panel');
    });
  }

  test("when access can't be checked, no title, no question and no paywall", async () => {
    const out = text(renderToStaticMarkup(await paidPrompts({ status: 'unknown' })));
    assert.ok(out.includes('ACCESS-UNKNOWN') && !out.includes('Locked') && !out.includes('Unlock') && !out.includes(paid[0].title));
  });
});

describe('the 20-day plan', () => {
  const { content, errors } = parseTcf('content/tcf');
  const days = content.plan;
  const steps = (d: (typeof days)[number]) => d.tasks.map((t) => parseStep(t));
  const hrefs = days.flatMap((d) => steps(d).flatMap((s) => (s?.parts ?? []).flatMap((p) => (typeof p === 'string' ? [] : [p.href]))));
  const tools = new Set(['/tcf/speaking', ...tcfPaths()]);
  const lessonExists = (h: string) => { const m = /^\/lessons\/([a-c][12])\/([a-z0-9-]+)$/.exec(h); return !!m && fs.existsSync('content/lessons/' + m[1] + '/' + m[2] + '.mdx'); };
  const html = async (r: Result) => {
    const mod = loadTsx<{ PaidPlan: (p: { path: string }) => Promise<ReactElement> }>('components/tcf/paid-plan.tsx', stubs({ r }));
    return text(renderToStaticMarkup(await mod.PaidPlan({ path: '/tcf/speaking/plan' })));
  };

  test('twenty premium days, in four phases of five, each with two to four steps that have a time', () => {
    assert.deepEqual(errors, []);
    assert.deepEqual(days.map((d) => d.day), Array.from({ length: TCF_PLAN_DAYS }, (_, i) => i + 1));
    assert.ok(days.every((d) => d.access === 'premium'));
    for (const d of days) {
      assert.ok(d.tasks.length >= 2 && d.tasks.length <= 4, 'day ' + d.day + ' has ' + d.tasks.length + ' steps');
      assert.ok(steps(d).every((s) => s && s.minutes > 0), 'day ' + d.day + ' has a step without a time');
    }
  });

  test('days 1 to 19 take 45 to 60 minutes; day 20 is light', () => {
    const total = (d: (typeof days)[number]) => steps(d).reduce((n, s) => n + (s?.minutes ?? 0), 0);
    for (const d of days.slice(0, 19)) assert.ok(total(d) >= 45 && total(d) <= 60, 'day ' + d.day + ': ' + total(d));
    assert.ok(total(days[19]) <= 30 && /rest/i.test(days[19].tasks.join(' ')), 'day 20');
  });

  test('every step but the Tâche 1 one names a tool with a link that exists on the site', () => {
    const noLink = days.flatMap((d) => d.tasks.map((t, i) => ({ d: d.day, i, t, has: (parseStep(t)?.parts ?? []).some((p) => typeof p !== 'string') }))).filter((x) => !x.has);
    assert.deepEqual(noLink.map((x) => x.d + '.' + (x.i + 1)), ['2.1', '2.2'], 'only the two Tâche 1 steps on day 2 have no link');
    for (const h of hrefs) assert.ok(tools.has(h) || lessonExists(h), h + ' is not a page of the site');
    for (const must of ['/tcf/speaking/tache-2/phrasebook', '/tcf/speaking/tache-2/templates', '/tcf/speaking/tache-2/dialogues', '/tcf/speaking/tache-2/simulator', '/tcf/speaking/tache-3/phrasebook', '/tcf/speaking/tache-3/templates', '/tcf/speaking/tache-3/dialogues', '/tcf/speaking/tache-3/simulator']) assert.ok(hrefs.includes(must), must);
    assert.ok(tcfPaths().includes('/tcf/speaking/plan'));
  });

  test('nothing from the dropped features and no promised outcome', () => {
    const all = days.flatMap((d) => [d.title, ...d.tasks]).join(' ');
    for (const bad of [/flashcard/i, /custom phrase/i, /backup/i, /export/i, /\bJSON\b/, /\bAI\b/, /dictation/i, /transcript/i, /exam[- ]ready/i, /guarantee/i, /\bofficial/i, /certified/i, /\d+\s*\/\s*20/, /C1 (jump|level)/i, /\bscore of\b/i]) assert.ok(!bad.test(all), String(bad));
    assert.ok(!/—/.test(all), 'no em dash');
  });

  test('a granted visitor sees all twenty days, in four phases, each with a checkbox, its steps and its links', async () => {
    const out = await html(granted(TCF_ALL));
    const flat = strip(out);
    assert.equal((out.match(/data-testid="tcf-plan-day"/g) ?? []).length, TCF_PLAN_DAYS);
    assert.equal((out.match(/type="checkbox"/g) ?? []).length, TCF_PLAN_DAYS);
    assert.equal((out.match(/id="phase-\d"/g) ?? []).length, 4);
    assert.ok(flat.includes('0 of 20 days done') && out.includes('Clear ticks'));
    for (const d of days) {
      assert.ok(flat.includes('Day ' + d.day + ': ' + d.title), 'day ' + d.day);
      for (const s of steps(d)) for (const p of s!.parts) assert.ok(typeof p === 'string' ? flat.includes(p.trim()) : out.includes('href="' + p.href + '"') && flat.includes(p.text), 'day ' + d.day + ' ' + (typeof p === 'string' ? p : p.text));
    }
    assert.ok(!out.includes('lesson-locked') && !out.includes('Sign in with Google') && !out.includes('Unlock'));
  });

  for (const [status, panel] of NOT_FREE) {
    test('a ' + status + ' visitor sees days 1 to 3 in full, faded, then the panel, and nothing of days 4 to 20', async () => {
      const out = await html({ status, offer, nowMs: before });
      const flat = strip(out);
      assert.equal((out.match(/data-testid="tcf-plan-day"/g) ?? []).length, TCF_PREVIEW.planDays);
      assert.equal((out.match(/id="phase-\d"/g) ?? []).length, 1, 'only the first phase title');
      for (const d of days.filter((x) => x.day <= TCF_PREVIEW.planDays)) assert.ok(flat.includes('Day ' + d.day + ': ' + d.title) && steps(d).every((s) => s!.parts.every((p) => typeof p === 'string' ? flat.includes(p.trim()) : flat.includes(p.text))), 'day ' + d.day);
      for (const d of days.filter((x) => x.day > TCF_PREVIEW.planDays)) assert.ok(!flat.includes(d.title) && !d.tasks.some((t) => flat.includes((parseStep(t)?.parts.find((p) => typeof p === 'string') as string).trim())), 'day ' + d.day);
      assert.ok(flat.includes('0 of 20 days done'));
      assert.ok(out.indexOf('from-background via-background/70') > 0 && out.indexOf('from-background') < out.indexOf('lesson-locked'));
      assert.ok(out.indexOf('lesson-locked') < out.indexOf(panel), panel);
    });
  }

  test("when access can't be checked, no day and no paywall", async () => {
    const out = await html({ status: 'unknown' });
    assert.ok(out.includes('ACCESS-UNKNOWN') && !out.includes('tcf-plan') && !out.includes('Unlock'));
  });
});

describe('ticked plan days in this browser', () => {
  type Store = { planDaysOf: (raw: string) => number[]; setPlanDay: (d: number, on: boolean) => boolean; clearPlanDays: () => boolean; saveLastScenario: (id: string) => boolean; readRaw: () => string };
  const g = globalThis as unknown as { window?: unknown };
  const fake = (broken = false) => {
    const data = new Map<string, string>();
    g.window = { addEventListener() {}, removeEventListener() {}, localStorage: { getItem: (k: string) => { if (broken) throw new Error('blocked'); return data.get(k) ?? null; }, setItem: (k: string, v: string) => { if (broken) throw new Error('full'); data.set(k, v); } } };
  };
  const load = () => loadTsx<Store>('components/tcf/simulator-storage.ts');

  test('ticks are saved under fp-tcf-v1, sorted, and clearing keeps the rest of the key', () => {
    fake();
    const s = load();
    s.saveLastScenario('tcf-t2-scenario-001');
    assert.ok(s.setPlanDay(5, true) && s.setPlanDay(2, true) && s.setPlanDay(5, true));
    assert.deepEqual(s.planDaysOf(s.readRaw()), [2, 5]);
    s.setPlanDay(2, false);
    assert.deepEqual(s.planDaysOf(s.readRaw()), [5]);
    s.clearPlanDays();
    assert.deepEqual(s.planDaysOf(s.readRaw()), []);
    assert.equal(JSON.parse(s.readRaw()).lastScenario, 'tcf-t2-scenario-001');
    assert.deepEqual(s.planDaysOf('{"planDays":[0,3,3,21,"x",4.5,1]}'), [1, 3]);
    assert.deepEqual(s.planDaysOf('not json'), []);
  });

  test('blocked storage never throws', () => {
    fake(true);
    const s = load();
    assert.equal(s.setPlanDay(1, true), false);
    assert.equal(s.clearPlanDays(), false);
    assert.deepEqual(s.planDaysOf(s.readRaw()), []);
    delete g.window;
  });
});
