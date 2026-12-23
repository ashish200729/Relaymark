import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { fetchUser } from "./api";

// Call this wherever private data is read, not only at the top of a page.
export const requireUser = cache(async () => {
  const user = await fetchUser((await headers()).get("cookie"));
  return user ?? redirect("/sign-in");
});
