// The conjugation trainer in a real browser (Prompt 99), part of npm run test:progress-e2e.
// - Signed out at 375 px: a free verb practised and scored (accent buttons included), the score kept
//   after a refresh; a premium tense and verb locked with the link to /pricing; the Mixed drill (from
//   the free verbs and tenses only) answered and scored; nothing posted to the server; 320 px too.
// - The free verb page (/conjugation/etre): its table and the Practise button.
// - Signed in as the TEST account (paid access): premium tenses and verbs open; a failed access check
//   shows the neutral state, not the lock.
// - The page's JavaScript size, reported; the desktop header at 768 px still fits on one line.
import fs from "node:fs";
import zlib from "node:zlib";
import { expect, test, type Page } from "@playwright/test";
import { answerKey, TENSES, type ConjugationIndex, type Subject, type VerbFile } from "../lib/conjugation";
import { signIn } from "./helpers";

const INDEX: ConjugationIndex = JSON.parse(fs.readFileSync("public/conjugation/index.json", "utf8"));
const verbFile = (slug: string): VerbFile => JSON.parse(fs.readFileSync(`public/conjugation/verbs/${slug}.json`, "utf8"));

function watch(page: Page) {
  const errors: string[] = [];
  const posts: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error" && /hydrat|did not match|mismatch/i.test(m.text())) errors.push(m.text());
  });
  page.on("request", (r) => {
    // Server actions and any other write to this site (not the analytics beacon).
    if (r.method() !== "GET" && (r.headers()["next-action"] || !/\/_vercel\//.test(r.url()))) posts.push(`${r.method()} ${r.url()}`);
  });
  return { errors, posts };
}

/** Opens /conjugation and waits until the verb list has loaded (it's fetched after hydration). */
async function open(page: Page, path = "/conjugation") {
  await page.goto(path);
  await expect(page.getByTestId("verb-item").first()).toBeVisible({ timeout: 20_000 });
}

const verbButton = (page: Page, slug: string) => page.locator(`[data-testid="verb-item"][data-slug="${slug}"]`);
const tenseButton = (page: Page, id: string) => page.locator(`[data-testid="tense-button"][data-tense="${id}"]`);

test.describe.serial("conjugation", () => {
  test("signed out at 375 px: être in the présent, typed with an accent button, scored; the score survives a refresh", async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 375, height: 800 } });
    const page = await context.newPage();
    const { errors, posts } = watch(page);
    await open(page);
    await expect(page.getByRole("heading", { level: 1, name: "Conjugation" })).toBeVisible();
    await expect(verbButton(page, "etre")).toContainText("Free");
    await expect(verbButton(page, "envoyer").getByTestId("access-lock")).toBeVisible();

    // Search in English, then in French without accents.
    await page.getByLabel("Search in French or English").fill("to be");
    await expect(page.getByTestId("verb-item").first()).toHaveAttribute("data-slug", "etre");
    await page.getByLabel("Search in French or English").fill("etre");
    await verbButton(page, "etre").click();
    await tenseButton(page, "present").click();
    const form = page.getByTestId("tense-form");
    await expect(form).toBeVisible();

    const rows = form.getByTestId("conj-row");
    await expect(rows).toHaveCount(6);
    const box = (i: number) => rows.nth(i).locator("input");
    await box(0).fill("je suis");
    await box(1).fill("es"); // without the subject
    await box(2).fill("il et"); // wrong
    await box(3).fill("nous sommes");
    // vous êtes: "vous tes", the cursor after "vous ", then the ê button.
    await box(4).fill("vous tes");
    await box(4).evaluate((el: HTMLInputElement) => el.setSelectionRange(5, 5));
    await page.getByRole("button", { name: "Insert ê" }).click();
    await expect(box(4)).toHaveValue("vous êtes");
    await expect(box(4)).toBeFocused();
    await page.keyboard.type("x"); // the cursor sits right after the inserted letter
    await expect(box(4)).toHaveValue("vous êxtes");
    await page.keyboard.press("Backspace");
    await box(5).fill("ils sont");
    await page.getByRole("button", { name: "Check", exact: true }).click();

    await expect(form.getByTestId("conj-score")).toHaveText("Score 5 / 6");
    const results = form.getByTestId("row-result");
    await expect(results.nth(0)).toHaveAttribute("data-result", "right");
    await expect(results.nth(1)).toHaveAttribute("data-result", "right");
    await expect(results.nth(2)).toHaveAttribute("data-result", "wrong");
    await expect(results.nth(2).getByTestId("row-correct")).toHaveText("il est");
    await expect(results.nth(4).getByTestId("row-correct")).toHaveText("vous êtes");
    await expect(tenseButton(page, "present").getByTestId("tense-best")).toHaveText("Best 5/6");

    // An accent-only mistake is wrong, and a better run replaces the best.
    await page.getByRole("button", { name: "Try again" }).click();
    for (const [i, f] of ["je suis", "tu es", "il est", "nous sommes", "vous etes", "ils sont"].entries()) await box(i).fill(f);
    await page.getByRole("button", { name: "Check", exact: true }).click();
    await expect(form.getByTestId("conj-score")).toHaveText("Score 5 / 6");
    await expect(results.nth(4)).toHaveAttribute("data-result", "wrong");
    await expect(results.nth(4)).toContainText("Check the accents.");
    await page.getByRole("button", { name: "Try again" }).click();
    for (const [i, f] of ["je suis", "tu es", "il est", "nous sommes", "vous êtes", "ils sont"].entries()) await box(i).fill(f);
    await box(5).press("Enter"); // Enter on the last box checks
    await expect(form.getByTestId("conj-score")).toHaveText("Score 6 / 6");

    // No sideways scroll at 375 px.
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);

    await page.reload();
    await expect(verbButton(page, "etre").getByTestId("verb-score")).toHaveText("présent 6/6", { timeout: 20_000 });
    await verbButton(page, "etre").click();
    await expect(tenseButton(page, "present").getByTestId("tense-best")).toHaveText("Best 6/6");
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem("parlons-conjugation-v1") ?? "{}"))).toEqual({ etre: { present: { score: 6, total: 6 } } });

    expect(posts, "nothing sent to the server").toEqual([]);
    expect(errors).toEqual([]);
    await context.close();
  });

  test("signed out: a premium tense and a premium verb are locked, with the link to /pricing", async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 375, height: 800 } });
    const page = await context.newPage();
    await open(page);
    await verbButton(page, "etre").click();
    await expect(tenseButton(page, "imparfait").getByTestId("access-lock")).toBeVisible();
    await expect(tenseButton(page, "present").getByTestId("access-lock")).toHaveCount(0);
    await tenseButton(page, "imparfait").click();
    const locked = page.getByTestId("conjugation-locked");
    await expect(locked).toHaveAttribute("data-access", "no");
    await expect(locked.getByRole("link", { name: "See pricing →" })).toHaveAttribute("href", "/pricing");
    await expect(page.getByTestId("tense-form")).toHaveCount(0);

    await verbButton(page, "envoyer").click();
    await expect(page.getByTestId("conjugation-locked")).toContainText("envoyer is part of");
    await expect(page.getByTestId("tense-button")).toHaveCount(0);

    // The premium verb's page: the lock, no table, not indexed.
    const res = await page.goto("/conjugation/envoyer");
    expect(await res!.text()).toContain('content="noindex');
    await expect(page.getByTestId("conjugation-locked")).toHaveAttribute("data-access", "no");
    await expect(page.getByTestId("verb-table")).toHaveCount(0);
    await context.close();
  });

  test("the free verb page: the présent and passé composé tables, indexable, and Practise opens the trainer on the verb", async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 320, height: 800 } });
    const page = await context.newPage();
    const res = await page.goto("/conjugation/aller");
    expect(await res!.text()).not.toContain('content="noindex');
    await expect(page.getByRole("heading", { level: 1, name: "aller" })).toBeVisible();
    const tables = page.getByTestId("verb-table");
    await expect(tables).toHaveCount(2);
    await expect(tables.nth(0)).toContainText("je vais");
    await expect(tables.nth(1)).toContainText("je suis allé");
    await expect(page.getByText("elle est allée, elles sont allées")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await page.getByRole("link", { name: "Practise", exact: true }).click();
    await expect(page).toHaveURL(/\/conjugation\?verb=aller$/);
    await expect(verbButton(page, "aller")).toHaveAttribute("aria-pressed", "true", { timeout: 20_000 });
    await expect(page.locator("#conj-tense-heading")).toContainText("aller");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);

    const sitemap = await (await page.request.get("/sitemap.xml")).text();
    expect(sitemap).toContain("/conjugation/aller<");
    expect(sitemap).toContain("/conjugation<");
    expect(sitemap).not.toContain("/conjugation/envoyer<");
    await context.close();
  });

  test("signed out: the Mixed drill asks 10 questions from the free verbs and tenses and scores them", async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 375, height: 800 } });
    const page = await context.newPage();
    const { errors, posts } = watch(page);
    await open(page);
    await page.getByRole("button", { name: "Mixed drill" }).click();
    const levels = page.getByTestId("level-filter");
    await expect(levels.filter({ hasText: "B1" })).toBeDisabled();
    await expect(levels.filter({ hasText: "B1" }).getByTestId("access-lock")).toBeVisible();
    await expect(levels.filter({ hasText: "A2" })).toBeEnabled();
    await page.getByRole("button", { name: "Start", exact: true }).click();

    const freeTenses = new Set(["présent", "passé composé"]);
    for (let n = 1; n <= 10; n++) {
      const q = page.getByTestId("mixed-question");
      await expect(q).toContainText(`Question ${n} of 10`);
      const inf = (await q.getByTestId("mixed-prompt").evaluate((el) => el.firstChild!.textContent!)).trim();
      const tenseName = (await q.getByTestId("mixed-prompt").locator("span").textContent())!.replace("·", "").trim();
      const subject = (await q.getByTestId("mixed-subject").textContent())!.trim() as Subject;
      const meta = INDEX.verbs.find((v) => v.inf === inf)!;
      expect(meta.free, `${inf} is free`).toBe(true);
      expect(freeTenses.has(tenseName), `${tenseName} is free`).toBe(true);
      const tense = TENSES.find((t) => t.name === tenseName)!.id;
      // Odd questions answered right (the subject left out on one), even ones wrong.
      const right = answerKey(verbFile(meta.slug), tense, subject).expected[0];
      await page.getByLabel("Your answer").fill(n % 2 ? (n === 3 ? right.replace(/^(j'|je |tu |il |elle |on |nous |vous |ils |elles )/, "") : right) : "xyz");
      await page.getByRole("button", { name: "Check", exact: true }).click();
      await expect(q.getByTestId("row-result")).toHaveAttribute("data-result", n % 2 ? /right|hint/ : /wrong/);
      if (n % 2 === 0) await expect(q.getByTestId("row-correct")).toHaveText(right);
      await page.getByRole("button", { name: n === 10 ? "See the score" : "Next" }).click();
    }
    await expect(page.getByTestId("mixed-score")).toHaveText("Score 5 / 10");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
    expect(posts).toEqual([]);
    expect(errors).toEqual([]);
    await context.close();
  });

  test("the TEST account (paid): premium tenses and verbs are open; a failed access check shows the neutral state", async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 375, height: 800 } });
    await signIn(context);
    const page = await context.newPage();
    await open(page);
    await expect(page.getByTestId("access-lock")).toHaveCount(0);
    await verbButton(page, "etre").click();
    await tenseButton(page, "subjonctif-present").click();
    const form = page.getByTestId("tense-form");
    await expect(form).toBeVisible({ timeout: 20_000 });
    await expect(form.locator("label").first()).toHaveText("que je");
    await form.getByTestId("conj-row").first().locator("input").fill("que je sois");
    await page.getByRole("button", { name: "Check", exact: true }).click();
    await expect(form.getByTestId("row-result").first()).toHaveAttribute("data-result", "right");

    await page.getByRole("button", { name: "Mixed drill" }).click();
    await expect(page.getByTestId("level-filter").filter({ hasText: "B2" })).toBeEnabled();

    await page.goto("/conjugation/envoyer");
    await expect(page.getByRole("link", { name: /Practise/ })).toHaveAttribute("href", "/conjugation?verb=envoyer", { timeout: 20_000 });
    await page.close();

    // The access check fails (the server action is refused): neither the lock nor the content.
    const failing = await context.newPage();
    await failing.addInitScript(() => localStorage.removeItem("parlons-access-v1"));
    await failing.route("**/conjugation**", (route) => (route.request().method() === "POST" && route.request().headers()["next-action"] ? route.abort() : route.fallback()));
    await open(failing);
    await verbButton(failing, "envoyer").click();
    const neutral = failing.getByTestId("conjugation-locked").filter({ visible: true });
    await expect(neutral).toHaveAttribute("data-access", "unknown", { timeout: 20_000 });
    await expect(neutral.getByTestId("access-unknown")).toContainText("Couldn't check your access");
    await expect(failing.getByTestId("access-lock")).toHaveCount(0);
    await expect(failing.getByTestId("tense-button")).toHaveCount(0);
    await context.close();
  });

  test("/conjugation's JavaScript size (reported) and the desktop header at 768 px", async ({ browser }) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    const sizes: { raw: number; gzip: number }[] = [];
    page.on("response", async (r) => {
      if (r.request().resourceType() !== "script") return;
      try {
        const body = await r.body();
        sizes.push({ raw: body.length, gzip: zlib.gzipSync(body).length });
      } catch {
        /* a script that failed to load isn't counted */
      }
    });
    await page.goto("/conjugation", { waitUntil: "networkidle" });
    const raw = sizes.reduce((n, s) => n + s.raw, 0);
    const gzip = sizes.reduce((n, s) => n + s.gzip, 0);
    const kb = (n: number) => `${(n / 1024).toFixed(0)} KB`;
    console.log(`  /conjugation JavaScript: ${sizes.length} files, ${kb(raw)} (${kb(gzip)} gzipped)`);
    test.info().annotations.push({ type: "js-size", description: `${kb(raw)} raw, ${kb(gzip)} gzipped, ${sizes.length} files` });
    expect(gzip, "gzipped JavaScript on /conjugation").toBeLessThan(230 * 1024);

    await page.setViewportSize({ width: 768, height: 800 });
    const header = page.locator("header").first();
    const links = header.locator("a:visible");
    await expect(links).toHaveText(["French Properly.", "Lessons", "Reading", "Conjugation", "Pricing"]);
    const tops = await links.evaluateAll((els) => els.slice(1).map((e) => Math.round(e.getBoundingClientRect().top)));
    expect(new Set(tops).size, "the header links sit on one line").toBe(1);
    // More and Sign in (Prompt 103) sit on the same line, after Pricing.
    for (const name of ["More", "Sign in"]) {
      const box = (await header.getByRole("button", { name, exact: true }).boundingBox())!;
      const linkBox = (await links.last().boundingBox())!;
      expect(box.x, `${name} after Pricing`).toBeGreaterThan(linkBox.x + linkBox.width);
      expect(Math.abs(box.y + box.height / 2 - (linkBox.y + linkBox.height / 2)), `${name} on the links' line`).toBeLessThan(4);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(768);
    await context.close();
  });
});
