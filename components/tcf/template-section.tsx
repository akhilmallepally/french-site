// One sentence-frame template of the TCF section: title, level and the frames. Server component;
// the choices and the Listen button are the client part (components/tcf/frames.tsx).
import { Frames } from "@/components/tcf/frames";
import type { TcfTemplate } from "@/lib/tcf";

export function TemplateSection({ t }: { t: TcfTemplate }) {
  return (
    <section className="mt-8" data-testid="tcf-template">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="font-serif text-2xl font-semibold">{t.title}</h2>
        <span className="rounded-full border border-border bg-background px-2.5 py-0.5 text-xs font-medium text-muted">{t.level}</span>
        {t.access === "free" && <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-900">Free</span>}
      </div>
      <Frames frames={t.frames} slow={false} />
    </section>
  );
}
