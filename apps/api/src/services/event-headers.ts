import type { IncomingHttpHeaders } from "node:http";

// Could let someone sign in somewhere. Never saved.
const CREDENTIAL = /authorization|cookie|token|secret|password|credential|api-?key|(^|-)auth(-|$)/;
// Written by the servers in between, about the connection and not about the event.
const TRANSPORT =
  /^(host|connection|keep-alive|content-length|transfer-encoding|te|trailer|upgrade|expect|via|forwarded|cdn-loop|x-real-ip|x-client-ip|(proxy|x-forwarded|x-middleware|x-invoke|x-nextjs|x-vercel|cf)-.*)$/;
// Proves who sent the event. Saved, because an app may want to check it again
// when the event is delivered, but nobody needs to see it.
const SIGNATURE = /signature|hmac/;

const keep = (headers: Record<string, string>, isWanted: (name: string) => boolean) =>
  Object.fromEntries(Object.entries(headers).filter(([name]) => isWanted(name)));

export function getHeadersToSave(headers: IncomingHttpHeaders): Record<string, string> {
  const all = Object.fromEntries(
    Object.entries(headers).flatMap(([name, value]) => (value === undefined ? [] : [[name, [value].flat().join(", ")]])),
  );
  return keep(all, (name) => !CREDENTIAL.test(name) && !TRANSPORT.test(name));
}

export const getHeadersToShow = (saved: Record<string, string>) => keep(saved, (name) => !SIGNATURE.test(name));
