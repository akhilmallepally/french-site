// The paid Tâche 2 phrasebook (npm run test:sections): the TCF sign-in panel and paywall before and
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
    "@/components/listen": { ListenButton: () => createElement("button", null, "Listen") },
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
