"use client";

import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Menu } from "@/components/ui/menu";
import { useToast } from "@/components/ui/toast";
import { explainFailure, sendRequest } from "@/lib/send-request";

export function AccountMenu({ email }: { email: string }) {
  const showToast = useToast();

  async function signOut() {
    const failure = await sendRequest("/api/auth/sign-out");
    if (failure) {
      showToast({ title: "You are still signed in", description: explainFailure(failure).advice });
      return;
    }
    // A full page load, so nothing private is left in memory.
    window.location.replace("/sign-in");
  }

  return (
    <Menu
      items={[{ label: "Sign out", icon: "signOut", onSelect: signOut }]}
      label="Account"
      trigger={(props) => (
        <Button {...props} variant="ghost">
          <span className="sm:sr-only">Account</span>
          <span className="max-w-72 truncate max-sm:hidden">{email}</span>
          <Icon className="shrink-0 text-muted-foreground" name="chevronDown" />
        </Button>
      )}
    />
  );
}
