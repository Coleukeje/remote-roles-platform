"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { MARKETING_SITE_URL, MARKETING_SITE_LABEL } from "@/lib/access-constants";
import type { EmailOtpType } from "@supabase/supabase-js";

/**
 * Join with a one-time code.
 *
 * Invite emails carry a code instead of a sign-in link. Email security
 * scanners (Outlook, Gmail, school and company filters) open links to check
 * them, which used up the one-time link before the trainee ever clicked it.
 * A code can't be "pre-clicked", so it survives the inbox.
 *
 * The trainee types their email and the code, we verify it, and the proxy
 * then holds them on /reset-password until they choose a password.
 * Lives under /auth so the proxy lets signed-out visitors through.
 */
export default function JoinPage() {
  return (
    <Suspense fallback={null}>
      <JoinForm />
    </Suspense>
  );
}

function JoinForm() {
  const router = useRouter();
  const params = useSearchParams();

  const [email, setEmail] = useState(params.get("email") ?? "");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const cleanEmail = email.trim().toLowerCase();
    const token = code.replace(/\D/g, "");

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError("Enter the email address the invite was sent to.");
      return;
    }
    if (token.length < 6) {
      setError("Enter the full code from your email.");
      return;
    }

    setBusy(true);
    const supabase = createClient();

    // A first invite is type "invite". A re-invite to an account that
    // already exists goes out as a password-reset email, so its code is
    // type "recovery". Try each until one is accepted.
    const types: EmailOtpType[] = ["invite", "recovery", "email"];
    let ok = false;
    for (const type of types) {
      const { error: otpError } = await supabase.auth.verifyOtp({
        email: cleanEmail,
        token,
        type,
      });
      if (!otpError) {
        ok = true;
        break;
      }
    }
    setBusy(false);

    if (!ok) {
      setError(
        "That code didn't work. It may have expired or already been used. Ask us to resend your invite and use the newest email.",
      );
      return;
    }

    router.push("/reset-password");
  }

  return (
    <div className="relative min-h-screen bg-surface flex items-center justify-center p-4">
      <a
        href={MARKETING_SITE_URL}
        className="absolute left-6 top-6 inline-flex items-center gap-1.5 text-xs font-medium text-muted transition hover:text-ink"
      >
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="m15 18-6-6 6-6" />
        </svg>
        Back to {MARKETING_SITE_LABEL}
      </a>
      <div className="w-full max-w-md bg-white border border-surface-dim rounded-2xl p-8">
        <h1 className="font-[family-name:var(--font-display)] text-2xl font-bold text-ink mb-2 text-center">
          Join with your invite code
        </h1>
        <p className="text-sm text-muted mb-6 leading-relaxed text-center">
          Enter the email your invite was sent to and the one-time code inside
          it. Next, you&apos;ll choose your password.
        </p>

        <form onSubmit={handleSubmit} className="space-y-4 text-left">
          <div>
            <label className="block text-xs font-bold text-ink mb-1.5">Email address</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              required
              className="w-full px-3.5 py-2.5 border border-surface-dim rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-purple-500"
              placeholder="you@example.com"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-ink mb-1.5">One-time code</label>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/[^\d ]/g, "").slice(0, 12))}
              required
              className="w-full px-3.5 py-3 border border-surface-dim rounded-xl text-center text-xl font-bold tracking-[0.4em] focus:outline-none focus:ring-2 focus:ring-purple-500"
              placeholder="000000"
            />
          </div>

          {error && (
            <p className="text-sm text-red-600 bg-red-50 px-3 py-2 rounded-lg">{error}</p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full bg-purple-600 hover:bg-purple-700 disabled:opacity-60 text-white font-bold text-sm px-6 py-3 rounded-xl transition-colors"
          >
            {busy ? "Checking…" : "Continue"}
          </button>
        </form>

        <p className="mt-6 text-xs text-muted text-center leading-relaxed">
          Already set your password?{" "}
          <a href="/login" className="font-bold text-purple-600 hover:text-purple-700">
            Sign in
          </a>
        </p>
      </div>
    </div>
  );
}
