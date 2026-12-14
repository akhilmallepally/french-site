// Who may read a dialogue: the same decision table as lib/reading-gate.ts (a free one at once; a paid
// one only after sign-in and the has_access check). The only module that creates a DialogueAccess, the
// proof lib/dialogues.ts's loadDialogueFull needs. Pure: the session and the check are passed in.
import type { AccessState } from "./entitlement.ts";
import type { DialogueAccess, DialogueMeta } from "./dialogues.ts";

export type DialogueGateDeps = {
  currentUser: () => Promise<{ id: string } | null>;
  entitlement: (userId: string) => Promise<AccessState>;
};

export type DialogueGateResult =
  | { status: "granted"; access: DialogueAccess }
  | { status: "signed-out" }
  | { status: "unpaid" }
  | { status: "unknown" };

const grant = (dialogueId: string): DialogueAccess => ({ grant: "dialogue-access", dialogueId });

export async function decideDialogueAccess(meta: Pick<DialogueMeta, "id" | "access">, deps: DialogueGateDeps): Promise<DialogueGateResult> {
  if (meta.access === "free") return { status: "granted", access: grant(meta.id) };
  if (meta.access !== "premium") return { status: "unknown" }; // a malformed access value never grants
  const user = await deps.currentUser();
  if (!user) return { status: "signed-out" };
  let state: AccessState;
  try {
    state = await deps.entitlement(user.id);
  } catch {
    state = "unknown";
  }
  if (state === "yes") return { status: "granted", access: grant(meta.id) };
  if (state === "no") return { status: "unpaid" };
  return { status: "unknown" };
}
