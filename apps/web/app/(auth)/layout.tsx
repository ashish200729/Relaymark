import { DeliveryPath } from "@/components/events/delivery-path";
import { Painting } from "@/components/landing/painting";
import { payment } from "@/components/landing/sample-event";
import { SplitLayout } from "@/components/ui/split-layout";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <SplitLayout
      art={<Painting className="object-[33%_100%] lg:object-[24%_100%]" name="storm" preload sizes="(max-width: 1024px) 1200px, 160vh" />}
      aside={
        <section aria-label="Sample event" className="enter-far w-full max-w-md rounded-2xl bg-card p-6 shadow-float max-lg:hidden">
          <div className="mb-5 flex items-baseline justify-between gap-4 border-b pb-4">
            <p className="truncate font-mono text-ui">{payment.type}</p>
            <p className="shrink-0 text-ui text-muted-foreground">Sample</p>
          </div>
          <DeliveryPath event={payment} />
        </section>
      }
    >
      {/* Held from the top, so the heading stays put when a message appears. */}
      <main className="mx-auto flex w-full flex-1 flex-col px-5 pt-12 pb-10 sm:max-w-[24rem] sm:pt-24 lg:pt-[max(2.5rem,21vh)]">
        {children}
      </main>
    </SplitLayout>
  );
}
