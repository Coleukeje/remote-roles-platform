"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import {
  ENGAGEMENT_LABELS,
  ENGAGEMENT_BLURBS,
  STATUS_LABELS,
  PIPELINE,
  pipelineIndex,
  isClosed,
  statusTone,
  type EngagementType,
  type PlacementStatus,
} from "@/lib/placements";

type Placement = {
  id: string;
  role_title: string;
  client_name: string | null;
  engagement_type: EngagementType;
  description: string;
  responsibilities: string | null;
  schedule: string | null;
  compensation: string | null;
  location: string | null;
  status: PlacementStatus;
  status_message: string | null;
  trainee_note: string | null;
  created_at: string;
  updated_at: string;
};

const TONE_CLASS = {
  live: "bg-purple-50 text-purple-700",
  good: "bg-green-50 text-green-700",
  quiet: "bg-surface-dim text-muted",
  done: "bg-amber-50 text-amber-700",
} as const;

export default function PlacementsPage() {
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<Placement[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const load = useCallback(async () => {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return setLoading(false);

    const { data } = await supabase
      .from("placements")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });

    setRows((data as Placement[]) ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function respond(id: string, response: "interested" | "declined") {
    setBusy(id);
    setNote(null);
    const res = await fetch("/api/placements", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ placementId: id, response }),
    });
    const json = await res.json();
    setNote(json.message ?? json.error);
    if (res.ok) await load();
    setBusy(null);
  }

  if (loading) {
    return (
      <main className="min-h-screen bg-surface px-5 py-16">
        <p className="mx-auto max-w-2xl text-muted">Loading your opportunities…</p>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-surface px-5 py-12">
      <div className="mx-auto max-w-2xl">
        <Link href="/training" className="text-sm text-muted hover:text-ink">
          ← Back to training
        </Link>

        <h1 className="mt-6 text-3xl font-semibold text-ink">Placement</h1>
        <p className="mt-2 text-muted">
          Roles we&apos;ve put in front of you, and where each one stands.
        </p>

        {rows.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-dashed border-purple-200 bg-white p-8 text-center">
            <h2 className="text-lg font-semibold text-ink">Nothing here yet</h2>
            <p className="mx-auto mt-2 max-w-sm text-sm text-muted">
              When we have a role that fits you, it appears here with the full details
              and you decide whether to go forward. Finishing the programme and earning
              your certificate is what puts you in front of clients.
            </p>
            <Link
              href="/certificate"
              className="mt-5 inline-flex rounded-xl border border-purple-200 px-5 py-2.5 text-sm font-medium text-ink hover:bg-purple-50"
            >
              See your progress
            </Link>
          </div>
        ) : (
          <div className="mt-8 flex flex-col gap-5">
            {rows.map((p) => {
              const idx = pipelineIndex(p.status);
              const closed = isClosed(p.status);
              return (
                <article key={p.id} className="rounded-2xl border border-purple-100 bg-white p-6">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="text-lg font-semibold text-ink">{p.role_title}</h2>
                      <p className="mt-0.5 text-sm text-muted">
                        {p.client_name ? `${p.client_name} · ` : ""}
                        {ENGAGEMENT_LABELS[p.engagement_type]}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium ${TONE_CLASS[statusTone(p.status)]}`}
                    >
                      {STATUS_LABELS[p.status]}
                    </span>
                  </div>

                  <p className="mt-2 text-xs text-muted">
                    {ENGAGEMENT_BLURBS[p.engagement_type]}
                  </p>

                  {/* Pipeline */}
                  {!closed && (
                    <div className="mt-5 flex items-center gap-1.5">
                      {PIPELINE.map((stage, i) => (
                        <div key={stage} className="flex-1" title={STATUS_LABELS[stage]}>
                          <div
                            className={`h-1.5 rounded-full ${i <= idx ? "bg-purple-600" : "bg-purple-100"}`}
                          />
                          <p
                            className={`mt-1.5 hidden text-[10px] sm:block ${i === idx ? "font-medium text-ink" : "text-muted"}`}
                          >
                            {STATUS_LABELS[stage]}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}

                  {p.status_message && (
                    <p className="mt-4 rounded-xl bg-purple-50 px-4 py-3 text-sm text-ink">
                      {p.status_message}
                    </p>
                  )}

                  <div className="mt-5 border-t border-purple-100 pt-4">
                    <p className="whitespace-pre-line text-sm leading-relaxed text-ink">
                      {p.description}
                    </p>

                    {p.responsibilities && (
                      <>
                        <h3 className="mt-4 text-xs font-semibold uppercase tracking-wide text-muted">
                          What you&apos;d be doing
                        </h3>
                        <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-ink">
                          {p.responsibilities}
                        </p>
                      </>
                    )}

                    <dl className="mt-4 grid gap-2 sm:grid-cols-2">
                      {[
                        ["Hours", p.schedule],
                        ["Pay", p.compensation],
                        ["Location", p.location],
                      ]
                        .filter(([, v]) => v)
                        .map(([label, value]) => (
                          <div key={label as string} className="min-w-0 rounded-xl bg-surface px-3 py-2">
                            <dt className="text-[10px] font-medium uppercase tracking-wide text-muted">
                              {label}
                            </dt>
                            <dd className="mt-0.5 text-sm text-ink">{value}</dd>
                          </div>
                        ))}
                    </dl>
                  </div>

                  {/* The trainee's one decision */}
                  {p.status === "shared" && (
                    <div className="mt-5 flex flex-wrap gap-2 border-t border-purple-100 pt-5">
                      <button
                        onClick={() => respond(p.id, "interested")}
                        disabled={busy === p.id}
                        className="rounded-xl bg-purple-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-purple-700 disabled:opacity-60"
                      >
                        {busy === p.id ? "Saving…" : "I'm interested"}
                      </button>
                      <button
                        onClick={() => respond(p.id, "declined")}
                        disabled={busy === p.id}
                        className="rounded-xl border border-purple-200 px-5 py-2.5 text-sm font-medium text-muted hover:text-ink disabled:opacity-60"
                      >
                        Not this one
                      </button>
                    </div>
                  )}

                  {p.status === "interested" && (
                    <p className="mt-5 border-t border-purple-100 pt-4 text-sm text-muted">
                      You said yes to this one. We&apos;ll update this page as it moves.
                    </p>
                  )}
                </article>
              );
            })}
          </div>
        )}

        {note && <p className="mt-5 text-sm text-muted">{note}</p>}
      </div>
    </main>
  );
}
