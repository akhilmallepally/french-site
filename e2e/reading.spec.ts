// The reading section in a real browser (docs/plans/reading.md, step 4), part of npm run
// test:progress-e2e. Signed out: a free A1 text read and answered, the score kept after a refresh,
// a premium text locked with none of its text in the page. Signed in as the TEST account (lifetime
// access, PROGRESS_TEST_EMAIL / PROGRESS_TEST_PASSWORD): a premium C1 text read and its run synced.
// Also the header at 375 and 320 px (Pricing beside the menu button, Prompt 93), the desktop header,
// and the size of /reading's JavaScript.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./helpers.ts";

const FREE = "/reading/a1/peux-tu-garder-pacha";
const PREMIUM = "/reading/c1/le-dernier-passage";
// From paragraph 3: a premium text's first 2 paragraphs are its public preview (Prompt: reading previews, 7462552), so the locked part starts after them.
const PREMIUM_SENTENCE = "Le pont fut décidé un hiver, à la mairie, après des années de discussions";
const PAID = "/reading/c1/dans-l-atelier-d-une-luthiere";
const PAID_ID = "reading-c1-dans-l-atelier-d-une-luthiere";

// The Dialogues link shows only once a dialogue exists (scripts/dialogue-offer.test.ts covers both).
const known = JSON.parse(fs.readFileSync(path.join(process.cwd(), "lib", "generated", "known-paths.json"), "utf8"));
const HAS_DIALOGUES = Object.values(known.dialogues as Record<string, string[]>).some((slugs) => slugs.length > 0);
const shownLink = ([, href]: string[]) => HAS_DIALOGUES || href !== "/dialogues";

const bestLine = (page: Page) => page.locator("#practice p").first();

/** Answers the six questions (whatever the answer) with the French buttons, until "Questions terminées". */
async function readingRun(page: Page) {
  await page.waitForFunction(() => {
    const el = document.querySelector("#practice form button, #practice form input");
    return !!el && Object.keys(el).some((k) => k.startsWith("__reactProps"));
  }, undefined, { timeout: 20_000 });
  for (let step = 0; step < 12; step++) {
    if (await page.getByText("Questions terminées").count()) return;
    const input = page.locator('input[aria-label="Votre réponse"]');
    const options = page.locator('#practice form button[type="button"]:not([aria-label])');
    if (await input.count()) await input.first().fill("x");
    else await options.first().click();
    await page.getByRole("button", { name: "Vérifier", exact: true }).click();
    await page.getByRole("button", { name: /^(Question suivante|Voir le résultat)$/ }).click();
  }
  throw new Error("the reading run never finished");
}

