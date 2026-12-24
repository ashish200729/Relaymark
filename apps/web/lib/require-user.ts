import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { fetchConnections, fetchSetup, fetchUser } from "./api";

// Call one of these wherever private data is read, not only at the top of a page.
export const requireUser = cache(async () => {
  const user = await fetchUser((await headers()).get("cookie"));
  return user ?? redirect("/sign-in");
});

export const requireConnections = cache(async () => {
  const connections = await fetchConnections((await headers()).get("cookie"));
  return connections ?? redirect("/sign-in");
});

export const requireSetup = cache(async () => {
  const setup = await fetchSetup((await headers()).get("cookie"));
  return setup ?? redirect("/sign-in");
});
