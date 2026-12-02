"use client";
// Saves a placement result taken on this browser while signed out to the account that signs in
// later, on whichever page the sign-in lands (Prompt 97). Does nothing (no call) unless the browser
// holds both a signed-in session and a result not yet saved to that account. /placement saves it
// itself, so it's skipped there.
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { savePlacementAction } from "@/app/actions/placement";
import { needsSaving, readStoredPlacement, rememberSavedAccount, writeStoredPlacement } from "@/lib/placement-store";
import { sessionUser } from "@/lib/review-access";

export function PlacementSync() {
  const onPlacement = usePathname() === "/placement";
  useEffect(() => {
    if (onPlacement) return;
    const user = sessionUser();
    const local = readStoredPlacement();
    if (!needsSaving(local, user)) return;
    savePlacementAction({ result: local.result, takenAt: local.takenAt })
      .then((r) => {
        if (r.status !== "saved") return;
        writeStoredPlacement({ ...local, savedFor: r.userId });
        rememberSavedAccount(r.userId);
      })
      .catch(() => {});
  }, [onPlacement]);
  return null;
}
