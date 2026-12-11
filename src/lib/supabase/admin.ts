import { createClient } from "@supabase/supabase-js";

// Admin client uses service role key — bypasses RLS.
// ONLY use server-side (API routes, server actions). Never expose to the browser.
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceRoleKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY env vars",
    );
  }

  return createClient(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      // Invite and recovery links are minted here, on the server, but
      // clicked in someone else's browser. PKCE would put the code
      // verifier on this machine and leave the recipient unable to
      // complete the exchange — the link then dead-ends on /login.
      // Implicit returns the session in the URL fragment instead, which
      // the recipient's own browser can pick up.
      flowType: "implicit",
    },
  });
}
