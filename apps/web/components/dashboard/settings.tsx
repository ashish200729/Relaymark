"use client";

import { checkName, type Setup } from "@relaymark/shared";
import { useRouter } from "next/navigation";
import { useSyncExternalStore } from "react";
import { useSignOut } from "@/components/auth/use-sign-out";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import { sendRequest } from "@/lib/send-request";
import { getTheme, setTheme, subscribeToTheme } from "@/lib/theme";
import { Intro } from "./intro";
import { SavedField } from "./saved-field";
import { Section } from "./section";
import { useWorkspace } from "./workspace/workspace";

const themes = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
] as const;

export function Settings() {
  const router = useRouter();
  const { email, projectName } = useWorkspace();
  const theme = useSyncExternalStore(subscribeToTheme, getTheme, () => "light" as const);
  const signOut = useSignOut();

  async function saveName(name: string) {
    const { failure } = await sendRequest<Setup>("PUT", "/api/setup/project", { name });
    // The sidebar shows the name too.
    if (!failure) router.refresh();
    return failure;
  }

  return (
    <div>
      <div className="mb-9">
        <Intro title="Settings" />
      </div>
      <Section note="The name you see at the top of the sidebar." title="Project">
        <SavedField check={checkName} label="Name" save={saveName} saved={projectName} />
      </Section>
      <Section note="Kept in this browser only." title="Theme">
        <Segmented label="Theme" onChange={setTheme} options={themes} value={theme} />
      </Section>
      <Section note="You sign in with this email." title="Account">
        <div className="flex items-center justify-between gap-4">
          <p className="min-w-0 truncate text-sm">{email}</p>
          <Button icon="signOut" onClick={signOut}>
            Sign out
          </Button>
        </div>
      </Section>
    </div>
  );
}
