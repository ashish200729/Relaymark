import { Suspense, type ReactNode } from "react";
import { AccountMenu } from "@/components/auth/account-menu";
import { Painting } from "@/components/landing/painting";
import { SetupMain } from "@/components/setup/setup-main";
import { SetupMap } from "@/components/setup/setup-map";
import { SetupProvider } from "@/components/setup/setup-provider";
import { SplitLayout } from "@/components/ui/split-layout";
import { requireSetup, requireUser } from "@/lib/require-user";

const art = <Painting className="object-[80%_100%] lg:object-bottom" name="shore" preload sizes="(max-width: 1024px) 1200px, 160vh" />;

async function LoadedSetup({ children }: { children: ReactNode }) {
  const [{ email }, setup] = await Promise.all([requireUser(), requireSetup()]);
  return (
    <SetupProvider saved={setup}>
      <SplitLayout art={art} aside={<SetupMap />} controls={<AccountMenu email={email} />}>
        <SetupMain>{children}</SetupMain>
      </SplitLayout>
    </SetupProvider>
  );
}

// proxy.ts decides which of these pages someone may open. This layout stays in
// place between them, so the line and the map move instead of starting again.
export default function SetupLayout({ children }: LayoutProps<"/setup">) {
  return (
    <Suspense fallback={<SplitLayout art={art}>{null}</SplitLayout>}>
      <LoadedSetup>{children}</LoadedSetup>
    </Suspense>
  );
}
