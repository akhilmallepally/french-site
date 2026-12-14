// The parts of a "common mistake" page (docs/plans/mistakes-and-dialogues.md, section 1.3). Server
// components: every page is free and prerendered.
import { MDXRemote } from "next-mdx-remote/rsc";
import remarkGfm from "remark-gfm";
import { ListenButton, SlowSwitch } from "@/components/listen";
import type { Mistake, MistakeExample } from "@/lib/mistakes";

const PROSE =
  "prose prose-lg max-w-none prose-headings:font-serif prose-headings:font-semibold prose-headings:text-foreground prose-p:text-foreground prose-li:text-foreground prose-strong:text-foreground prose-td:text-foreground prose-th:text-foreground";

function Prose({ source }: { source: string }) {
  return (
    <div className={`${PROSE} mt-8`}>
      <MDXRemote source={source} options={{ mdxOptions: { remarkPlugins: [remarkGfm] } }} />
    </div>
  );
}

/** The wrong form struck through, then the right one. */
export function WrongRight({ wrong, right }: { wrong: string; right: string }) {
  return (
    <>
      <span className="sr-only">Wrong: </span>
      <del className="text-muted decoration-rose-700/70">{wrong}</del>{" "}
      <span className="sr-only">Right: </span>
      <span>{right}</span>
    </>
  );
}

function Examples({ examples }: { examples: MistakeExample[] }) {
  return (
    <section aria-labelledby="examples-heading" className="mt-10">
      <div className="flex min-h-10 items-center justify-between gap-2">
        <h2 id="examples-heading" className="font-serif text-2xl font-semibold">
          Examples
        </h2>
        <SlowSwitch />
      </div>
      <ul className="mt-3 divide-y divide-border rounded-2xl border border-border bg-card">
        {examples.map((e) => (
          <li key={e.fr} className="flex items-start justify-between gap-3 px-5 py-3">
            <div>
              <p lang="fr" className="font-serif text-lg">
                {e.fr}
              </p>
              <p className="text-sm text-muted">{e.en}</p>
            </div>
            <span className="h-10 w-10 shrink-0">
              <ListenButton text={e.fr} />
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Why it happens and the rule, then the examples, then the near misses. */
export function MistakeBody({ mistake }: { mistake: Mistake }) {
  const at = mistake.body.indexOf("## Near misses");
  return (
    <>
      <Prose source={mistake.body.slice(0, at)} />
      <Examples examples={mistake.examples} />
      <Prose source={mistake.body.slice(at)} />
    </>
  );
}