test.describe.serial("reading", () => {
  test("signed out: a free A1 text, answered; the score survives a refresh; /reading shows it", async ({ browser }) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(FREE);
    await expect(page.getByRole("heading", { level: 1, name: "Peux-tu garder Pacha ?" })).toBeVisible();
    await expect(page.getByTestId("reading-text")).toContainText("Pacha est un gros chat gris.");
    await expect(page.getByRole("heading", { name: "Vocabulaire" })).toBeVisible();

    // The first question's feedback links to its paragraph, and focus moves there.
    await page.waitForFunction(() => {
      const el = document.querySelector("#practice form button");
      return !!el && Object.keys(el).some((k) => k.startsWith("__reactProps"));
    }, undefined, { timeout: 20_000 });
    await page.locator('#practice form button[type="button"]:not([aria-label])').first().click();
    await page.getByRole("button", { name: "Vérifier", exact: true }).click();
    await expect(page.getByText(/^(Bonne réponse !|Pas tout à fait\.)/)).toBeVisible();
    await page.getByRole("link", { name: "Voir le §1" }).click();
    await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe("paragraphe-1");
    await page.getByRole("button", { name: "Question suivante" }).click();

    await readingRun(page);
    await expect(bestLine(page)).toContainText(/Meilleur score \d \/ 6/);
    const best = (await bestLine(page).textContent())!.match(/Meilleur score \d \/ 6/)![0];
    await page.reload();
    await expect(bestLine(page)).toContainText(best, { timeout: 15_000 });

    await page.goto("/reading");
    const row = page.getByTestId("reading-item").filter({ hasText: "Peux-tu garder Pacha ?" });
    await expect(row).toContainText("Gratuit");
    await expect(row.getByTestId("reading-score")).toContainText(best);
    await context.close();
  });

  test("signed out: a premium text shows the preview and the sign-in panel, and none of its locked text; /reading shows the lock", async ({ browser }) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    const response = await page.goto(PREMIUM);
    await expect(page.getByRole("heading", { level: 1, name: "Le dernier passage" })).toBeVisible();
    await expect(page.getByText("Sign in with Google to read this lesson")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("reading-text")).toHaveCount(0);
    await expect(page.locator("#practice")).toHaveCount(0);
    expect(await response!.text()).not.toContain(PREMIUM_SENTENCE);
    expect(await page.content()).not.toContain(PREMIUM_SENTENCE);

    await page.goto("/reading");
    const row = page.getByTestId("reading-item").filter({ hasText: "Le dernier passage" });
    await expect(row.getByTestId("access-lock")).toBeVisible({ timeout: 15_000 });
    await context.close();
  });

  test("the test account (lifetime access) reads a premium C1 text, and its run syncs", async ({ browser }) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    const { client: db, userId } = await signIn(context);
    const clean = async () => {
      await db.from("lesson_progress").delete().eq("user_id", userId).eq("lesson_id", PAID_ID);
    };
    await clean();
    try {
      await page.goto(PAID);
      await expect(page.getByTestId("reading-text")).toContainText("Comment devient-on luthière ?", { timeout: 15_000 });
      await expect(page.getByText("Sign in with Google to read this lesson")).toHaveCount(0);
      await readingRun(page);
      await expect(bestLine(page)).toContainText(/Meilleur score \d \/ 6/);
      await expect
        .poll(async () => (await db.from("lesson_progress").select("best_total").eq("user_id", userId).eq("lesson_id", PAID_ID)).data?.[0]?.best_total ?? 0, { timeout: 20_000 })
        .toBe(6);
      // Progress v2: one record with its run count; the questions' answers stay in the browser.
      const { data: rec } = await db.from("lesson_progress").select("runs").eq("user_id", userId).eq("lesson_id", PAID_ID);
      expect(rec?.[0]?.runs).toBe(1);
      const { count: answers } = await db.from("exercise_results").select("exercise_id", { count: "exact", head: true }).eq("user_id", userId).like("exercise_id", `${PAID_ID}-%`);
      expect(answers).toBe(0);

      // /reading shows no lock for this account, and /progress lists the score in its Reading section.
      await page.goto("/reading");
      const row = page.getByTestId("reading-item").filter({ hasText: "Dans l'atelier d'une luthière" });
      await expect(row.getByTestId("reading-score")).toContainText(/Meilleur score \d \/ 6/, { timeout: 15_000 });
      await expect(row.getByTestId("access-lock")).toHaveCount(0);
      await page.goto("/progress");
      await expect(page.getByTestId("reading-progress")).toContainText("Dans l'atelier d'une luthière");
    } finally {
      await clean();
      await context.close();
    }
  });

  // Prompt 93: below md, Pricing is a button beside the menu; the menu holds Lessons, Reading,
  // Practice, Conjugation, Daily review, Progress (Prompt 103: then Tenses, Placement test), then the account control.
  const MENU = [
    ["Lessons", "/lessons"],
    ["Reading", "/reading"],
    ["Practice", "/practice"],
    ["Conjugation", "/conjugation"],
    ["Daily review", "/review"],
    ["Progress", "/progress"],
    ["Tenses", "/tenses"],
    ["Common mistakes", "/mistakes"],
    ["Dialogues", "/dialogues"],
    ["Placement test", "/placement"],
  ].filter(shownLink);
  for (const width of [375, 320]) {
    test(`the header at ${width} px: Pricing beside the menu; the menu's items, Esc, click outside, navigation, no shift`, async ({ browser }) => {
      const context = await browser.newContext({ viewport: { width, height: 800 } });
      const page = await context.newPage();
      await page.goto("/");
      const header = page.locator("header").first();
      const before = (await header.boundingBox())!.height;
      const button = page.getByRole("button", { name: "Menu" });
      const pricing = header.getByRole("link", { name: "Pricing", exact: true });
      await expect(button).toBeVisible();
      await expect(button).toHaveAttribute("aria-expanded", "false");
      // Pricing is outside the menu, the only header link besides the logo while it's closed.
      await expect(pricing).toHaveCount(1);
      await expect(pricing).toBeVisible();
      await expect(pricing).toHaveAttribute("href", "/pricing");
      await expect(header.getByRole("link", { name: "Reading" })).toHaveCount(0);
      await expect(header.getByRole("button", { name: /^Sign in/ })).toHaveCount(0);
      // Everything fits: no sideways scroll, and the logo, Pricing and Menu don't overlap.
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      const logoBox = (await header.getByRole("link", { name: /French Properly/ }).boundingBox())!;
      const pricingBox = (await pricing.boundingBox())!;
      const buttonBox = (await button.boundingBox())!;
      expect(logoBox.x + logoBox.width).toBeLessThan(pricingBox.x);
      expect(pricingBox.x + pricingBox.width).toBeLessThan(buttonBox.x);
      expect(buttonBox.x + buttonBox.width).toBeLessThanOrEqual(width);

      await button.click();
      await expect(button).toHaveAttribute("aria-expanded", "true");
      // The menu's items, in order, then the account control (signed out: Sign in).
      const panel = page.locator(`[id="${await button.getAttribute("aria-controls")}"]`);
      await expect(panel.getByRole("link")).toHaveText(MENU.map(([name]) => name));
      for (const [name, href] of MENU) await expect(panel.getByRole("link", { name, exact: true })).toHaveAttribute("href", href);
      await expect(panel.getByRole("link", { name: "Pricing" })).toHaveCount(0);
      const signIn = panel.getByRole("button", { name: "Sign in", exact: true });
      await expect(signIn).toBeVisible();
      const lastLink = (await panel.getByRole("link", { name: "Placement test" }).boundingBox())!;
      expect((await signIn.boundingBox())!.y).toBeGreaterThan(lastLink.y);
      const panelBox = (await panel.boundingBox())!;
      expect(panelBox.x).toBeGreaterThanOrEqual(0);
      expect(panelBox.x + panelBox.width).toBeLessThanOrEqual(width);
      // No layout shift: the header keeps its height and Pricing doesn't move.
      expect((await header.boundingBox())!.height).toBe(before);
      expect(await pricing.boundingBox()).toEqual(pricingBox);

      await page.keyboard.press("Escape");
      await expect(button).toHaveAttribute("aria-expanded", "false");
      await expect(button).toBeFocused();
      await expect(pricing).toBeVisible();

      // A click outside closes it.
      await button.click();
      await expect(button).toHaveAttribute("aria-expanded", "true");
      await page.mouse.click(width / 2, 700);
      await expect(button).toHaveAttribute("aria-expanded", "false");

      // Keyboard: Enter opens, Tab reaches the first item.
      await button.focus();
      await page.keyboard.press("Enter");
      await page.keyboard.press("Tab");
      await expect(panel.getByRole("link", { name: "Lessons" })).toBeFocused();

      await panel.getByRole("link", { name: "Daily review" }).click();
      await expect(page).toHaveURL(/\/review$/);
      await expect(button).toHaveAttribute("aria-expanded", "false");
      await expect(header.getByRole("link", { name: "Daily review" })).toHaveCount(0);
      await expect(pricing).toBeVisible();
      await context.close();
    });
  }

  test("the desktop header: Lessons, Reading, Conjugation, Pricing, More, then Sign in, and no Menu button", async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    await page.goto("/");
    const header = page.locator("header").first();
    await expect(header.getByRole("button", { name: "Menu" })).toBeHidden();
    const links = header.locator("a:visible");
    await expect(links).toHaveText(["French Properly.", "Lessons", "Reading", "Conjugation", "Pricing"]);
    const hrefs = await links.evaluateAll((els) => els.map((e) => e.getAttribute("href")));
    expect(hrefs).toEqual(["/", "/lessons", "/reading", "/conjugation", "/pricing"]);
    for (const name of ["Practice", "Daily review", "Progress", "Tenses"]) await expect(header.getByRole("link", { name, exact: true })).toBeHidden();
    // More, then the account control, at the end of the row on the same line as the links.
    const more = header.getByRole("button", { name: "More" });
    const signIn = header.getByRole("button", { name: "Sign in", exact: true });
    await expect(more).toBeVisible();
    await expect(signIn).toBeVisible();
    await expect(header.getByText("with Google")).toHaveCount(0);
    const pricingBox = (await header.getByRole("link", { name: "Pricing" }).boundingBox())!;
    const moreBox = (await more.boundingBox())!;
    const signInBox = (await signIn.boundingBox())!;
    expect(moreBox.x).toBeGreaterThan(pricingBox.x + pricingBox.width);
    expect(signInBox.x).toBeGreaterThan(moreBox.x + moreBox.width);
    for (const box of [moreBox, signInBox]) expect(Math.abs(box.y + box.height / 2 - (pricingBox.y + pricingBox.height / 2))).toBeLessThan(2);
    await context.close();
  });

  // Prompt 103: the desktop "More" dropdown.
  test("the desktop More dropdown: its items, click, Enter, Space, Esc, click outside, the active page", async ({ browser }) => {
    const MORE = [
      ["Tenses", "/tenses"],
      ["Common mistakes", "/mistakes"],
      ["Dialogues", "/dialogues"],
      ["Progress", "/progress"],
      ["Placement test", "/placement"],
      ["Daily review", "/review"],
    ].filter(shownLink);
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    await page.goto("/");
    const header = page.locator("header").first();
    const more = header.getByRole("button", { name: "More" });
    const list = page.locator(`[id="${await more.getAttribute("aria-controls")}"]`);
    await expect(more).toHaveAttribute("aria-expanded", "false");
    await expect(list).toBeHidden();

    // Click opens it: every item in order, none marked current on the home page.
    await more.click();
    await expect(more).toHaveAttribute("aria-expanded", "true");
    await expect(list.getByRole("link")).toHaveText(MORE.map(([name]) => name));
    for (const [name, href] of MORE) await expect(list.getByRole("link", { name, exact: true })).toHaveAttribute("href", href);
    await expect(list.locator('[aria-current="page"]')).toHaveCount(0);

    // Esc closes it and focus goes back to the button.
    await list.getByRole("link", { name: "Tenses" }).focus();
    await page.keyboard.press("Escape");
    await expect(more).toHaveAttribute("aria-expanded", "false");
    await expect(more).toBeFocused();

    // Enter and Space open and close it from the keyboard; Tab then reaches the first item.
    await page.keyboard.press("Enter");
    await expect(more).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("Space");
    await expect(more).toHaveAttribute("aria-expanded", "false");
    await page.keyboard.press("Space");
    await expect(more).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("Tab");
    await expect(list.getByRole("link", { name: "Tenses" })).toBeFocused();

    // A click outside closes it.
    await page.locator("main h1").first().click();
    await expect(more).toHaveAttribute("aria-expanded", "false");
    await expect(list).toBeHidden();

    // Navigating from it closes it, and the page is then marked as current.
    await more.click();
    await list.getByRole("link", { name: "Placement test" }).click();
    await expect(page).toHaveURL(/\/placement$/);
    await expect(more).toHaveAttribute("aria-expanded", "false");
    await more.click();
    await expect(list.locator('[aria-current="page"]')).toHaveText("Placement test");
    await context.close();
  });

  test("/reading's JavaScript size (reported, and no Supabase client for a signed-out visitor)", async ({ browser }) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    const sizes: { url: string; raw: number; gzip: number; supabase: boolean }[] = [];
    page.on("response", async (r) => {
      if (r.request().resourceType() !== "script") return;
      try {
        const body = await r.body();
        sizes.push({ url: r.url(), raw: body.length, gzip: zlib.gzipSync(body).length, supabase: body.includes("GoTrueClient") });
      } catch {
        /* a script that failed to load isn't counted */
      }
    });
    await page.goto("/reading", { waitUntil: "networkidle" });
    const raw = sizes.reduce((n, s) => n + s.raw, 0);
    const gzip = sizes.reduce((n, s) => n + s.gzip, 0);
    const kb = (n: number) => `${(n / 1024).toFixed(0)} KB`;
    console.log(`  /reading JavaScript: ${sizes.length} files, ${kb(raw)} (${kb(gzip)} gzipped)`);
    test.info().annotations.push({ type: "js-size", description: `${kb(raw)} raw, ${kb(gzip)} gzipped, ${sizes.length} files` });
    expect(sizes.length).toBeGreaterThan(0);
    // Prompt 90: 253 KB gzipped before, 187 KB after (the Supabase client loads only with a session
    // cookie or on Sign in). The ceiling leaves room for small changes, not for the client coming back.
    expect(sizes.filter((s) => s.supabase).map((s) => s.url), "no Supabase client without a session").toEqual([]);
    expect(gzip, "gzipped JavaScript on /reading").toBeLessThan(215 * 1024);
    await context.close();
  });
});
