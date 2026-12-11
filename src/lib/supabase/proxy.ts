import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Paths that must stay reachable without a session cookie.
 * The Paystack webhook is a server-to-server POST — it carries no cookie,
 * so redirecting it to /login would silently break every payment.
 * It authenticates itself with an HMAC signature instead.
 *
 * /verify is the certificate check an employer follows from a CV. Putting a
 * login wall in front of it would defeat the point of printing the link.
 */
const PUBLIC_PATHS = [
  "/api/paystack/webhook",
  "/verify",
  // A recovery link carries its session in the URL fragment, which never
  // reaches the server. Gating this path on a cookie would bounce every
  // invited person to /login before their browser could read the token.
  "/reset-password",
];

export async function updateSession(request: NextRequest) {
  if (PUBLIC_PATHS.some((p) => request.nextUrl.pathname.startsWith(p))) {
    return NextResponse.next({ request });
  }

  let supabaseResponse = NextResponse.next({
    request,
  });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          supabaseResponse = NextResponse.next({
            request,
          });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  // IMPORTANT: Do not add logic between createServerClient and supabase.auth.getUser().
  // A simple mistake could make it very hard to debug issues with users being randomly logged out.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Redirect unauthenticated users to login
  if (
    !user &&
    !request.nextUrl.pathname.startsWith("/login") &&
    !request.nextUrl.pathname.startsWith("/auth") &&
    request.nextUrl.pathname !== "/"
  ) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  // Redirect authenticated users away from login
  if (user && request.nextUrl.pathname.startsWith("/login")) {
    const url = request.nextUrl.clone();
    url.pathname = "/training";
    return NextResponse.redirect(url);
  }

  // An invite link grants a session before a password exists. Without this
  // hold, someone can click the link, wander into the app, never choose a
  // password, and be locked out once the session lapses — the account now
  // exists, so signing up again fails with "user already registered".
  //
  // The flag rides in the JWT, so this costs no database round trip. It is
  // set when the invite goes out and cleared the moment they save.
  const owesPassword = user?.user_metadata?.must_set_password === true;
  const path = request.nextUrl.pathname;
  const exempt =
    path.startsWith("/reset-password") ||
    path.startsWith("/auth") ||
    path.startsWith("/api");

  if (user && owesPassword && !exempt) {
    const url = request.nextUrl.clone();
    url.pathname = "/reset-password";
    url.search = "";
    return NextResponse.redirect(url);
  }

  return supabaseResponse;
}
