// Whether the site has any dialogue yet, from the generated list of pages (npm run build:known-paths,
// run by the build). The header, the pricing cards and the /dialogues pages all read this.
import known from "@/lib/generated/known-paths.json";
import { hasDialogues, type KnownPaths } from "@/lib/known-paths";

export const HAS_DIALOGUES = hasDialogues(known as KnownPaths);
