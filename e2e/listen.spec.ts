// Listen buttons (Prompt 96) in a real browser, part of npm run test:progress-e2e. The device's
// speechSynthesis is replaced by a stub that records what would be spoken (text, language, rate,
// voice) and "speaks" each utterance in __speakMs; the test fires voiceschanged itself, so it can
// measure the page before and after the buttons appear (no layout shift). Covers a lesson, a free
// reading text and /review (signed in as the TEST account, rows deleted at the start and the end),
// at 320 px, 375 px and desktop.
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { paragraphChunks, itemChunks } from "../lib/speech.ts";
import { doFullRun, signIn, type testClient } from "./helpers.ts";

const LESSON = "/lessons/a1/etre-present";
const PRONUNCIATION_LESSON = "/lessons/a1/alphabet-and-accents";
const READING = "/reading/a1/peux-tu-garder-pacha";
const REVIEW_LESSON = "/lessons/a1/alphabet-and-accents";
const TABLES = ["review_cards", "lesson_progress", "writing_task_progress"];
const SIZES = [
  { name: "320 px", width: 320, height: 700 },
  { name: "375 px", width: 375, height: 760 },
  { name: "desktop", width: 1280, height: 900 },
];

type Spoken = { text: string; lang: string; rate: number; voice: string | null };

/** Replaces speechSynthesis before any page script runs. Voices arrive when the test calls __voices(). */
function stubSpeech(opts: { french: boolean }) {
  const w = window as unknown as Record<string, unknown>;
  const spoken: Spoken[] = [];
  const listeners: Array<(e: Event) => void> = [];
  let voices: object[] = [];
  let queue: Array<{ onend: ((e: object) => void) | null; onerror: ((e: object) => void) | null }> = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  w.__spoken = spoken;
  w.__cancels = 0;
  w.__speakMs = 60;
  class Utterance {
    text: string;
    lang = "";
    rate = 1;
    voice: { name: string } | null = null;
    onend: ((e: object) => void) | null = null;
    onerror: ((e: object) => void) | null = null;
    constructor(text: string) {
      this.text = text;
    }
  }
  let busy = false; // like a real queue: one utterance at a time
  const next = () => {
    if (busy || !queue[0]) return;
    busy = true;
    timer = setTimeout(() => {
      busy = false;
      queue.shift()!.onend?.({});
      next();
    }, w.__speakMs as number);
  };
  const synth = {
    speaking: false,
    pending: false,
    paused: false,
    getVoices: () => voices,
    addEventListener: (type: string, f: (e: Event) => void) => type === "voiceschanged" && listeners.push(f),
    removeEventListener: () => {},
    speak(u: Utterance) {
      spoken.push({ text: u.text, lang: u.lang, rate: u.rate, voice: u.voice?.name ?? null });
      queue.push(u);
      next();
    },
    cancel() {
      const q = queue;
      queue = [];
      clearTimeout(timer);
      busy = false;
      w.__cancels = (w.__cancels as number) + 1;
      q.forEach((u) => u.onerror?.({ error: "canceled" }));
    },
    pause() {},
    resume() {},
  };
  Object.defineProperty(window, "speechSynthesis", { value: synth, configurable: true });
  Object.defineProperty(window, "SpeechSynthesisUtterance", { value: Utterance, configurable: true, writable: true });
  w.__voices = () => {
    voices = [{ name: "Test English", lang: "en-US", localService: true, default: true }];
    if (opts.french) voices.push({ name: "Test français (Canada)", lang: "fr-CA", localService: true, default: false }, { name: "Test français", lang: "fr-FR", localService: true, default: false });
    listeners.forEach((f) => f(new Event("voiceschanged")));
  };
}

async function newPage(browser: Browser, french: boolean, size = SIZES[2]): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ viewport: { width: size.width, height: size.height } });
  await context.addInitScript(stubSpeech, { french });
  return { context, page: await context.newPage() };
}

const spoken = (page: Page) => page.evaluate(() => (window as unknown as { __spoken: Spoken[] }).__spoken.slice());
const clearSpoken = (page: Page) => page.evaluate(() => ((window as unknown as { __spoken: Spoken[] }).__spoken.length = 0));
const setSpeakMs = (page: Page, ms: number) => page.evaluate((n) => ((window as unknown as { __speakMs: number }).__speakMs = n), ms);
const fireVoices = (page: Page) => page.evaluate(() => (window as unknown as { __voices: () => void }).__voices());
const listen = (page: Page) => page.locator("[data-listen]");
const slow = (page: Page) => page.getByRole("switch");

/** Waits for hydration (the stub's listener is attached when the first Listen part subscribes). */
/**
 * The page has settled: React is attached, every streamed part is in place, the practice question (if
 * the page has one) is laid out, and the web fonts have loaded. Layout comparisons measure only after
 * this (Prompt 100): on a warm server, "one element hydrated" came while the practice question was
 * still being put in place (0 × 0), which failed the no-shift tests now and then.
 */
