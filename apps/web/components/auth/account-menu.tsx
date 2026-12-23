"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Menu } from "@/components/ui/menu";
import { useToast } from "@/components/ui/toast";
import { explainFailure, sendRequest } from "@/lib/send-request";

export function AccountMenu({ email }: { email: string }) {
  const showToast = useToast();

  // The back button can bring a page back exactly as it was left. Every private
  // page has this menu, so none is shown out of date or after signing out.
  useEffect(() => {
    const reloadIfKept = ({ persisted }: PageTransitionEvent) => persisted && window.location.reload();
    window.addEventListener("pageshow", reloadIfKept);
    return () => window.removeEventListener("pageshow", reloadIfKept);
  }, []);

  async function signOut() {
    const { failure } = await sendRequest("POST", "/api/auth/sign-out");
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
