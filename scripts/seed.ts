// Makes a demo account with a project, four sources and some events, and prints
// how to get in. One of its two apps is offline, to show what happens then. Relaymark has to be running. Every run makes a new account.
import type { Connections } from "@relaymark/shared";
import { createRandom } from "@relaymark/shared/samples";
import { makeMoments, openShop } from "./lib/shop.ts";

const EVENTS = 40;
const webUrl = process.argv[2] ?? process.env.WEB_URL ?? "http://localhost:3000";

const shop = await openShop(webUrl);
const { destinations } = await shop.request<Connections>("GET", "connections");
const emails = destinations.find(({ name }) => name === "Emails");
if (!emails) throw new Error("There is no destination called Emails");
await shop.request("PATCH", `destinations/${emails.id}`, { behaviour: "offline" });

let saved = 0;
for (const moment of makeMoments(createRandom(Date.now()), EVENTS)) {
  if (await shop.send(moment.kind, shop.sign(moment))) saved += 1;
}

console.log(`
  Sign in   ${new URL("/sign-in", webUrl).href}
  Email     ${shop.email}
  Password  ${shop.password}

  Webhook addresses`);
for (const [kind, address] of shop.addresses) console.log(`  ${kind.padEnd(9)} ${address}`);
console.log(`\n  ${saved} of ${EVENTS} sample events were saved.

  "Emails" is offline, so its events are tried again and again. Set it to "Works"
  and watch them arrive: ${new URL(`/dashboard/destinations/${emails.id}`, webUrl).href}
`);
if (saved < EVENTS) process.exitCode = 1;
