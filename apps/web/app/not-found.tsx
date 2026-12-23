import type { Metadata } from "next";
import { SiteFooter } from "@/components/landing/site-footer";
import { SiteHeader } from "@/components/landing/site-header";
import { ButtonLink } from "@/components/ui/button";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col items-center justify-center px-5 py-28 text-center">
        <h1 className="text-[2.5rem]/[1.05] font-medium tracking-[-0.04em] sm:text-6xl/[1.04]">This page isn’t here.</h1>
        <p className="mt-5 max-w-md text-lg/7 text-balance text-soft-foreground">
          The address may be mistyped, or the page may have moved.
        </p>
        <ButtonLink className="mt-8" href="/" size="lg" variant="primary">
          Go to the home page
        </ButtonLink>
      </main>
      <SiteFooter />
    </>
  );
}
