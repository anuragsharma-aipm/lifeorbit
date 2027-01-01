import { type NextRequest, NextResponse } from "next/server";

const dev = process.env.NODE_ENV === "development";

// A fresh nonce for every page. Next.js copies it onto its own scripts, and layout.tsx puts it on the
// theme script, so 'unsafe-inline' is no longer needed and injected markup cannot run a script.
function policy(nonce: string): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    `connect-src 'self'${dev ? " ws:" : ""}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

export function middleware(request: NextRequest) {
  const nonce = btoa(crypto.randomUUID());
  const csp = policy(nonce);
  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("content-security-policy", csp); // Next.js reads this one to nonce its own scripts
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  // Pages only: not the API proxy, and not files that are already built and served as-is.
  matcher: ["/((?!api|_next/static|_next/image|icon.svg|manifest.webmanifest|.*\\.png$).*)"],
};
