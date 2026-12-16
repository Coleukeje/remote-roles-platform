"use client";

import { useCallback, useEffect, useState } from "react";
import { formatName, validateName } from "@/lib/name-format";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { curriculum } from "@/data/curriculum";
import { ALLOWED_MISSING } from "@/lib/certificates";

const TOTAL = curriculum.reduce(
  (s, w) => s + w.days.reduce((sd, d) => sd + d.lessons.length, 0),
  0,
);

type CertStatus = "none" | "pending" | "approved" | "revoked";

export default function CertificatePage() {
  const [loading, setLoading] = useState(true);
  const [completed, setCompleted] = useState(0);
  const [status, setStatus] = useState<CertStatus>("none");
  const [code, setCode] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [requesting, setRequesting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [confirmedName, setConfirmedName] = useState("");
  const [nameTouched, setNameTouched] = useState(false);

  const load = useCallback(async () => {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return setLoading(false);

    const [{ data: rows }, { data: cert }, { data: profile }] = await Promise.all([
      supabase.from("lesson_progress").select("lesson_id").eq("user_id", user.id).eq("completed", true),
      supabase.from("certificates").select("code, status").eq("user_id", user.id).neq("status", "revoked").maybeSingle(),
      supabase.from("profiles").select("full_name").eq("id", user.id).maybeSingle(),
    ]);

    setCompleted(rows?.length ?? 0);
    setStatus((cert?.status as CertStatus) ?? "none");
    setCode(cert?.code ?? null);
    const stored =
      (profile?.full_name as string) ?? (user.user_metadata?.full_name as string) ?? "";
    setName(stored);
    // Seed the confirmation box with our best guess, already tidied up.
    setConfirmedName((prev) => (prev ? prev : formatName(stored)));
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function request() {
    setRequesting(true);
    setMessage(null);
    const res = await fetch("/api/certificate/request", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: confirmedName }),
    });
    const json = await res.json();
    setMessage(json.message ?? json.error);
    if (res.ok) await load();
    setRequesting(false);
  }

  // What the certificate will actually say, shown before they commit.
  const printedName = formatName(confirmedName);
  const nameProblem = validateName(confirmedName);

  const pct = Math.round((completed / TOTAL) * 100);
  const eligible = completed >= TOTAL - ALLOWED_MISSING;

  if (loading) {
    return (
      <main className="min-h-screen bg-surface px-5 py-16">
        <p className="mx-auto max-w-2xl text-muted">Checking your progress…</p>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-surface px-5 py-12">
      <div className="mx-auto max-w-2xl">
        <Link href="/training" className="text-sm text-muted hover:text-ink">
          ← Back to training
        </Link>

        <h1 className="mt-6 text-3xl font-semibold text-ink">Your certificate</h1>
        <p className="mt-2 text-muted">
          Issued once you have worked through the programme and a member of the team has approved it.
        </p>

        {/* Progress */}
        <section className="mt-8 rounded-2xl border border-purple-100 bg-white p-6">
          <div className="flex items-baseline justify-between">
            <span className="text-sm font-medium text-ink">Programme progress</span>
            <span className="text-sm tabular-nums text-muted">
              {completed} of {TOTAL} lessons
            </span>
          </div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-purple-50">
            <div
              className="h-full rounded-full bg-purple-600 transition-all"
              style={{ width: `${Math.min(100, pct)}%` }}
            />
          </div>
          {!eligible && (
            <p className="mt-3 text-sm text-muted">
              {TOTAL - ALLOWED_MISSING - completed} more lesson
              {TOTAL - ALLOWED_MISSING - completed === 1 ? "" : "s"} and you can request
              your certificate.
            </p>
          )}
        </section>

        {/* State */}
        <section className="mt-5 rounded-2xl border border-purple-100 bg-white p-6">
          {status === "approved" ? (
            <>
              <span className="inline-flex rounded-full bg-green-50 px-3 py-1 text-xs font-medium text-green-700">
                Approved
              </span>
              <h2 className="mt-3 text-xl font-semibold text-ink">
                {name ? `Congratulations, ${name.split(" ")[0]}.` : "Congratulations."}
              </h2>
              <p className="mt-2 text-sm text-muted">
                Certificate {code}. Anyone can confirm it is genuine at{" "}
                <span className="text-ink">/verify/{code}</span>.
              </p>
              <a
                href="/api/certificate"
                className="mt-5 inline-flex rounded-xl bg-purple-600 px-5 py-3 text-sm font-medium text-white hover:bg-purple-700"
              >
                Download PDF
              </a>
            </>
          ) : status === "pending" ? (
            <>
              <span className="inline-flex rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-700">
                Awaiting approval
              </span>
              <h2 className="mt-3 text-xl font-semibold text-ink">With the team</h2>
              <p className="mt-2 text-sm text-muted">
                You have finished the programme. A trainer reviews the request before the
                certificate is released — you will be able to download it from this page.
              </p>
            </>
          ) : eligible ? (
            <>
              <h2 className="text-xl font-semibold text-ink">You have finished the programme</h2>
              <p className="mt-2 text-sm text-muted">
                Check your name below, then request it. A trainer reviews the request
                before the certificate is released.
              </p>

              {/* A certificate is printed once. Reissuing means revoking the
                  first, so the spelling is confirmed here rather than taken
                  from whatever was typed at sign-up. */}
              <div className="mt-5 rounded-2xl border border-surface-dim bg-surface p-5">
                <label className="block text-xs font-semibold text-ink mb-1">
                  Your full name, as it should be printed
                </label>
                <input
                  value={confirmedName}
                  onChange={(e) => {
                    setConfirmedName(e.target.value);
                    setNameTouched(true);
                  }}
                  className="w-full rounded-xl border border-surface-dim bg-white px-3 py-2.5 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-purple-500"
                  placeholder="Amaka Obi"
                />

                {nameTouched && nameProblem ? (
                  <p className="mt-2 text-xs text-red-600">{nameProblem}</p>
                ) : (
                  <p className="mt-3 text-xs text-muted">
                    It will appear on the certificate as:{" "}
                    <span className="font-semibold text-ink">
                      {printedName || "—"}
                    </span>
                  </p>
                )}

                <p className="mt-3 text-[11px] text-muted leading-relaxed">
                  Spelling and accents matter — this is printed exactly as shown and
                  changing it later means cancelling this certificate and issuing a new one.
                </p>
              </div>

              <button
                onClick={request}
                disabled={requesting || Boolean(nameProblem)}
                className="mt-5 inline-flex rounded-xl bg-purple-600 px-5 py-3 text-sm font-medium text-white hover:bg-purple-700 disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {requesting
                  ? "Requesting…"
                  : nameProblem
                    ? "Check your name first"
                    : "Request my certificate"}
              </button>
            </>
          ) : (
            <>
              <h2 className="text-xl font-semibold text-ink">Not yet</h2>
              <p className="mt-2 text-sm text-muted">
                The certificate unlocks once you are within a few lessons of the end, including the
                roleplay sign-offs your trainer confirms in the live sessions.
              </p>
              <Link
                href="/training"
                className="mt-5 inline-flex rounded-xl border border-purple-200 px-5 py-3 text-sm font-medium text-ink hover:bg-purple-50"
              >
                Keep going
              </Link>
            </>
          )}

          {message && <p className="mt-4 text-sm text-muted">{message}</p>}
        </section>
      </div>
    </main>
  );
}
