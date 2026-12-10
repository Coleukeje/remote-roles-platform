"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { createClient } from "@/lib/supabase/client";

type Experience = {
  title: string;
  company: string;
  industry: string;
  years: string;
  duties: string;
};

type Form = {
  full_name: string;
  phone: string;
  whatsapp: string;
  country: string;
  city: string;
  track: string;
  trained_on: string;
  headline: string;
  summary: string;
  skills: string;
  tools: string;
  languages: string;
  availability: string;
  start_date: string;
  setup: string;
  vocaroo_url: string;
  resume_url: string;
  linkedin: string;
  photo_url: string;
  experience: Experience[];
};

const EMPTY: Form = {
  full_name: "", phone: "", whatsapp: "", country: "", city: "",
  track: "", trained_on: "", headline: "", summary: "",
  skills: "", tools: "", languages: "",
  availability: "", start_date: "", setup: "",
  vocaroo_url: "", resume_url: "", linkedin: "", photo_url: "",
  experience: [],
};

const TRACKS = [
  "Cold Calling & Acquisitions",
  "Appointment Setting",
  "Virtual Assistant",
  "Customer Support",
  "Sales & Closing",
];

const AVAILABILITY = [
  "Full-time — 40 hrs/week",
  "Part-time — 20 hrs/week",
  "Flexible / project based",
];

const BLANK_ROLE: Experience = {
  title: "", company: "", industry: "", years: "", duties: "",
};

function label(text: string, hint?: string) {
  return (
    <span className="mb-1 block">
      <span className="text-xs font-semibold text-ink">{text}</span>
      {hint && <span className="ml-2 text-[11px] text-muted">{hint}</span>}
    </span>
  );
}

const inputClass =
  "w-full rounded-xl border border-surface-dim bg-white px-3 py-2.5 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-purple-500";

