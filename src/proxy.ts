import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";

// Reachable without a session; an already-authenticated visitor gets bounced
// away from these (no reason to show a logged-in user the login form).
const AUTH_ONLY_PATHS = ["/login", "/signup", "/verify-email", "/forgot-password", "/reset-password"];
// Reachable regardless of auth state. "/" is the public marketing/landing
// page — page.tsx itself still redirects a signed-in visitor onward to
// their dashboard/admin console, so this only needs to stop the middleware
// from bouncing a *signed-out* visitor to /login before they ever see it.
// The rest (/terms etc.) are reachable either way because a logged-in
// customer re-reading a policy later shouldn't get redirected away from it.
// /api/cron has no user session (pg_cron / Vercel Cron call it); the route
// itself rejects anything without the CRON_SECRET bearer token. /pay/<token>
// is a customer's payment page, opened from WhatsApp without logging in;
// the page itself verifies the signed token.
const ALWAYS_PUBLIC_PATHS = ["/", "/hi", "/mr", "/marg-alternative", "/sitemap.xml", "/robots.txt", "/llms.txt", "/terms", "/privacy", "/faq", "/manifest.webmanifest", "/api/cron", "/pay", "/api/razorpay/webhook", "/desktop/sign-in", "/desktop/complete", "/api/desktop/auth-code", "/api/desktop/ping", "/download/windows"];

// The Hindi and Marathi landing pages are chosen by their address, not by the language cookie.
const PATH_LOCALES: Record<string, string> = { "/hi": "hi", "/mr": "mr" };

function matchesPath(pathname: string, paths: string[]) {
  return paths.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}

export async function proxy(request: NextRequest) {
  // Never trust a client-sent value: the header is set here from the address only.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.delete("x-path-locale");
  const pathLocale = PATH_LOCALES[request.nextUrl.pathname.replace(/\/+$/, "")];
  if (pathLocale) requestHeaders.set("x-path-locale", pathLocale);
  const response = NextResponse.next({ request: { headers: requestHeaders } });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  let isAuthenticated = false;
  try {
    const { data, error } = await supabase.auth.getClaims();
    isAuthenticated = Boolean(!error && data?.claims);
  } catch {
    isAuthenticated = false;
  }
  const { pathname } = request.nextUrl;
  const isAuthOnlyPath = matchesPath(pathname, AUTH_ONLY_PATHS);
  const isAlwaysPublicPath = matchesPath(pathname, ALWAYS_PUBLIC_PATHS);

  if (!isAuthenticated && !isAuthOnlyPath && !isAlwaysPublicPath) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  if (isAuthenticated && isAuthOnlyPath) {
    // getClaims only checks the token itself (signature + expiry), so an account that was deleted keeps looking signed in
    // until the token runs out (up to an hour), and "Start free trial" would bounce to the home page forever. Ask the
    // server whether the user still exists; if it clearly does not, drop the stale session and show the page.
    // A temporary outage (no clear "gone" answer) keeps the old behaviour so a real session is never cleared by mistake.
    try {
      const { data: userData, error: userError } = await supabase.auth.getUser();
      const gone =
        !!userError &&
        (userError.status === 401 || userError.status === 403 || userError.status === 404 || /not exist|not found|invalid|expired/i.test(userError.message ?? ""));
      if (gone || (!userError && !userData?.user)) {
        await supabase.auth.signOut({ scope: "local" });
        return response;
      }
    } catch {
      /* could not check: fall through to the normal redirect */
    }
    return NextResponse.redirect(new URL("/", request.url));
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