async function hydrated(page: Page) {
  await page.waitForFunction(() => {
    const el = document.querySelector("main button, main a");
    if (!el || !Object.keys(el).some((k) => k.startsWith("__react"))) return false;
    if (document.querySelector('div[hidden][id^="S:"]')) return false; // a streamed part not yet revealed
    const question = document.querySelector("#practice form p, #practice form button");
    if (document.querySelector("#practice") && (!question || question.getBoundingClientRect().height === 0)) return false;
    return document.fonts.status === "loaded";
  }, undefined, { timeout: 20_000 });
}

/** The boxes of the page's main blocks, to compare before and after the buttons appear. */
function boxes(page: Page, selector: string) {
  return page.$$eval(selector, (els) => els.map((e) => {
    const r = e.getBoundingClientRect();
    return [Math.round(r.x), Math.round(r.y + window.scrollY), Math.round(r.width), Math.round(r.height)].join(",");
  }));
}

/** No sideways scroll, every Listen target at least 40 × 40, and no button over its own text. */
async function checkLayout(page: Page, label: string) {
  const report = await page.evaluate(() => {
    const problems: string[] = [];
    if (document.documentElement.scrollWidth > document.documentElement.clientWidth + 1) problems.push(`page scrolls sideways (${document.documentElement.scrollWidth} > ${document.documentElement.clientWidth})`);
    for (const b of document.querySelectorAll<HTMLElement>("[data-listen], [role=switch]")) {
      const r = b.getBoundingClientRect();
      if (r.width < 40 || r.height < 40) problems.push(`target ${b.getAttribute("aria-label") ?? b.textContent} is ${r.width}×${r.height}`);
      // The text the button belongs to (a paragraph, an example line, a glossary row) never runs under it.
      const owner = b.closest("p, dl > div") ?? b.parentElement?.previousElementSibling;
      if (!owner || b.matches("[role=switch]")) continue;
      const walker = document.createTreeWalker(owner, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const range = document.createRange();
        range.selectNodeContents(n);
        for (const t of range.getClientRects()) {
          const overlap = t.right > r.left + 1 && t.left < r.right - 1 && t.bottom > r.top + 1 && t.top < r.bottom - 1;
          if (overlap && t.width > 0) problems.push(`"${(n.textContent ?? "").slice(0, 30)}" runs under ${b.getAttribute("aria-label")}`);
        }
      }
    }
    return problems;
  });
  expect(report, label).toEqual([]);
}

async function cleanUp(db: ReturnType<typeof testClient>["client"], userId: string) {
  for (const t of TABLES) await db.from(t).delete().eq("user_id", userId);
}