export default function ProfilePage() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [email, setEmail] = useState("");
  const [form, setForm] = useState<Form>(EMPTY);
  const [notice, setNotice] = useState<{ kind: "ok" | "warn" | "err"; text: string } | null>(null);
  const [syncedAt, setSyncedAt] = useState<string | null>(null);

  const set = <K extends keyof Form>(k: K, v: Form[K]) =>
    setForm((f) => ({ ...f, [k]: v }));

  const load = useCallback(async () => {
    const res = await fetch("/api/profile");
    if (!res.ok) return setLoading(false);
    const data = await res.json();
    setEmail(data.email ?? "");

    const p = data.profile;
    if (p) {
      setForm({
        full_name: p.full_name ?? "",
        phone: p.phone ?? "",
        whatsapp: p.whatsapp ?? "",
        country: p.country ?? "",
        city: p.city ?? "",
        track: p.track ?? "",
        trained_on: p.trained_on ?? "",
        headline: p.headline ?? "",
        summary: p.summary ?? "",
        skills: (p.skills ?? []).join(", "),
        tools: (p.tools ?? []).join(", "),
        languages: (p.languages ?? []).join(", "),
        availability: p.availability ?? "",
        start_date: p.start_date ?? "",
        setup: p.setup ?? "",
        vocaroo_url: p.vocaroo_url ?? "",
        resume_url: p.resume_url ?? "",
        linkedin: p.linkedin ?? "",
        photo_url: p.photo_url ?? "",
        experience: Array.isArray(p.experience) ? p.experience : [],
      });
      setSyncedAt(p.talent_synced_at ?? null);
    } else if (data.seed?.full_name) {
      setForm((f) => ({ ...f, full_name: data.seed.full_name }));
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function handlePhoto(file: File) {
    if (file.size > 5 * 1024 * 1024) {
      setNotice({ kind: "err", text: "That photo is over 5MB. Please pick a smaller one." });
      return;
    }
    setUploading(true);
    setNotice(null);
    try {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("You're signed out. Sign in again and retry.");

      const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
      const path = `${user.id}/avatar.${ext}`;

      const { error } = await supabase.storage
        .from("avatars")
        .upload(path, file, { upsert: true, contentType: file.type });
      if (error) throw error;

      const { data } = supabase.storage.from("avatars").getPublicUrl(path);
      // Cache-bust so a replaced photo shows straight away.
      set("photo_url", `${data.publicUrl}?v=${Date.now()}`);
      setNotice({ kind: "warn", text: "Photo uploaded. Save your profile to keep it." });
    } catch (e) {
      setNotice({
        kind: "err",
        text: e instanceof Error ? e.message : "Couldn't upload that photo.",
      });
    } finally {
      setUploading(false);
    }
  }

  async function save() {
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch("/api/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();

      if (!res.ok) {
        setNotice({ kind: "err", text: data.error ?? "Couldn't save your profile." });
      } else if (data.talentPool?.ok) {
        setSyncedAt(new Date().toISOString());
        setNotice({ kind: "ok", text: "Saved. Your profile is now in front of our placement team." });
      } else {
        // Your work is saved either way; say what's missing if we know.
        setNotice({
          kind: "warn",
          text:
            data.talentPool?.error ??
            "Saved here, but it hasn't reached the placement team yet. Nothing for you to redo.",
        });
      }
    } catch {
      setNotice({ kind: "err", text: "Couldn't save your profile. Check your connection and retry." });
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <main className="min-h-screen bg-surface px-5 py-16">
        <p className="mx-auto max-w-2xl text-muted">Loading your profile…</p>
      </main>
    );
  }

  const noticeClass =
    notice?.kind === "ok"
      ? "border-green-200 bg-green-50 text-green-700"
      : notice?.kind === "warn"
        ? "border-amber-200 bg-amber-50 text-amber-700"
        : "border-red-200 bg-red-50 text-red-600";

  return (
    <main className="min-h-screen bg-surface px-5 py-12">
      <div className="mx-auto max-w-2xl">
        <Link href="/training" className="text-sm text-muted hover:text-ink">
          ← Back to training
        </Link>

        <h1 className="mt-6 text-3xl font-semibold text-ink">Your profile</h1>
        <p className="mt-2 text-muted">
          This is what our placement team puts in front of clients. The fuller it is,
          the more roles you get matched to.
        </p>

        {syncedAt && (
          <p className="mt-3 text-xs text-muted">
            Last sent to the placement team on{" "}
            {new Date(syncedAt).toLocaleDateString("en-GB", {
              day: "numeric", month: "short", year: "numeric",
            })}
            .
          </p>
        )}

        {/* ── Photo ───────────────────────────────────────── */}
        <section className="mt-8 rounded-2xl border border-surface-dim bg-white p-5">
          <h2 className="text-sm font-bold text-ink">Photo</h2>
          <div className="mt-4 flex items-center gap-4">
            <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-full bg-surface-dim">
              {form.photo_url ? (
                <Image
                  src={form.photo_url}
                  alt=""
                  fill
                  sizes="80px"
                  className="object-cover"
                  unoptimized
                />
              ) : (
                <span className="flex h-full w-full items-center justify-center text-xl font-bold text-muted">
                  {(form.full_name || email || "?").charAt(0).toUpperCase()}
                </span>
              )}
            </div>
            <div className="min-w-0">
              <label className="inline-flex cursor-pointer rounded-xl border border-purple-200 px-4 py-2 text-xs font-bold text-ink hover:bg-purple-50">
                {uploading ? "Uploading…" : form.photo_url ? "Replace photo" : "Upload photo"}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  disabled={uploading}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handlePhoto(f);
                  }}
                />
              </label>
              <p className="mt-2 text-[11px] text-muted">
                A clear headshot, plain background, up to 5MB.
              </p>
            </div>
          </div>
        </section>

        {/* ── Contact ─────────────────────────────────────── */}
        <section className="mt-5 rounded-2xl border border-surface-dim bg-white p-5">
          <h2 className="text-sm font-bold text-ink">Contact</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="block sm:col-span-2">
              {label("Full name", "required")}
              <input className={inputClass} value={form.full_name} required
                onChange={(e) => set("full_name", e.target.value)} />
            </label>
            <div className="sm:col-span-2">
              {label("Email", "from your account")}
              <input className={`${inputClass} bg-surface-dim text-muted`} value={email} readOnly />
            </div>
            <label className="block">
              {label("Phone")}
              <input className={inputClass} value={form.phone} placeholder="+234…"
                onChange={(e) => set("phone", e.target.value)} />
            </label>
            <label className="block">
              {label("WhatsApp", "if different")}
              <input className={inputClass} value={form.whatsapp}
                onChange={(e) => set("whatsapp", e.target.value)} />
            </label>
            <label className="block">
              {label("Country")}
              <input className={inputClass} value={form.country} placeholder="Nigeria"
                onChange={(e) => set("country", e.target.value)} />
            </label>
            <label className="block">
              {label("City")}
              <input className={inputClass} value={form.city} placeholder="Lagos"
                onChange={(e) => set("city", e.target.value)} />
            </label>
          </div>
        </section>

        {/* ── How you present ─────────────────────────────── */}
        <section className="mt-5 rounded-2xl border border-surface-dim bg-white p-5">
          <h2 className="text-sm font-bold text-ink">How you present</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="block">
              {label("Track")}
              <select className={inputClass} value={form.track}
                onChange={(e) => set("track", e.target.value)}>
                <option value="">Choose one</option>
                {TRACKS.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </label>
            <label className="block">
              {label("Trained on", "when you finished")}
              <input type="date" className={inputClass} value={form.trained_on}
                onChange={(e) => set("trained_on", e.target.value)} />
            </label>
            <label className="block sm:col-span-2">
              {label("Headline", "one line a client reads first")}
              <input className={inputClass} value={form.headline} maxLength={120}
                placeholder="Acquisitions caller — real estate cold calling, 40 hrs/week"
                onChange={(e) => set("headline", e.target.value)} />
            </label>
            <label className="block sm:col-span-2">
              {label("Summary", "3–4 sentences")}
              <textarea rows={4} className={`${inputClass} resize-y`} value={form.summary}
                placeholder="What you do, who you've done it for, and what you're good at."
                onChange={(e) => set("summary", e.target.value)} />
            </label>
          </div>
        </section>

        {/* ── What you bring ──────────────────────────────── */}
        <section className="mt-5 rounded-2xl border border-surface-dim bg-white p-5">
          <h2 className="text-sm font-bold text-ink">What you bring</h2>
          <div className="mt-4 grid gap-4">
            <label className="block">
              {label("Skills", "comma separated")}
              <input className={inputClass} value={form.skills}
                placeholder="Cold calling, objection handling, lead qualification"
                onChange={(e) => set("skills", e.target.value)} />
            </label>
            <label className="block">
              {label("Tools", "comma separated")}
              <input className={inputClass} value={form.tools}
                placeholder="HubSpot, Monday.com, Salesforce, Mojo Dialer, Slack"
                onChange={(e) => set("tools", e.target.value)} />
            </label>
            <label className="block">
              {label("Languages", "comma separated")}
              <input className={inputClass} value={form.languages}
                placeholder="English, Yoruba"
                onChange={(e) => set("languages", e.target.value)} />
            </label>
          </div>
        </section>

        {/* ── Availability ────────────────────────────────── */}
        <section className="mt-5 rounded-2xl border border-surface-dim bg-white p-5">
          <h2 className="text-sm font-bold text-ink">Availability &amp; setup</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="block">
              {label("Hours you can work")}
              <select className={inputClass} value={form.availability}
                onChange={(e) => set("availability", e.target.value)}>
                <option value="">Choose one</option>
                {AVAILABILITY.map((a) => <option key={a} value={a}>{a}</option>)}
              </select>
            </label>
            <label className="block">
              {label("Earliest start date")}
              <input type="date" className={inputClass} value={form.start_date}
                onChange={(e) => set("start_date", e.target.value)} />
            </label>
            <label className="block sm:col-span-2">
              {label("Your working setup", "clients always ask")}
              <textarea rows={3} className={`${inputClass} resize-y`} value={form.setup}
                placeholder="Laptop and headset, fibre internet with a backup router, inverter for power cuts, quiet room."
                onChange={(e) => set("setup", e.target.value)} />
            </label>
          </div>
        </section>

        {/* ── Evidence ────────────────────────────────────── */}
        <section className="mt-5 rounded-2xl border border-surface-dim bg-white p-5">
          <h2 className="text-sm font-bold text-ink">Evidence</h2>
          <p className="mt-1 text-[11px] text-muted">
            The voice recording does more work than anything else on this page.
          </p>
          <div className="mt-4 grid gap-4">
            <label className="block">
              {label("Voice recording", "Vocaroo or Loom link")}
              <input className={inputClass} value={form.vocaroo_url}
                placeholder="https://vocaroo.com/…"
                onChange={(e) => set("vocaroo_url", e.target.value)} />
            </label>
            <label className="block">
              {label("Resume link", "Google Drive or Dropbox")}
              <input className={inputClass} value={form.resume_url}
                onChange={(e) => set("resume_url", e.target.value)} />
            </label>
            <label className="block">
              {label("LinkedIn")}
              <input className={inputClass} value={form.linkedin}
                placeholder="https://linkedin.com/in/…"
                onChange={(e) => set("linkedin", e.target.value)} />
            </label>
          </div>
        </section>

        {/* ── Experience ──────────────────────────────────── */}
        <section className="mt-5 rounded-2xl border border-surface-dim bg-white p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-bold text-ink">Experience</h2>
            <button
              type="button"
              onClick={() => set("experience", [...form.experience, { ...BLANK_ROLE }])}
              className="rounded-lg border border-purple-200 px-3 py-1.5 text-xs font-bold text-ink hover:bg-purple-50"
            >
              + Add a role
            </button>
          </div>

          {form.experience.length === 0 ? (
            <p className="mt-3 text-sm text-muted">
              No roles yet. Add any paid work — it doesn&apos;t have to be remote or
              in sales.
            </p>
          ) : (
            <div className="mt-4 flex flex-col gap-4">
              {form.experience.map((role, i) => (
                <div key={i} className="rounded-xl border border-surface-dim p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wide text-muted">
                      Role {i + 1}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        set("experience", form.experience.filter((_, j) => j !== i))
                      }
                      className="text-[11px] font-semibold text-red-600 hover:underline"
                    >
                      Remove
                    </button>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {([
                      ["title", "Job title", "Acquisitions caller"],
                      ["company", "Company", ""],
                      ["industry", "Industry", "Real estate"],
                      ["years", "How long", "Jan 2024 – Aug 2025"],
                    ] as const).map(([key, lbl, ph]) => (
                      <label key={key} className="block">
                        {label(lbl)}
                        <input
                          className={inputClass}
                          value={role[key]}
                          placeholder={ph}
                          onChange={(e) => {
                            const next = [...form.experience];
                            next[i] = { ...next[i], [key]: e.target.value };
                            set("experience", next);
                          }}
                        />
                      </label>
                    ))}
                    <label className="block sm:col-span-2">
                      {label("What you did")}
                      <textarea
                        rows={2}
                        className={`${inputClass} resize-y`}
                        value={role.duties}
                        onChange={(e) => {
                          const next = [...form.experience];
                          next[i] = { ...next[i], duties: e.target.value };
                          set("experience", next);
                        }}
                      />
                    </label>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {notice && (
          <p className={`mt-5 rounded-xl border px-4 py-3 text-sm ${noticeClass}`}>
            {notice.text}
          </p>
        )}

        <div className="sticky bottom-4 mt-6">
          <button
            onClick={save}
            disabled={saving || uploading || !form.full_name.trim()}
            className="w-full rounded-xl bg-purple-600 py-3.5 text-sm font-bold text-white shadow-lg transition-colors hover:bg-purple-700 disabled:opacity-60"
          >
            {saving
              ? "Saving…"
              : !form.full_name.trim()
                ? "Add your full name to save"
                : "Save profile"}
          </button>
        </div>
      </div>
    </main>
  );
}
