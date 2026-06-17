import { NextResponse } from "next/server";
import { COOKIE_NAME } from "@/lib/constants";

// Page-level redirect only, for UX. Middleware runs on the Edge runtime,
// which can't run jsonwebtoken's signature check (needs Node's crypto), so
// this only checks whether the cookie is *present*. Real verification
// (signature + expiry) happens in every API route via getUserFromRequest,
// which runs in the normal Node.js runtime — that's the actual security
// boundary, not this redirect.
export function middleware(req) {
  const token = req.cookies.get(COOKIE_NAME)?.value;
  const { pathname } = req.nextUrl;

  const isAuthPage = pathname === "/login" || pathname === "/register";

  if (!token && !isAuthPage) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  if (token && isAuthPage) {
    const url = req.nextUrl.clone();
    url.pathname = "/";
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/", "/login", "/register"],
};
