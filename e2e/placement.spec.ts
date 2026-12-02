// The placement test in a real browser (Prompt 97). Run: npm run test:progress-e2e
// - Signed out: take the test, see the result, continue without signing in, refresh and see it kept;
//   no server action is called. Stopping early. The prompts show.
// - Signed in (SUBSCRIPTION_TEST_EMAIL, an account without access): a result taken while signed out
//   is saved to the account on sign-in, and the prompts are hidden.
// - Paid (PROGRESS_TEST_EMAIL, the TEST account with access): no prompts, even with no saved result.
// Both accounts' placement results are cleared at the start and the end (their own rows, through RLS).
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { PLACEMENT_QUESTIONS } from "../lib/placement-questions";
import { signIn } from "./helpers";

const UNPAID = { email: process.env.SUBSCRIPTION_TEST_EMAIL ?? "", password: process.env.SUBSCRIPTION_TEST_PASSWORD ?? "" };
const MAX = PLACEMENT_QUESTIONS.length;

function watch(page: Page) {
  const errors: string[] = [];
  const actions: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error" && /hydrat|did not match|mismatch/i.test(m.text())) errors.push(m.text());
  });
  page.on("request", (r) => {
    if (r.method() === "POST" && r.headers()["next-action"]) actions.push(r.url());
  });
  return { errors, actions };
}

/** Answers in order: true = the right answer, false = "I don't know". Returns how many were asked. */
async function takeTest(page: Page, plan: (n: number) => boolean) {
  const start = page.getByRole("button", { name: /^(Start the test|Take it again)$/ }).first();
  await expect(start).toBeVisible();
  // Clicks before hydration are lost: wait until React has hydrated the button.
  await page.waitForFunction(() => [...document.querySelectorAll("main button")].some((b) => Object.keys(b).some((k) => k.startsWith("__reactProps"))), undefined, { timeout: 20_000 });
  await start.click();
  const result = page.locator("[data-placement-result]");
  for (let n = 1; n <= MAX; n++) {
    const heading = page.getByText(`Question ${n} of up to ${MAX}`, { exact: true });
    await expect(heading.or(result)).toBeVisible();
    if (await result.count()) return n - 1;
    const q = PLACEMENT_QUESTIONS[n - 1];
    if (!plan(n)) {
      await page.getByRole("button", { name: "I don't know" }).click();
      continue;
    }
    if (q.type === "multiple-choice") await page.getByRole("radio", { name: q.answers[0], exact: true }).check();
    else await page.getByLabel("Your answer").fill(q.answers[0]);
    await page.getByRole("button", { name: "Next", exact: true }).click();
  }
  await expect(result).toBeVisible();
  return MAX;
}

/** The prompt's decided state on a page, once the component has set it. */
async function promptState(page: Page, path: string): Promise<"visible" | "hidden"> {
  await page.goto(path);
  const prompt = page.locator("[data-placement-prompt]");
  await expect(prompt).toHaveCount(1);
  await expect(prompt).toHaveAttribute("style", /visibility: (visible|hidden)/, { timeout: 20_000 });
  return /visible/.test((await prompt.getAttribute("style")) ?? "") ? "visible" : "hidden";
}

async function clearPlacement(context: BrowserContext, account?: { email: string; password: string }) {
  const { client, userId } = await signIn(context, account);
  const { error } = await client.from("profiles").update({ placement_level: null, placement_taken_at: null }).eq("id", userId);
  return { client, userId, error };
}

const storedResult = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("parlons-placement-v1") ?? "null"));

