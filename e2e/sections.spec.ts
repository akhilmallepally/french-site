// "Common mistakes" in a real browser: the self-check runs to the end and nothing is saved or sent.
import { expect, test } from "@playwright/test";

test("a mistake page's self-check saves and sends nothing", async ({ page }) => {
  const posts: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST") posts.push(r.url());
  });
  await page.goto("/mistakes/english-on");
  await page.waitForFunction(() => {
    const el = document.querySelector("#practice form button, #practice form input");
    return !!el && Object.keys(el).some((k) => k.startsWith("__reactProps"));
  });
  const before = await page.evaluate(() => Object.keys(localStorage).sort());
  for (let step = 0; step < 8; step++) {
    if (await page.getByText("Practice finished").count()) break;
    const input = page.locator("#practice form input");
    if (await input.count()) await input.first().fill("x");
    else await page.locator('#practice form button[type="button"]:not([aria-label])').first().click();
    await page.getByRole("button", { name: "Check", exact: true }).click();
    await page.getByRole("button", { name: /^(Next|See results)$/ }).click();
  }
  await expect(page.getByText("Practice finished")).toBeVisible();
  expect(await page.evaluate(() => Object.keys(localStorage).sort())).toEqual(before);
  expect(posts).toEqual([]);
});
