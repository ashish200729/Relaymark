import Link from "next/link";
import { Logo } from "@/components/ui/logo";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { sections } from "./links";

export function SiteHeader() {
  return (
    <header className="relative z-20 mx-auto flex h-16 w-full max-w-6xl items-center justify-between px-5">
      <Link aria-label="Relaymark, home" className="touch-target inline-flex rounded-lg" href="/">
        <Logo />
      </Link>
      <div className="-mr-2.25 flex items-center gap-3 sm:gap-5">
        <nav aria-label="Main" className="flex gap-7 text-sm text-soft-foreground max-sm:hidden">
          {sections.map((section) => (
            <Link
              className="touch-target rounded-sm transition-colors duration-150 hover:text-foreground"
              href={section.href}
              key={section.href}
            >
              {section.label}
            </Link>
          ))}
        </nav>
        <ThemeToggle />
      </div>
    </header>
  );
}
