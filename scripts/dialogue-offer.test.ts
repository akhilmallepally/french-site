// What a visitor is offered about dialogues (npm run test:sections): the menus and pricing bullets
// with and without any dialogue, and the paid dialogue paywall and sign-in panel before and after the
// price switch.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { createElement, type FunctionComponent } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { hasDialogues, isUnknownPath, type KnownPaths } from "../lib/known-paths.ts";
import { introductoryFeatures, paidFeatures } from "../lib/plan-features.ts";
import { loadTsx } from "./render-tsx.ts";

const known = (dialogues: Record<string, string[]>): KnownPaths => ({ levels: ["a1"], lessons: {}, readings: {}, mistakes: [], dialogues, verbs: [] });

describe("dialogues appear only once one exists", () => {
  const nav = loadTsx<{ SiteNav: FunctionComponent<{ dialogues: boolean }> }>("components/site-nav.tsx", { "@/components/auth-button": () => null, "next/navigation": { usePathname: () => "/" } });
  const links = (dialogues: boolean) => renderToStaticMarkup(createElement(nav.SiteNav, { dialogues })).match(/href="\/dialogues"/g)?.length ?? 0;

  test("both menus link to them only then", () => {
    assert.equal(links(false), 0);
    assert.equal(links(true), 2);
  });

  test("so do the two pricing bullets", () => {
    const all = (on: boolean) => [...introductoryFeatures(on), ...paidFeatures(on)].filter((f) => /dialogue/i.test(f));
    assert.deepEqual(all(false), []);
    assert.deepEqual(all(true), ["Free dialogues at every level", "Listening dialogues at every level, A1 to C2"]);
  });

  test("with none, every /dialogues path is a 404", () => {
    const none = known({ a1: [] });
    const one = known({ a1: ["x"] });
    assert.equal(hasDialogues(none), false);
    assert.equal(hasDialogues(one), true);
    for (const p of ["/dialogues", "/dialogues/", "/dialogues/a1", "/dialogues/a1/x"]) {
      assert.equal(isUnknownPath(p, none), true, p);
      assert.equal(isUnknownPath(p, one), false, p);
    }
  });
});

describe("the paywall on a paid dialogue", () => {
  type Panel = { PaywallPanel: FunctionComponent<{ offer: object; nowMs: number; summary?: string; heading?: string }>; DIALOGUE_PAYWALL_SUMMARY: string; DIALOGUE_PAYWALL_HEADING: string };
  const panel = loadTsx<Panel>("components/paywall-panel.tsx", { "@/components/checkout-button": { CheckoutButton: (p: { children?: unknown; label?: string }) => createElement("button", null, (p.label ?? p.children) as string) } });
  const ends = "2026-12-31T16:59:00.000Z";
  const offer = { state: "founder", chargeCents: 800, currency: "USD", founderCents: 800, founderCap: 100, spotsLeft: 50, founderEndsAt: ends, yearlyCents: 1200, yearly: { chargeCents: 1200, currency: "USD" } };
  const text = (html: string) => html.replace(/<!-- -->/g, "").replace(/&#x27;/g, "'");
  const render = (nowMs: number, summary?: string, heading?: string) => text(renderToStaticMarkup(createElement(panel.PaywallPanel, { offer, nowMs, summary, heading })));
  const sentence = "This dialogue is included in full access, with every paid lesson, reading text and dialogue from A1 to C2.";

  for (const [when, nowMs, shown, gone] of [
    ["before the switch", Date.parse(ends) - 60_000, ["Founder Lifetime Access", "$8"], ["Yearly Access"]],
    ["after the switch", Date.parse(ends) + 60_000, ["Yearly Access", "$12"], ["Founder Lifetime Access"]],
  ] as const) {
    test(when, () => {
      const html = render(nowMs, panel.DIALOGUE_PAYWALL_SUMMARY, panel.DIALOGUE_PAYWALL_HEADING);
      assert.match(html, /<h2[^>]*>Hear the rest of this dialogue<\/h2>/);
      assert.ok(html.includes(sentence), html);
      assert.ok(!html.includes("B1 to C2"), "no B1 to C2 sentence");
      assert.ok(!/lifetime|yearly/i.test(panel.DIALOGUE_PAYWALL_SUMMARY));
      assert.ok(html.includes("<button"), "the buy button stays");
      for (const t of shown) assert.ok(html.includes(t), t);
      for (const t of gone) assert.ok(!html.includes(t), t);
    });
  }

  test("lesson and reading paywalls keep their B1 to C2 wording", () => {
    for (const nowMs of [Date.parse(ends) - 60_000, Date.parse(ends) + 60_000]) {
      assert.ok(render(nowMs).includes("B1 to C2"));
      assert.ok(!render(nowMs).includes("Hear the rest of this dialogue"));
    }
  });

  type SignIn = { SignInPanel: FunctionComponent<{ next: string; offer: object; nowMs: number; dialogue?: boolean }> };
  const signIn = loadTsx<SignIn>("components/sign-in-panel.tsx", { "@/components/checkout-button": { CheckoutButton: () => null } });
  const panelFor = (nowMs: number, dialogue: boolean) => text(renderToStaticMarkup(createElement(signIn.SignInPanel, { next: "/dialogues/a1/x", offer, nowMs, dialogue })));
  const words =
    "Free dialogues are open to everyone. Signing in with Google lets you unlock every dialogue, lesson and reading text, and you'll come straight back here.";

  for (const [when, nowMs, price, gone] of [
    ["before the switch", Date.parse(ends) - 60_000, "$8 founding price until 31 December", "Yearly access"],
    ["after the switch", Date.parse(ends) + 60_000, "Yearly access: $12 a year", "founding price"],
  ] as const) {
    test(`the sign-in panel ${when}`, () => {
      const html = panelFor(nowMs, true);
      assert.match(html, /<h2[^>]*>Sign in with Google to listen to this dialogue<\/h2>/);
      assert.ok(html.includes(words), html);
      assert.ok(html.includes(price), html);
      assert.ok(!html.includes(gone), gone);
      assert.ok(!html.includes("B1"), "no B1 to C2 wording");
      const lesson = panelFor(nowMs, false);
      assert.ok(lesson.includes("Sign in with Google to read this lesson") && lesson.includes("B1–C2"), "lessons keep their wording");
    });
  }
});
