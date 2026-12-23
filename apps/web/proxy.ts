import { CLIENT_IP_HEADER } from "@relaymark/shared";
import { NextResponse, type NextRequest } from "next/server";
import { fetchUser, getApiUrl, getWebSecretHeader } from "@/lib/api";

export const config = { matcher: ["/api/:path*", "/dashboard/:path*", "/sign-in", "/sign-up"] };

// The browser only ever talks to this site, so the session cookie belongs to it
// and no other site needs to be allowed in.
function passToApi(request: NextRequest) {
  const headers = new Headers(request.headers);
  // The host in front of us adds the address it saw to the end of the list.
  // Anything before that came from the visitor and could be made up.
  headers.set(CLIENT_IP_HEADER, request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() ?? "");
  headers.set(...getWebSecretHeader());
  const { pathname, search } = request.nextUrl;
  return NextResponse.rewrite(getApiUrl(pathname + search), { request: { headers } });
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (pathname.startsWith("/api/")) return passToApi(request);

  // If the API is down, the page itself shows what is wrong.
  const user = await fetchUser(request.headers.get("cookie")).catch(() => undefined);
  const isPrivate = pathname.startsWith("/dashboard");
  if (isPrivate && user === null) return NextResponse.redirect(new URL("/sign-in", request.url));
  if (!isPrivate && user) return NextResponse.redirect(new URL("/dashboard", request.url));
  return NextResponse.next();
}