test.describe.serial("listen buttons", () => {
  test("a lesson: vocab and example icons speak French; Slow changes the rate everywhere and is remembered; one at a time", async ({ browser }) => {
    const { context, page } = await newPage(browser, true);
    await page.goto(LESSON);
    await hydrated(page);
    await expect(listen(page)).toHaveCount(0);
    await fireVoices(page);
    const vocab = page.locator("table").first();
    await expect(vocab.locator("[data-listen]").first()).toBeVisible();
    await expect(page.getByRole("switch", { name: "Slow" }).first()).toHaveAttribute("aria-checked", "false");

    // A vocab row: its French, in French, with the fr-FR voice, at normal speed.
    const row = vocab.locator("tbody tr").nth(1);
    const fr = (await row.locator("td").first().textContent())!;
    await row.getByRole("button", { name: "Listen" }).click();
    await expect.poll(() => spoken(page)).toEqual(itemChunks(fr).map((c) => ({ text: c.text, lang: "fr-FR", rate: 1, voice: "Test français" })));
    await expect(row.locator("[data-listen]")).toHaveAttribute("data-listen", "idle");

    // An example: the icon at the end of its line.
    const example = page.locator('p[lang="fr"]', { hasText: "Je suis étudiante." }).locator("..");
    await clearSpoken(page);
    await example.getByRole("button", { name: "Listen" }).click();
    await expect.poll(() => spoken(page)).toEqual([{ text: "Je suis étudiante.", lang: "fr-FR", rate: 1, voice: "Test français" }]);

    // Slow: every switch on the page follows, every button slows down, and a reload keeps it.
    await page.getByRole("switch", { name: "Slow" }).first().click();
    for (const s of await slow(page).all()) await expect(s).toHaveAttribute("aria-checked", "true");
    await clearSpoken(page);
    await row.getByRole("button", { name: "Listen" }).click();
    await expect.poll(async () => (await spoken(page)).map((s) => s.rate)).toEqual(itemChunks(fr).map(() => 0.7));
    await clearSpoken(page);
    await example.getByRole("button", { name: "Listen" }).click();
    await expect.poll(async () => (await spoken(page)).map((s) => s.rate)).toEqual([0.7]);
    await page.reload();
    await hydrated(page);
    await fireVoices(page);
    await expect(page.getByRole("switch", { name: "Slow" }).first()).toHaveAttribute("aria-checked", "true");
    await clearSpoken(page);
    await page.locator("table").first().locator("tbody tr").nth(1).getByRole("button", { name: "Listen" }).click();
    await expect.poll(async () => (await spoken(page)).map((s) => s.rate)).toEqual(itemChunks(fr).map(() => 0.7));

    // One at a time: a second button stops the first, and a second tap stops it.
    await setSpeakMs(page, 10_000);
    const first = page.locator("table").first().locator("[data-listen]").first();
    const second = page.locator("table").first().locator("[data-listen]").nth(2);
    await first.click();
    await expect(first).toHaveAttribute("data-listen", "playing");
    await expect(first).toHaveAccessibleName("Stop");
    await second.click();
    await expect(first).toHaveAttribute("data-listen", "idle");
    await expect(first).toHaveAccessibleName("Listen");
    await expect(second).toHaveAttribute("data-listen", "playing");
    await second.click();
    await expect(second).toHaveAttribute("data-listen", "idle");
    await expect(listen(page).and(page.locator('[data-listen="playing"]'))).toHaveCount(0);

    // Keyboard: Tab reaches a button and Enter plays it.
    await setSpeakMs(page, 60);
    await clearSpoken(page);
    await first.focus();
    await page.keyboard.press("Enter");
    await expect.poll(async () => (await spoken(page)).length).toBeGreaterThan(0);

    // The setting is shared with the reading pages.
    await page.goto(READING);
    await hydrated(page);
    await fireVoices(page);
    await expect(page.getByRole("switch", { name: "Lent" })).toHaveAttribute("aria-checked", "true");
    await page.getByRole("switch", { name: "Lent" }).click();
    await expect(page.getByRole("switch", { name: "Lent" })).toHaveAttribute("aria-checked", "false");
    await context.close();
  });

  test("a pronunciation lesson says it's a computer voice, once, by the first button", async ({ browser }) => {
    const { context, page } = await newPage(browser, true);
    await page.goto(PRONUNCIATION_LESSON);
    await hydrated(page);
    await expect(page.getByTestId("voice-note")).toHaveCount(1);
    await expect(page.getByTestId("voice-note")).toBeHidden();
    await fireVoices(page);
    await expect(page.getByTestId("voice-note")).toBeVisible();
    await expect(page.getByTestId("voice-note")).toHaveText("Computer voice, may not be perfect.");
    // It sits just above the first table, whose rows have the first buttons.
    const note = (await page.getByTestId("voice-note").boundingBox())!;
    const table = (await page.locator("table").first().boundingBox())!;
    expect(table.y - (note.y + note.height)).toBeLessThan(24);
    await page.goto(LESSON);
    await expect(page.getByTestId("voice-note")).toHaveCount(0);
    await context.close();
  });

  test("a reading text: Écouter le texte reads the paragraphs in order and stops; paragraph and glossary icons", async ({ browser }) => {
    const { context, page } = await newPage(browser, true);
    await page.goto(READING);
    await hydrated(page);
    await fireVoices(page);
    const paras = (await page.getByTestId("reading-text").locator("p").allTextContents()).map((t) => t.replace(/^§\d+/, ""));
    expect(paras.length).toBeGreaterThan(3);
    const all = page.getByRole("button", { name: "Écouter le texte" });
    await expect(all).toBeVisible();
    await all.click();
    await expect(page.getByRole("button", { name: "Arrêter", exact: true }).first()).toBeVisible();
    const expected = paragraphChunks(paras).map((c) => c.text);
    await expect.poll(async () => (await spoken(page)).map((s) => s.text), { timeout: 20_000 }).toEqual(expected);
    expect(new Set((await spoken(page)).map((s) => `${s.lang} ${s.voice} ${s.rate}`))).toEqual(new Set(["fr-FR Test français 1"]));
    await expect(all).toBeVisible({ timeout: 5_000 }); // back to "Écouter le texte" at the end

    // Stoppable: tap again during the first sentence, and nothing more is spoken.
    await setSpeakMs(page, 1_500);
    await clearSpoken(page);
    await all.click();
    await expect.poll(async () => (await spoken(page)).length).toBe(1);
    await page.getByRole("button", { name: "Arrêter", exact: true }).click();
    await expect(all).toBeVisible();
    await page.waitForTimeout(2_000);
    expect((await spoken(page)).map((s) => s.text)).toEqual([expected[0]]);

    // A paragraph's icon reads that paragraph; starting it stops nothing else that's playing.
    await setSpeakMs(page, 60);
    await clearSpoken(page);
    await page.getByRole("button", { name: "Écouter le paragraphe 2" }).click();
    await expect.poll(async () => (await spoken(page)).map((s) => s.text)).toEqual(paragraphChunks([paras[1]]).map((c) => c.text));

    // A glossary word.
    const entry = page.locator("dl > div").first();
    const word = (await entry.locator("dt").textContent())!;
    await clearSpoken(page);
    await entry.getByRole("button", { name: "Écouter" }).click();
    await expect.poll(async () => (await spoken(page)).map((s) => s.text)).toEqual(itemChunks(word).map((c) => c.text));
    await context.close();
  });

  test("no French voice: no buttons and no switch, and the page is laid out exactly as with them", async ({ browser }) => {
    for (const url of [LESSON, READING]) {
      const without = await newPage(browser, false);
      await without.page.goto(url);
      await hydrated(without.page);
      await fireVoices(without.page);
      await without.page.waitForTimeout(300);
      await expect(listen(without.page)).toHaveCount(0);
      await expect(slow(without.page)).toHaveCount(0);
      await expect(without.page.getByRole("button", { name: "Écouter le texte" })).toHaveCount(0);
      const selector = "main h2, main table, main p";
      const a = await boxes(without.page, selector);
      await without.context.close();

      const withVoice = await newPage(browser, true);
      await withVoice.page.goto(url);
      await hydrated(withVoice.page);
      await fireVoices(withVoice.page);
      await expect(listen(withVoice.page).first()).toBeVisible();
      expect(await boxes(withVoice.page, selector), url).toEqual(a);
      await withVoice.context.close();
    }
  });

  for (const size of SIZES) {
    test(`no layout shift and a clean layout at ${size.name}: a lesson and a reading text`, async ({ browser }) => {
      const { context, page } = await newPage(browser, true, size);
      for (const url of [LESSON, READING]) {
        await page.goto(url);
        await hydrated(page);
        const selector = "main h1, main h2, main table, main td, main p, main dl > div, #practice";
        const before = await boxes(page, selector);
        await fireVoices(page);
        await expect(listen(page).first()).toBeVisible();
        expect(await boxes(page, selector), `${url} at ${size.name}`).toEqual(before);
        await checkLayout(page, `${url} at ${size.name}`);
        await page.screenshot({ path: test.info().outputPath(`${url.split("/").pop()}-${size.width}.png`), fullPage: true });
      }
      await context.close();
    });
  }

  test("/review: the card's icon speaks its French; Slow applies; no layout shift at 320 px, 375 px and desktop", async ({ browser }) => {
    const { context, page } = await newPage(browser, true, SIZES[0]);
    const { client: db, userId } = await signIn(context);
    await cleanUp(db, userId);
    try {
      await page.goto(REVIEW_LESSON);
      await doFullRun(page);
      for (const size of SIZES) {
        await page.setViewportSize({ width: size.width, height: size.height });
        await page.goto("/review");
        await expect(page.getByTestId("review-fr")).toBeVisible({ timeout: 15_000 });
        await hydrated(page);
        const selector = "main h1, [data-testid=review-counts], [data-testid=review-fr], [data-testid=review-en], section[aria-label='Review card'], section[aria-label='Review card'] .grid button";
        const before = await boxes(page, selector);
        await fireVoices(page);
        const icon = page.getByTestId("review-listen").getByRole("button", { name: "Listen" });
        await expect(icon).toBeVisible();
        expect(await boxes(page, selector), `/review at ${size.name}`).toEqual(before);
        await checkLayout(page, `/review at ${size.name}`);
        await page.screenshot({ path: test.info().outputPath(`review-${size.width}.png`), fullPage: true });
      }

      const fr = (await page.getByTestId("review-fr").textContent())!;
      await clearSpoken(page);
      await page.getByTestId("review-listen").getByRole("button", { name: "Listen" }).click();
      await expect.poll(() => spoken(page)).toEqual(itemChunks(fr).map((c) => ({ text: c.text, lang: "fr-FR", rate: 1, voice: "Test français" })));
      await page.getByRole("switch", { name: "Slow" }).click();
      await expect(page.getByRole("switch", { name: "Slow" })).toHaveAttribute("aria-checked", "true");
      await clearSpoken(page);
      await page.getByTestId("review-listen").getByRole("button", { name: "Listen" }).click();
      await expect.poll(async () => (await spoken(page)).map((s) => s.rate)).toEqual(itemChunks(fr).map(() => 0.7));
      await page.reload();
      await expect(page.getByTestId("review-fr")).toBeVisible({ timeout: 15_000 });
      await hydrated(page);
      await fireVoices(page);
      await expect(page.getByRole("switch", { name: "Slow" })).toHaveAttribute("aria-checked", "true");
    } finally {
      await cleanUp(db, userId);
      await context.close();
    }
  });
});
