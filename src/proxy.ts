import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";

// Reachable without a session; an already-authenticated visitor gets bounced
// away from these (no reason to show a logged-in user the login form).
const AUTH_ONLY_PATHS = ["/login", "/signup"];
// Reachable regardless of auth state. "/" is the public marketing/landing
// page — page.tsx itself still redirects a signed-in visitor onward to
// their dashboard/admin console, so this only needs to stop the middleware
// from bouncing a *signed-out* visitor to /login before they ever see it.
// The rest (/terms etc.) are reachable either way because a logged-in
// customer re-reading a policy later shouldn't get redirected away from it.
const ALWAYS_PUBLIC_PATHS = ["/", "/terms", "/privacy", "/refund-policy", "/faq"];

function matchesPath(pathname: string, paths: string[]) {
  return paths.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}

export async function proxy(request: NextRequest) {
  const response = NextResponse.next({ request: { headers: request.headers } });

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
  const isMfaPath = pathname.startsWith("/login/mfa");

  if (!isAuthenticated && !isAuthOnlyPath && !isAlwaysPublicPath && !isMfaPath) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  if (isAuthenticated) {
    if (isAuthOnlyPath) {
      return NextResponse.redirect(new URL("/", request.url));
    }

    // MFA Challenge enforcement for users with active TOTP factor
    if (!isMfaPath && !isAlwaysPublicPath) {
      try {
        const { data: assurance } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
        if (assurance && assurance.currentLevel === "aal1" && assurance.nextLevel === "aal2") {
          const mfaUrl = new URL("/login/mfa", request.url);
          mfaUrl.searchParams.set("next", pathname);
          return NextResponse.redirect(mfaUrl);
        }
      } catch (err) {
        // Fail open deliberately — a transient lookup error shouldn't lock every
        // authenticated user out of the dashboard. Logged so a real outage of this
        // check (which would otherwise silently skip aal2 enforcement) is visible.
        console.error("MFA assurance level lookup failed in middleware:", err);
      }
    }
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
