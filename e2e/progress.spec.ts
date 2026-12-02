// Progress sync in a real browser, against the real Supabase project, as the TEST account
// (PROGRESS_TEST_EMAIL / PROGRESS_TEST_PASSWORD in .env.local). Run: npm run test:progress-e2e
//
// The site signs in with Google only, so the test signs in with the account's password through
// @supabase/ssr itself and gives the browser exactly the cookies the site would have.
//
// Progress v2 (needs migrations 0015 and 0016): one lesson_progress row per lesson with its run
// count, no exercise_results rows, and the answers kept in the browser.
import { expect, test, type Page } from "@playwright/test";
import { doFullRun, signedOut, signIn, type testClient } from "./helpers.ts";

const LESSON = "/lessons/a1/alphabet-and-accents";
const LESSON_ID = "a1-alphabet-and-accents";

const bestLine = (page: Page) => page.locator("#practice p").first();

test.describe.serial("progress sync, signed in as the test account", () => {
  let userId = "";
  let db: ReturnType<typeof testClient>["client"];

  test.beforeAll(() => {
    if (!process.env.PROGRESS_TEST_EMAIL || !process.env.PROGRESS_TEST_PASSWORD) throw new Error("Set PROGRESS_TEST_EMAIL and PROGRESS_TEST_PASSWORD in .env.local");
  });

  test("practise, refresh, see it everywhere, sign out, sign back in", async ({ browser }) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    ({ client: db, userId } = await signIn(context));
    for (const table of ["lesson_progress", "writing_task_progress"]) await db.from(table).delete().eq("user_id", userId);

    // Answer the whole set, then refresh: the best score is still there.
    await page.goto(LESSON);
    await doFullRun(page);
    await expect(bestLine(page)).toContainText(/Best score \d+ \/ \d+/);
    const best = (await bestLine(page).textContent())!.match(/Best score \d+ \/ \d+/)![0];
    await page.reload();
    await expect(bestLine(page)).toContainText(best);

    // /progress shows it, and every unit of every level has a name.
    await page.goto("/progress");
    await expect(page.getByRole("heading", { name: "Continue" })).toBeVisible();
    // The test account has lifetime access: "Your access" says so, with no Manage subscription button.
    await expect(page.getByTestId("access-box")).toContainText("Lifetime access");
    await expect(page.getByRole("button", { name: "Manage subscription" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: /The alphabet and accents/ }).first()).toBeVisible();
    for (const d of await page.locator("details").all()) await d.locator("summary").click();
    const units = await page.$$eval("details", (ds) =>
      ds.map((d) => ({ level: d.querySelector("summary span")?.textContent?.trim().slice(0, 2) ?? "", names: [...d.querySelectorAll(":scope > ul > li > :first-child")].map((s) => s.textContent ?? "") })),
    );
    expect(units.map((u) => u.level)).toEqual(["A1", "A2", "B1", "B2", "C1", "C2"]);
    for (const u of units) {
      expect(u.names.length, `${u.level} units`).toBeGreaterThan(0);
      for (const n of u.names) expect(n.trim(), `a unit name in ${u.level}`).not.toBe("");
    }

    // A unit name on /progress opens /practice at that unit (client-side navigation)...
    await page.getByRole("link", { name: "Getting started", exact: true }).click();
    await expect(page).toHaveURL(/\/practice#a1-getting-started$/);
    const unit = page.locator("#a1-getting-started");
    await expect(page.locator("#a1")).toHaveAttribute("open", "");
    await expect(unit.getByRole("link")).toBeVisible();
    await expect(unit).toBeInViewport();
    await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe("a1-getting-started-heading");
    // ...and its review lands on that lesson's exercises.
    await unit.getByRole("link").click();
    await expect(page).toHaveURL(/\/lessons\/a1\/review-getting-started#practice$/);
    await expect(page.locator("#practice")).toBeInViewport();
    await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe("practice-heading");

    // The row is in Supabase (sent within a few seconds of the run), with one run, and no answers.
    const runsOf = async () => (await db.from("lesson_progress").select("runs").eq("user_id", userId).eq("lesson_id", LESSON_ID)).data?.[0]?.runs ?? 0;
    await expect.poll(runsOf, { timeout: 20_000 }).toBe(1);
    const answersOnServer = async () => (await db.from("exercise_results").select("exercise_id", { count: "exact", head: true }).eq("user_id", userId)).count;
    expect(await answersOnServer()).toBe(0);

    // The answers stay in this browser (the account's local detail), and survive a reload.
    const localAnswers = () =>
      page.evaluate(
        ([user, lesson]) => Object.keys(JSON.parse(localStorage.getItem(`parlons-progress-v1:local:${user}`) ?? "{}").data?.exercises ?? {}).filter((id) => id.startsWith(`${lesson}-ex`)).length,
        [userId, LESSON_ID],
      );
    expect(await localAnswers()).toBeGreaterThan(0);
    await page.reload();
    expect(await localAnswers()).toBeGreaterThan(0);

    // A second full run: the count goes to 2, still no answers on the server.
    await page.goto(LESSON);
    await doFullRun(page);
    await expect.poll(runsOf, { timeout: 20_000 }).toBe(2);
    expect(await answersOnServer()).toBe(0);
    // The second run may have raised the best: what the account shows from now on.
    await expect(bestLine(page)).toContainText(/Best score \d+ \/ \d+/);
    const bestNow = (await bestLine(page).textContent())!.match(/Best score \d+ \/ \d+/)![0];

    // Sign out from the header: the account's progress is hidden.
    await page.getByRole("button", { name: "Sign out" }).click();
    await signedOut(page);
    await page.goto("/progress");
    await expect(page.getByText("Your progress is saved in this browser only.")).toBeVisible();
    await expect(page.getByRole("link", { name: /The alphabet and accents/ })).toHaveCount(0);
    await page.goto(LESSON);
    await expect(bestLine(page)).not.toContainText("Best score");

    // Sign back in: it's back (from the server: the synced copy was deleted at sign-out).
    await signIn(context);
    await page.goto(LESSON);
    await expect(bestLine(page)).toContainText(bestNow, { timeout: 15_000 });
    await context.close();
  });
});