test.describe("placement test", () => {
  test("signed out: take it, see the result, continue without signing in, refresh and keep it; nothing sent", async ({ page }) => {
    const { errors, actions } = watch(page);
    expect(await promptState(page, "/")).toBe("visible");
    await expect(page.getByRole("link", { name: "Take the placement test" })).toHaveAttribute("href", "/placement");
    expect(await promptState(page, "/lessons")).toBe("visible");

    await page.goto("/placement");
    await expect(page.getByRole("heading", { level: 1, name: "Placement test" })).toBeVisible();
    // Right up to B1, then "I don't know" from B2 on: stops after the third B2 question, start at B2.
    expect(await takeTest(page, (n) => n <= 12)).toBe(15);
    await expect(page.locator("[data-placement-result]")).toHaveText("B2");
    await expect(page.getByText("You got 12 of 15 questions right and passed every level up to B1, so B2 is the place to start.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Go to the B2 lessons" })).toHaveAttribute("href", "/lessons/b2");
    await expect(page.getByRole("button", { name: "Sign in to save your result" })).toBeVisible();
    await page.getByRole("button", { name: "Continue without signing in" }).click();
    await expect(page.getByText(/Kept on this browser only\./)).toBeVisible();

    await page.reload();
    await expect(page.locator("[data-placement-result]")).toHaveText("B2");
    await expect(page.getByText(/From the placement test you took on/)).toBeVisible();
    const stored = await storedResult(page);
    expect(stored).toMatchObject({ result: "B2" });
    expect(stored.savedFor).toBeUndefined();

    // Again, and a free level's button opens its lessons directly.
    expect(await takeTest(page, (n) => n <= 4)).toBe(7);
    await expect(page.locator("[data-placement-result]")).toHaveText("A2");
    await page.getByRole("link", { name: "Go to the A2 lessons" }).click();
    await expect(page).toHaveURL(/\/lessons\/a2$/);

    expect(actions, "signed out: no server action is called").toEqual([]);
    expect(errors).toEqual([]);
  });

  test("stopping early, and every answer right gives C1 or above", async ({ page }) => {
    await page.goto("/placement");
    expect(await takeTest(page, () => false)).toBe(3);
    await expect(page.locator("[data-placement-result]")).toHaveText("A1");
    await expect(page.getByRole("link", { name: "Go to the A1 lessons" })).toHaveAttribute("href", "/lessons/a1");
    expect(await takeTest(page, () => true)).toBe(MAX);
    await expect(page.locator("[data-placement-result]")).toHaveText("C1 or above");
    await expect(page.getByRole("link", { name: "Go to the C1 lessons" })).toHaveAttribute("href", "/lessons/c1");
  });

  test("signed in: a result taken signed out is saved on sign-in, and the prompts are hidden", async ({ browser }) => {
    test.skip(!UNPAID.email || !UNPAID.password, "Set SUBSCRIPTION_TEST_EMAIL and SUBSCRIPTION_TEST_PASSWORD in .env.local");
    const setup = await browser.newContext();
    const { client, userId, error } = await clearPlacement(setup, UNPAID);
    await setup.close();
    expect(error?.message, "run supabase/migrations/0017_placement.sql first").toBeUndefined();
    const { data: access } = await client.rpc("has_access", { p_product: "lessons" });
    try {
      const context = await browser.newContext();
      const page = await context.newPage();
      const { errors } = watch(page);
      await page.goto("/placement");
      expect(await takeTest(page, (n) => n <= 8)).toBe(11); // A1 and A2 right, B1 not: start at B1
      await expect(page.locator("[data-placement-result]")).toHaveText("B1");

      // Sign in on this browser (the cookies Google sign-in leaves), back on /placement.
      await signIn(context, UNPAID);
      await page.goto("/placement");
      await expect(page.getByText("Saved to your account.")).toBeVisible({ timeout: 20_000 });
      await expect(page.locator("[data-placement-result]")).toHaveText("B1");
      const { data: row } = await client.from("profiles").select("placement_level, placement_taken_at").eq("id", userId).single();
      expect(row?.placement_level).toBe("B1");
      expect(row?.placement_taken_at).toBeTruthy();
      expect((await storedResult(page))?.savedFor).toBe(userId);

      // Prompts hidden for a learner with a saved result.
      expect(await promptState(page, "/")).toBe("hidden");
      await expect(page.getByRole("link", { name: "Take the placement test" })).toBeHidden();
      expect(await promptState(page, "/lessons")).toBe("hidden");

      // Another browser for the same account: hidden from the server's answer alone; /placement shows the result.
      const fresh = await browser.newContext();
      await signIn(fresh, UNPAID);
      const other = await fresh.newPage();
      expect(await promptState(other, "/")).toBe("hidden");
      await other.goto("/placement");
      await expect(other.locator("[data-placement-result]")).toHaveText("B1");
      await expect(other.getByRole("button", { name: "Take it again" })).toBeVisible();
      await fresh.close();

      if (access === false) {
        // The same account without a saved result (and without access) sees the prompts.
        await client.from("profiles").update({ placement_level: null, placement_taken_at: null }).eq("id", userId);
        const clean = await browser.newContext();
        await signIn(clean, UNPAID);
        expect(await promptState(await clean.newPage(), "/lessons")).toBe("visible");
        await clean.close();
      } else test.info().annotations.push({ type: "note", description: "the unpaid test account has access: the 'no result, prompts shown' step was skipped" });
      expect(errors).toEqual([]);
      await context.close();
    } finally {
      await client.from("profiles").update({ placement_level: null, placement_taken_at: null }).eq("id", userId);
    }
  });

  test("paid: no prompts, even with no saved result; /placement still works", async ({ browser }) => {
    const context = await browser.newContext();
    const { client, userId } = await clearPlacement(context);
    try {
      const page = await context.newPage();
      expect(await promptState(page, "/")).toBe("hidden");
      expect(await promptState(page, "/lessons")).toBe("hidden");
      await page.goto("/placement");
      // Signed in, the page shows a loading box until getPlacementStatusAction answers (Supabase: the
      // user, access, the saved result). Wait for that decision, with the same allowance as the prompts
      // above, before checking what it decided; the default 5 s was shorter than that server call.
      await expect(page.locator('main [aria-busy="true"]')).toHaveCount(0, { timeout: 20_000 });
      await expect(page.getByRole("button", { name: "Start the test" })).toBeVisible();
      await context.close();
    } finally {
      await client.from("profiles").update({ placement_level: null, placement_taken_at: null }).eq("id", userId);
    }
  });
});
