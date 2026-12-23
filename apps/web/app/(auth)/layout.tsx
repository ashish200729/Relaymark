import Link from "next/link";
import { DeliveryPath } from "@/components/events/delivery-path";
import { Painting } from "@/components/landing/painting";
import { payment } from "@/components/landing/sample-event";
import { Logo } from "@/components/ui/logo";
import { ThemeToggle } from "@/components/ui/theme-toggle";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex flex-1 flex-col lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
      <div className="flex flex-col">
        <header className="flex h-16 items-center justify-between px-5 lg:px-8">
          <Link aria-label="Relaymark, home" className="touch-target inline-flex rounded-lg" href="/">
            <Logo />
          </Link>
          <ThemeToggle />
        </header>
        {/* Held from the top, so the heading stays put when a message appears. */}
        <main className="mx-auto flex w-full flex-1 flex-col px-5 pt-12 pb-10 sm:max-w-[24rem] sm:pt-24 lg:pt-[max(2.5rem,21vh)]">
          {children}
        </main>
      </div>
      {/* Beside the form on a wide screen, and fading in below it on a narrow one. */}
      <div className="relative isolate flex min-h-48 flex-1 items-start justify-center max-lg:mask-t-from-40% lg:m-3 lg:ml-0 lg:overflow-hidden lg:rounded-3xl lg:p-8 lg:pt-[16vh]">
        <div aria-hidden="true" className="absolute inset-0 -z-10 overflow-hidden">
          <Painting className="object-[33%_100%] lg:object-[24%_100%]" name="storm" preload sizes="(max-width: 1024px) 1200px, 160vh" />
        </div>
        <section aria-label="Sample event" className="enter-far w-full max-w-md rounded-2xl bg-card p-6 shadow-float max-lg:hidden">
          <div className="mb-5 flex items-baseline justify-between gap-4 border-b pb-4">
            <p className="truncate font-mono text-ui">{payment.type}</p>
            <p className="shrink-0 text-ui text-muted-foreground">Sample</p>
          </div>
          <DeliveryPath event={payment} />
        </section>
      </div>
    </div>
  );
}
