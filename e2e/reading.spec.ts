// The reading section in a real browser (docs/plans/reading.md, step 4), part of npm run
// test:progress-e2e. Signed out: a free A1 text read and answered, the score kept after a refresh,
// a premium text locked with none of its text in the page. Signed in as the TEST account (lifetime
// access, PROGRESS_TEST_EMAIL / PROGRESS_TEST_PASSWORD): a premium C1 text read and its run synced.
// Also the header's menu button at 375 px, and the size of /reading's JavaScript.
import zlib from "node:zlib";
import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./helpers.ts";

const FREE = "/reading/a1/peux-tu-garder-pacha";
const PREMIUM = "/reading/c1/le-dernier-passage";
const PREMIUM_SENTENCE = "Pendant quarante et un ans, Joseph Lemarchand fit traverser la rivière";
const PAID = "/reading/c1/dans-l-atelier-d-une-luthiere";
const PAID_ID = "reading-c1-dans-l-atelier-d-une-luthiere";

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

  test("signed out: a premium text shows the sign-in panel and none of its text; /reading shows the lock", async ({ browser }) => {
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
      await db.from("exercise_results").delete().eq("user_id", userId).like("exercise_id", `${PAID_ID}-%`);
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

  test("the header menu at 375 px: opens, closes on Esc and on navigation, with no layout shift", async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 375, height: 800 } });
    const page = await context.newPage();
    await page.goto("/");
    const header = page.locator("header").first();
    const before = (await header.boundingBox())!.height;
    const button = page.getByRole("button", { name: "Menu" });
    await expect(button).toBeVisible();
    await expect(button).toHaveAttribute("aria-expanded", "false");
    // The row of links is hidden at this width; the menu's copies are hidden until it opens.
    await expect(header.getByRole("link", { name: "Reading" })).toHaveCount(0);

    await button.click();
    await expect(button).toHaveAttribute("aria-expanded", "true");
    for (const name of ["Lessons", "Progress", "Reading", "Pricing"]) await expect(header.getByRole("link", { name })).toBeVisible();
    expect((await header.boundingBox())!.height).toBe(before);

    await page.keyboard.press("Escape");
    await expect(button).toHaveAttribute("aria-expanded", "false");
    await expect(button).toBeFocused();

    // Keyboard: Enter opens, Tab reaches the first link.
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    await expect(header.getByRole("link", { name: "Lessons" })).toBeFocused();

    await header.getByRole("link", { name: "Reading" }).click();
    await expect(page).toHaveURL(/\/reading$/);
    await expect(button).toHaveAttribute("aria-expanded", "false");
    await expect(header.getByRole("link", { name: "Reading" })).toHaveCount(0);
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
