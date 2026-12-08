import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { PlacementTest } from "@/components/placement-test";

export const metadata: Metadata = pageMetadata({
  title: "French placement test",
  description: "A free 10-minute French placement test, from A1 to C1, that suggests the level to start at.",
  path: "/placement",
});

// Static: the test, its scoring and the questions run in the browser (components/placement-test.tsx).
export default function PlacementPage() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-14">
      <h1 className="font-serif text-4xl font-semibold tracking-tight">Placement test</h1>
      <p className="mt-2 max-w-2xl text-muted">
        Not sure where to start? Answer a few short questions and get a suggested starting level, from A1 to C1 or above.
        It&apos;s free.
      </p>
      <PlacementTest />
    </main>
  );
}
