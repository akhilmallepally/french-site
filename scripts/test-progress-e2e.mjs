// npm run test:progress-e2e: builds the app with NEXT_PUBLIC_PROGRESS_SYNC=on and
// NEXT_PUBLIC_REVIEW_SYNC=on, then runs the Playwright tests in e2e/ (Chromium: listen.spec.ts, progress.spec.ts,
// review.spec.ts, pricing.spec.ts, reading.spec.ts, placement.spec.ts and conjugation.spec.ts) against `next start`, signed in as the TEST account from .env.local
// (PROGRESS_TEST_EMAIL, PROGRESS_TEST_PASSWORD). It writes that account's rows in the real Supabase
// project; review.spec.ts deletes the account's review and progress rows at the end. placement.spec.ts
// also signs in as SUBSCRIPTION_TEST_EMAIL (no access) and clears both accounts' placement results.
//
// It leaves a flag-on build in .next: run `npm run build` afterwards before deploying or testing
// anything else.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { freeThePort } from "./server-control.mjs";

const E2E_PORT = 3200; // playwright.config.ts

const isWin = process.platform === "win32";
for (const name of ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "PROGRESS_TEST_EMAIL", "PROGRESS_TEST_PASSWORD"]) {
  if (!process.env[name]) {
    console.error(`FAIL: ${name} is not set (add it to .env.local).`);
    process.exit(1);
  }
}

// PAYMENTS_YEARLY_PRODUCT_ID lets /pricing switch to the yearly plan in e2e/pricing.spec.ts once the
// database has subscription_price_cents (0012). No test creates a checkout, so a placeholder is enough.
const env = { ...process.env, NEXT_PUBLIC_PROGRESS_SYNC: "on", NEXT_PUBLIC_REVIEW_SYNC: "on", PAYMENTS_YEARLY_PRODUCT_ID: process.env.PAYMENTS_YEARLY_PRODUCT_ID || "pdt_e2e_placeholder" };
console.log("Building with NEXT_PUBLIC_PROGRESS_SYNC=on and NEXT_PUBLIC_REVIEW_SYNC=on…");
const build = spawnSync("npm", ["run", "build"], { env, stdio: "inherit", shell: isWin });
if (build.status !== 0) {
  console.error("FAIL: the flag-on build failed");
  process.exit(1);
}

// A server another run left on Playwright's port would stop it starting its own (or test the wrong build).
const stopped = await freeThePort(E2E_PORT);
if (stopped.length) console.log(`Stopped a server left on port ${E2E_PORT} (pid ${stopped.join(", ")}).`);
fs.rmSync("test-output/e2e", { recursive: true, force: true });

// Extra arguments go to Playwright (for example a spec file).
const run = spawnSync("npx", ["playwright", "test", ...process.argv.slice(2)], { env, stdio: "inherit", shell: isWin });
if (run.status !== 0) console.log("\nFailures keep their trace and screenshot in test-output/e2e/ (open a trace with: npx playwright show-trace <its trace.zip>).");
console.log("\nNote: .next now holds a build with the sync flags on. Run `npm run build` before anything else.");
process.exit(run.status ?? 1);
