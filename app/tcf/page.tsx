import { notFound, redirect } from "next/navigation";
import { TCF_SPEAKING, tcfVisible } from "@/lib/tcf";

// /tcf redirects to the speaking section for now (a temporary redirect, 307): it becomes a hub when a
// writing section exists (docs/plans/tcf.md). Before launch it's a 404 like every TCF URL.
export default function TcfPage() {
  if (!tcfVisible()) notFound(); // the proxy answers 404 first (lib/known-paths.ts)
  redirect(TCF_SPEAKING);
}
