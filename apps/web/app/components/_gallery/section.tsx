import type { ReactNode } from "react";

export function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={`${id}-title`} className="scroll-mt-8 border-t pt-8 pb-16" id={id}>
      <h2 className="text-2xl font-medium tracking-tight" id={`${id}-title`}>
        {title}
      </h2>
      <div className="mt-8 flex flex-col gap-10">{children}</div>
    </section>
  );
}

export function Example({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <h3 className="text-sm font-medium">{title}</h3>
      {note && <p className="mt-0.5 max-w-[64ch] text-ui text-muted-foreground">{note}</p>}
      <div className="mt-4">{children}</div>
    </div>
  );
}
