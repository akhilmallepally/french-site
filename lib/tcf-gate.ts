// Who may read paid TCF content: the same decision table as lib/dialogue-gate.ts (a free item at
// once; paid content only after sign-in and the has_access check). The only module that creates a
// TcfAccess, the proof lib/tcf.ts's loadTcfFull needs. Pure: the session and the check are passed in.
import type { AccessState } from "./entitlement.ts";
import { TCF_ALL, type TcfAccess, type TcfAccessLevel } from "./tcf.ts";

export type TcfGateDeps = {
  currentUser: () => Promise<{ id: string } | null>;
  entitlement: (userId: string) => Promise<AccessState>;
};

export type TcfGateResult =
  | { status: "granted"; access: TcfAccess }
  | { status: "signed-out" }
  | { status: "unpaid" }
  | { status: "unknown" };

/** One item, or a page that needs the whole section: { id: TCF_ALL, access: "premium" }. */
export type TcfTarget = { id: string; access: TcfAccessLevel };

const grant = (scope: string): TcfAccess => ({ grant: "tcf-access", scope });

export async function decideTcfAccess(target: TcfTarget, deps: TcfGateDeps): Promise<TcfGateResult> {
  // The whole section is never free: a "free" target can't ask for it.
  if (target.access === "free") return target.id === TCF_ALL ? { status: "unknown" } : { status: "granted", access: grant(target.id) };
  if (target.access !== "premium") return { status: "unknown" }; // a malformed access value never grants
  const user = await deps.currentUser();
  if (!user) return { status: "signed-out" };
  let state: AccessState;
  try {
    state = await deps.entitlement(user.id);
  } catch {
    state = "unknown";
  }
  if (state === "yes") return { status: "granted", access: grant(target.id) };
  if (state === "no") return { status: "unpaid" };
  return { status: "unknown" };
}
