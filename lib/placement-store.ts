// The placement test's result in this browser, and the rules for the "Take the placement test"
// prompts (Prompt 97). Its own module, without the questions, so the layout's PlacementSync and the
// prompts don't carry the test into every page. Pure helpers plus localStorage (in try/catch).

export const PLACEMENT_RESULTS = ["A1", "A2", "B1", "B2", "C1+"] as const;
export type PlacementResult = (typeof PLACEMENT_RESULTS)[number];

export function isPlacementResult(v: unknown): v is PlacementResult {
  return typeof v === "string" && (PLACEMENT_RESULTS as readonly string[]).includes(v);
}

// ---------- The saved result in this browser (localStorage, wrapped in try/catch) ----------

export const PLACEMENT_KEY = "parlons-placement-v1";

/** `savedFor`: the account it was saved to from this browser, if any. */
export type StoredPlacement = { result: PlacementResult; takenAt: string; savedFor?: string };

export function parseStoredPlacement(raw: string | null): StoredPlacement | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<StoredPlacement> | null;
    if (!v || !isPlacementResult(v.result) || typeof v.takenAt !== "string" || !Number.isFinite(Date.parse(v.takenAt))) return null;
    return { result: v.result, takenAt: v.takenAt, ...(typeof v.savedFor === "string" && v.savedFor ? { savedFor: v.savedFor } : {}) };
  } catch {
    return null;
  }
}

export function readStoredPlacement(): StoredPlacement | null {
  try {
    return parseStoredPlacement(window.localStorage.getItem(PLACEMENT_KEY));
  } catch {
    return null;
  }
}

export function writeStoredPlacement(p: StoredPlacement | null): void {
  try {
    if (p) window.localStorage.setItem(PLACEMENT_KEY, JSON.stringify(p));
    else window.localStorage.removeItem(PLACEMENT_KEY);
  } catch {
    // Storage blocked: the result stays on screen for this visit only.
  }
}

/** A local result that should go to this signed-in account: taken here and not yet saved to it. */
export function needsSaving(p: StoredPlacement | null, userId: string | null): p is StoredPlacement {
  return !!p && !!userId && p.savedFor !== userId;
}

/** The latest a takenAt time may be ahead of the server's clock, and how old it may be. */
const MAX_AHEAD_MS = 24 * 3_600_000;
const MAX_AGE_MS = 366 * 24 * 3_600_000;

/** The time to store with a result: the client's takenAt if it's plausible, else now. */
export function storedTime(takenAt: unknown, nowMs: number): string {
  const t = typeof takenAt === "string" && takenAt.length <= 40 ? Date.parse(takenAt) : Number.NaN;
  if (!Number.isFinite(t) || t > nowMs + MAX_AHEAD_MS || t < nowMs - MAX_AGE_MS) return new Date(nowMs).toISOString();
  return new Date(Math.min(t, nowMs)).toISOString();
}

// ---------- "Take the placement test" prompts (home and /lessons) ----------

/** The last account known to have a saved result in this browser (its id), so prompts hide at once. */
export const PLACEMENT_ACCOUNT_KEY = "parlons-placement-account-v1";
/** Fired on window when a result is saved to the signed-in account. */
export const PLACEMENT_SAVED_EVENT = "parlons-placement-saved";

export function rememberSavedAccount(userId: string): void {
  try {
    window.localStorage.setItem(PLACEMENT_ACCOUNT_KEY, userId);
  } catch {
    // Storage blocked: the server answers again on the next page.
  }
  window.dispatchEvent(new Event(PLACEMENT_SAVED_EVENT));
}

export function savedAccountIs(userId: string | null): boolean {
  if (!userId) return false;
  try {
    return window.localStorage.getItem(PLACEMENT_ACCOUNT_KEY) === userId;
  } catch {
    return false;
  }
}

/**
 * Whether a signed-in learner's prompts are hidden: they have access (or the check failed, as for the
 * founding-offer banner), or a saved result. A result that couldn't be read doesn't hide them.
 * Signed-out visitors always see the prompts.
 */
export function promptHidden(status: { access: boolean | "unknown"; saved: unknown }): boolean {
  return status.access !== false || (status.saved !== null && status.saved !== "unknown");
}

/**
 * Runs before paint (an inline script in the layout): with a Supabase session cookie, the prompts
 * start hidden until the browser knows whether this learner should see them, so they never flash.
 */
export const PLACEMENT_PRE_PAINT =
  `(function(){try{if(/(^|;\s*)sb-[^=;]+-auth-token(\.0)?=/.test(document.cookie))` +
  `document.documentElement.setAttribute("data-placement-check","pending");}catch(x){}})();`;
