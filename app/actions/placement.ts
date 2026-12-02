"use server";
// The placement test's result on the learner's own profile (migration 0017). Called by the browser
// only when it holds a session cookie, so signed-out visitors make no call and send nothing.
// - The user comes from the session (getCurrentUser verifies it with the auth server), never from
//   the payload; writes use the learner's own session client, so RLS ("profiles: update own") applies.
// - Only the level and the time are stored; the answers never leave the browser.
// - Logs carry error codes only, never inputs.
import { getCurrentUser } from "@/lib/current-user";
import { isPlacementResult, storedTime, type PlacementResult } from "@/lib/placement-store";
import { hasActiveEntitlement } from "@/lib/purchases";
import { createClient } from "@/lib/supabase/server";

export type SavedPlacement = { result: PlacementResult; takenAt: string };

function logCode(where: string, error: unknown): void {
  const code = (error as { code?: unknown } | null)?.code;
  console.warn(`[placement] ${where} failed, code:`, typeof code === "string" && code ? code : "unknown");
}

function fromRow(row: { placement_level?: unknown; placement_taken_at?: unknown } | null | undefined): SavedPlacement | null {
  if (!row || !isPlacementResult(row.placement_level) || typeof row.placement_taken_at !== "string") return null;
  return { result: row.placement_level, takenAt: new Date(row.placement_taken_at).toISOString() };
}

export type PlacementStatus =
  | { signedIn: false }
  | {
      signedIn: true;
      userId: string;
      /** "unknown" when the check failed (Prompt 80): callers hide prompts, as for access. */
      access: boolean | "unknown";
      /** The saved result, null when none, "unknown" when it couldn't be read. */
      saved: SavedPlacement | null | "unknown";
    };

/** The signed-in learner's access and saved result. Writes nothing. */
export async function getPlacementStatusAction(): Promise<PlacementStatus> {
  const user = await getCurrentUser();
  if (!user) return { signedIn: false };
  const [access, saved] = await Promise.all([
    hasActiveEntitlement(user.id, "lessons").then((s) => (s === "unknown" ? ("unknown" as const) : s === "yes")),
    readSaved(user.id),
  ]);
  return { signedIn: true, userId: user.id, access, saved };
}

async function readSaved(userId: string): Promise<SavedPlacement | null | "unknown"> {
  try {
    const supabase = await createClient();
    if (!supabase) return "unknown";
    const { data, error } = await supabase.from("profiles").select("placement_level, placement_taken_at").eq("id", userId).maybeSingle();
    if (error) {
      logCode("read", error);
      return "unknown";
    }
    return fromRow(data);
  } catch (error) {
    logCode("read", error);
    return "unknown";
  }
}

export type SavePlacementReply =
  | { status: "saved"; userId: string; saved: SavedPlacement }
  | { status: "signed-out" | "invalid" | "unavailable" };

/**
 * Saves a result to the learner's own profile. A result taken earlier than the one already saved
 * doesn't replace it (a browser signing in later with an older result); the newer one is returned.
 */
export async function savePlacementAction(input: unknown): Promise<SavePlacementReply> {
  const { result, takenAt } = (typeof input === "object" && input !== null ? input : {}) as { result?: unknown; takenAt?: unknown };
  if (!isPlacementResult(result)) return { status: "invalid" };
  const user = await getCurrentUser();
  if (!user) return { status: "signed-out" };
  try {
    const supabase = await createClient();
    if (!supabase) return { status: "signed-out" };
    const at = storedTime(takenAt, Date.now());
    const { data, error } = await supabase
      .from("profiles")
      .update({ placement_level: result, placement_taken_at: at })
      .eq("id", user.id)
      .or(`placement_taken_at.is.null,placement_taken_at.lte."${at}"`)
      .select("placement_level, placement_taken_at");
    if (error) {
      logCode("save", error);
      return { status: "unavailable" };
    }
    const written = fromRow(data?.[0]);
    if (written) return { status: "saved", userId: user.id, saved: written };
    // Nothing written: a newer result is already saved (or the profile is missing).
    const current = await readSaved(user.id);
    if (current && current !== "unknown") return { status: "saved", userId: user.id, saved: current };
    return { status: "unavailable" };
  } catch (error) {
    logCode("save", error);
    return { status: "unavailable" };
  }
}
