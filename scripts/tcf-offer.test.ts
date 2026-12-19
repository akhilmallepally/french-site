// The paid Tâche 2 phrasebook, templates and model dialogues (npm run test:sections): the TCF sign-in panel and paywall before and
// after the price switch, the other sign-in panels unchanged, and what each kind of visitor is given.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { createElement, type FunctionComponent, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { parseTcf, TCF_ALL, TCF_PREVIEW } from "../lib/tcf.ts";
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
      assert.ok(html.includes("The housing topics are free. Signing in with Google lets you unlock the full TCF preparation, and you'll come straight back here."), html);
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
    assert.deepEqual(cats.slice(0, 3), ['Subjunctive', 'Gerund (gérondif)', 'Conditional']);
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
