"use client";

import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Menu } from "@/components/ui/menu";
import { useSignOut } from "./use-sign-out";

export function AccountMenu({ email }: { email: string }) {
  const signOut = useSignOut();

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
