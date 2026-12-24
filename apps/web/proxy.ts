import { CLIENT_IP_HEADER, openPages, type SetupStep } from "@relaymark/shared";
import { NextResponse, type NextRequest } from "next/server";
import { fetchUser, getApiUrl, getWebSecretHeader } from "@/lib/api";

export const config = { matcher: ["/api/:path*", "/in/:path*", "/dashboard/:path*", "/setup/:path*", "/sign-in", "/sign-up"] };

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

// The pages someone can open right now. Anything else sends them to where they are.
function isOpen(pathname: string, step: SetupStep): boolean {
  if (pathname.startsWith("/dashboard")) return step === "done";
  return openPages[step].some((page) => pathname === `/setup/${page}`);
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  // Services send events to /in/, and the API checks who they are.
  if (pathname.startsWith("/api/") || pathname.startsWith("/in/")) return passToApi(request);

  const user = await fetchUser(request.headers.get("cookie")).catch(() => undefined);
  // If the API is down, the page itself shows what is wrong.
  if (user === undefined) return NextResponse.next();
  if (user === null) {
    const isPublic = pathname === "/sign-in" || pathname === "/sign-up";
    return isPublic ? NextResponse.next() : NextResponse.redirect(new URL("/sign-in", request.url));
  }
  if (isOpen(pathname, user.setupStep)) return NextResponse.next();
  const home = user.setupStep === "done" ? "/dashboard" : `/setup/${user.setupStep}`;
  return NextResponse.redirect(new URL(home, request.url));
}
