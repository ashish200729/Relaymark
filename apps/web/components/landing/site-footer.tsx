import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "@/components/ui/icon";
import { Logo } from "@/components/ui/logo";
import { paintingPages, retryDocs, sections } from "./links";

const link =
  "group/link inline-flex min-h-6 items-center gap-1 rounded-sm text-soft-foreground transition-colors duration-150 hover:text-foreground";

function Column({ title, className, children }: { title: string; className?: string; children: ReactNode }) {
  return (
    <div className={className}>
      <h2 className="text-ui text-muted-foreground">{title}</h2>
      <ul className="mt-3 flex flex-col gap-2 text-sm">{children}</ul>
    </div>
  );
}

function OutsideLink({ href, children }: { href: string; children: string }) {
  return (
    <li>
      <a className={link} href={href} rel="noreferrer" target="_blank">
        {children}
        <Icon
          className="shrink-0 text-muted-foreground transition-[translate,color] duration-300 ease-spring group-hover/link:translate-x-0.5 group-hover/link:-translate-y-0.5 group-hover/link:text-foreground"
          name="arrowOut"
          size={14}
        />
        <span className="sr-only">, opens in a new tab</span>
      </a>
    </li>
  );
}

export function SiteFooter() {
  return (
    <footer className="mx-auto w-full max-w-6xl px-5 pt-16 pb-8 sm:pt-20">
      <div className="grid gap-x-8 gap-y-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div>
          <Logo />
          <p className="mt-4 max-w-72 text-sm text-pretty text-soft-foreground">
            Saves every webhook, then delivers it when your app is ready.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-x-8 gap-y-10 sm:grid-cols-3">
          <Column title="Overview">
            {sections.map((section) => (
              <li key={section.href}>
                <Link className={link} href={section.href}>
                  {section.label}
                </Link>
              </li>
            ))}
          </Column>
          <Column title="Retry rules">
            {Object.entries(retryDocs).map(([name, href]) => (
              <OutsideLink href={href} key={name}>
                {`${name} docs`}
              </OutsideLink>
            ))}
          </Column>
          <Column className="max-sm:col-span-2" title="Paintings">
            {Object.entries(paintingPages).map(([name, href]) => (
              <OutsideLink href={href} key={name}>
                {name}
              </OutsideLink>
            ))}
          </Column>
        </div>
      </div>
      <div className="mt-14 flex flex-col gap-2 border-t pt-6 text-ui text-muted-foreground sm:mt-20 sm:flex-row sm:justify-between">
        <p>© 2026 Relaymark</p>
        <p>Paintings by John Frederick Kensett, 1872. The Met, public domain.</p>
      </div>
    </footer>
  );
}
