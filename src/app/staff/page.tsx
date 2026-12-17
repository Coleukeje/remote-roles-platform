"use client";

import { useState, useEffect, useCallback } from "react";
import { curriculum } from "@/data/curriculum";
import type { QuizQuestion } from "@/data/curriculum";
import Link from "next/link";

/* ─── Types ─── */
type UserProfile = {
  id: string;
  full_name: string | null;
  email: string | null;
  access_level: "free" | "full";
  role?: "student" | "admin";
  payment_status: string;
  talent_state?: "synced" | "pending" | "error" | "no_profile";
  talent_sync_error?: string | null;
  payment_reference: string | null;
  paid_at: string | null;
  invited_by: string | null;
  invited_at: string | null;
  created_at: string;
  updated_at: string;
};

const totalLessons = curriculum.reduce(
  (s, w) => s + w.days.reduce((sd, d) => sd + d.lessons.length, 0),
  0,
);

// Gather all quizzes from curriculum
function getAllQuizzes() {
  const quizzes: { weekTitle: string; dayTitle: string; lessonTitle: string; lessonId: string; questions: QuizQuestion[] }[] = [];
  curriculum.forEach((week) => {
    week.days.forEach((day) => {
      day.lessons.forEach((lesson) => {
        if (lesson.type === "quiz" && lesson.quiz && lesson.quiz.length > 0) {
          quizzes.push({
            weekTitle: `Module ${week.week}`,
            dayTitle: `Day ${day.day}: ${day.title}`,
            lessonTitle: lesson.title,
            lessonId: lesson.id,
            questions: lesson.quiz,
          });
        }
      });
    });
  });
  return quizzes;
}

// Gather all role plays from curriculum
function getAllRolePlays() {
  const roleplays: { weekTitle: string; dayTitle: string; lessonTitle: string; lessonId: string; content: string }[] = [];
  curriculum.forEach((week) => {
    week.days.forEach((day) => {
      day.lessons.forEach((lesson) => {
        if (lesson.type === "roleplay" && lesson.content) {
          roleplays.push({
            weekTitle: `Module ${week.week}`,
            dayTitle: `Day ${day.day}: ${day.title}`,
            lessonTitle: lesson.title,
            lessonId: lesson.id,
            content: typeof lesson.content === "string" ? lesson.content : "",
          });
        }
      });
    });
  });
  return roleplays;
}

// Gather all downloads
function getAllDownloads() {
  const downloads: { weekTitle: string; dayTitle: string; lessonTitle: string; file: string }[] = [];
  curriculum.forEach((week) => {
    week.days.forEach((day) => {
      day.lessons.forEach((lesson) => {
        if (lesson.downloadFile) {
          downloads.push({
            weekTitle: `Module ${week.week}`,
            dayTitle: `Day ${day.day}: ${day.title}`,
            lessonTitle: lesson.title,
            file: lesson.downloadFile,
          });
        }
      });
    });
  });
  return downloads;
}

type InviteResult = { email: string; ok: boolean; status: string; message: string };
type InviteFeedback = {
  success?: string;
  error?: string;
  results?: InviteResult[];
  rejected?: string[];
};

type Tab = "users" | "certificates" | "placements" | "quizzes" | "roleplays" | "downloads" | "content";

type PlacementRow = {
  id: string;
  user_id: string;
  trainee_name: string;
  trainee_email: string;
  role_title: string;
  client_name: string | null;
  engagement_type: string;
  status: string;
  status_message: string | null;
  admin_note: string | null;
  trainee_note: string | null;
  created_at: string;
  updated_at: string;
};

const PLACEMENT_STAGES = [
  "shared", "interested", "declined", "submitted",
  "interviewing", "offer", "placed", "closed",
] as const;

type CertificateRow = {
  id: string;
  user_id: string;
  code: string;
  recipient_name: string;
  email: string;
  status: "pending" | "approved" | "revoked";
  lessons_completed: number | null;
  lessons_total: number | null;
  requested_at: string;
  approved_at: string | null;
};

/**
 * Where this trainee stands with the HR Talent Pool.
 *
 * "No profile" is the common case and the important one: it is not a failure
 * of the sync, it means the person never filled the form in, and no amount of
 * re-pushing will change that. It reads grey rather than red for that reason.
 */
function TalentBadge({ user }: { user: UserProfile }) {
  const state = user.talent_state ?? "no_profile";

  if (state === "synced") {
    return (
      <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-green-100 text-green-700">
        In pool
      </span>
    );
  }

  if (state === "error") {
    return (
      <span
        className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-red-100 text-red-700 cursor-help"
        title={user.talent_sync_error ?? "The talent pool refused this profile."}
      >
        Rejected
      </span>
    );
  }

  if (state === "pending") {
    return (
      <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-amber-100 text-amber-700">
        Not pushed
      </span>
    );
  }

  return (
    <span
      className="text-[11px] px-2.5 py-1 rounded-full bg-surface-dim text-muted"
      title="This trainee has not filled in their profile yet. Only they can do that."
    >
      No profile
    </span>
  );
}

export default function AdminPage() {
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [backfilling, setBackfilling] = useState(false);
  const [backfillResult, setBackfillResult] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<Tab>("users");
  const [expandedQuiz, setExpandedQuiz] = useState<string | null>(null);
  const [expandedRoleplay, setExpandedRoleplay] = useState<string | null>(null);
  const [toggling, setToggling] = useState<string | null>(null);

  // Invite modal state
  const [showInvite, setShowInvite] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteName, setInviteName] = useState("");
  const [inviteLoading, setInviteLoading] = useState(false);
  const [inviteResult, setInviteResult] = useState<InviteFeedback | null>(null);
  const [deleteFor, setDeleteFor] = useState<string | null>(null);
  const [deleteTyped, setDeleteTyped] = useState("");
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteNeedsForce, setDeleteNeedsForce] = useState(false);

  const [certificates, setCertificates] = useState<CertificateRow[]>([]);
  const [certBusy, setCertBusy] = useState<string | null>(null);
  const [certNote, setCertNote] = useState<string | null>(null);

  const [roleBusy, setRoleBusy] = useState<string | null>(null);
  const [roleNote, setRoleNote] = useState<string | null>(null);

  const [placements, setPlacements] = useState<PlacementRow[]>([]);
  const [placementBusy, setPlacementBusy] = useState(false);
  const [placementNote, setPlacementNote] = useState<string | null>(null);
  const [showSendForm, setShowSendForm] = useState(false);
  const [form, setForm] = useState({
    userId: "",
    roleTitle: "",
    clientName: "",
    engagementType: "direct_hire",
    description: "",
    responsibilities: "",
    schedule: "",
    compensation: "",
    location: "",
    statusMessage: "",
    adminNote: "",
  });

  const quizzes = getAllQuizzes();
  const roleplays = getAllRolePlays();
  const downloads = getAllDownloads();

  const fetchUsers = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/users");
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to fetch users");
        return;
      }
      setUsers(data.users || []);
    } catch {
      setError("Failed to load users");
    } finally {
      setLoading(false);
    }
  }, []);

  /**
   * Re-send stored profiles the pool refused or never received. This cannot
   * reach anyone who has not filled the form in, so the wording after a run
   * says what actually moved rather than claiming the pool is now complete.
   */
  const runBackfill = useCallback(async () => {
    setBackfilling(true);
    setBackfillResult(null);
    try {
      const res = await fetch("/api/admin/talent-backfill", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ retryFailedOnly: false }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBackfillResult(data.error || "The backfill failed.");
        return;
      }
      const { synced, failed } = data.summary ?? {};
      const stillFailing = (data.results ?? [])
        .filter((r: { status: string }) => r.status === "failed")
        .map((r: { email: string; detail?: string }) => `${r.email}: ${r.detail}`)
        .slice(0, 5);
      setBackfillResult(
        `Pushed ${synced}. ${failed} still failing.` +
          (stillFailing.length ? ` — ${stillFailing.join("; ")}` : ""),
      );
      await fetchUsers();
    } catch {
      setBackfillResult("Couldn't reach the server.");
    } finally {
      setBackfilling(false);
    }
  }, [fetchUsers]);

  const fetchCertificates = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/certificates");
      const data = await res.json();
      if (res.ok) setCertificates(data.certificates || []);
    } catch {
      // the tab shows an empty state; no need to break the whole panel
    }
  }, []);

  const fetchPlacements = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/placements");
      const data = await res.json();
      if (res.ok) setPlacements(data.placements || []);
    } catch {
      // the tab shows an empty state rather than breaking the panel
    }
  }, []);

  useEffect(() => {
    fetchUsers();
    fetchCertificates();
    fetchPlacements();
  }, [fetchUsers, fetchCertificates, fetchPlacements]);

  async function sendPlacement(e: React.FormEvent) {
    e.preventDefault();
    setPlacementBusy(true);
    setPlacementNote(null);
    try {
      const res = await fetch("/api/admin/placements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      setPlacementNote(data.message || data.error);
      if (res.ok) {
        setForm((f) => ({
          ...f,
          roleTitle: "", clientName: "", description: "", responsibilities: "",
          schedule: "", compensation: "", location: "", statusMessage: "", adminNote: "",
        }));
        setShowSendForm(false);
        await fetchPlacements();
      }
    } catch {
      setPlacementNote("That didn't go through. Try again.");
    } finally {
      setPlacementBusy(false);
    }
  }

  async function movePlacement(placementId: string, status: string) {
    setPlacementBusy(true);
    try {
      const res = await fetch("/api/admin/placements", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ placementId, status }),
      });
      const data = await res.json();
      setPlacementNote(data.message || data.error);
      if (res.ok) await fetchPlacements();
    } finally {
      setPlacementBusy(false);
    }
  }

  async function decideCertificate(certificateId: string, action: "approve" | "revoke") {
    setCertBusy(certificateId);
    setCertNote(null);
    try {
      const res = await fetch("/api/admin/certificates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ certificateId, action }),
      });
      const data = await res.json();
      setCertNote(data.message || data.error);
      if (res.ok) await fetchCertificates();
    } catch {
      setCertNote("That didn't go through. Try again.");
    } finally {
      setCertBusy(null);
    }
  }

  async function toggleAccess(userId: string, newLevel: "free" | "full") {
    setToggling(userId);
    try {
      const res = await fetch("/api/admin/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, accessLevel: newLevel }),
      });
      if (res.ok) {
        setUsers((prev) =>
          prev.map((u) =>
            u.id === userId ? { ...u, access_level: newLevel } : u,
          ),
        );
      }
    } catch {
      // silently fail
    } finally {
      setToggling(null);
    }
  }

  async function setRole(userId: string, role: "student" | "admin") {
    setRoleBusy(userId);
    setRoleNote(null);
    try {
      const res = await fetch("/api/admin/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, role }),
      });
      const data = await res.json();
      if (!res.ok) {
        setRoleNote(data.error ?? "That didn't go through.");
        return;
      }
      setUsers((prev) =>
        prev.map((u) =>
          u.id === userId
            ? { ...u, role, access_level: role === "admin" ? "full" : u.access_level }
            : u,
        ),
      );
      setRoleNote(role === "admin" ? "Now an admin." : "Admin access removed.");
    } catch {
      setRoleNote("That didn't go through.");
    } finally {
      setRoleBusy(null);
    }
  }

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault();
    setInviteLoading(true);
    setInviteResult(null);

    try {
      const res = await fetch("/api/admin/invite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ emails: inviteEmail, name: inviteName }),
      });
      const data = await res.json();

      if (!res.ok) {
        setInviteResult({ error: data.error });
      } else {
        setInviteResult({
          success: data.message,
          results: data.results,
          rejected: data.rejected,
        });
        // Keep the box filled when some failed, so the list can be fixed
        // and resent rather than retyped from scratch.
        if (!data.results?.some((r: InviteResult) => !r.ok)) {
          setInviteEmail("");
          setInviteName("");
        }
        fetchUsers();
      }
    } catch {
      setInviteResult({ error: "Failed to invite user" });
    } finally {
      setInviteLoading(false);
    }
  }

  async function handleDelete(userId: string, email: string, force = false) {
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      const res = await fetch("/api/admin/users", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, confirmEmail: email, force }),
      });
      const data = await res.json();

      if (!res.ok) {
        setDeleteError(data.error ?? "Couldn't delete that account.");
        setDeleteNeedsForce(Boolean(data.requiresForce));
        return;
      }

      setDeleteFor(null);
      setDeleteTyped("");
      setDeleteNeedsForce(false);
      setSelected(null);
      fetchUsers();
    } catch {
      setDeleteError("Couldn't delete that account. Check your connection.");
    } finally {
      setDeleteBusy(false);
    }
  }

  const selectedUser = users.find((u) => u.id === selected);
  const fullAccessCount = users.filter((u) => u.access_level === "full").length;
  const paidCount = users.filter((u) => u.payment_status === "paid").length;
  const trainees = users.filter((u) => u.role !== "admin");
  const inPoolCount = trainees.filter((u) => u.talent_state === "synced").length;
  const noProfileCount = trainees.filter(
    (u) => (u.talent_state ?? "no_profile") === "no_profile",
  ).length;
  const poolProblemCount = trainees.filter(
    (u) => u.talent_state === "error" || u.talent_state === "pending",
  ).length;

  const tabs: { id: Tab; label: string; count?: number }[] = [
    { id: "users", label: "Users", count: users.length },
    {
      id: "certificates",
      label: "Certificates",
      count: certificates.filter((c) => c.status === "pending").length,
    },
    {
      id: "placements",
      label: "Placements",
      count: placements.filter((p) => p.status === "interested").length,
    },
    { id: "quizzes", label: "Quizzes", count: quizzes.length },
    { id: "roleplays", label: "Role Plays", count: roleplays.length },
    { id: "downloads", label: "Downloads", count: downloads.length },
    { id: "content", label: "Content" },
  ];

  return (
    <div className="min-h-screen bg-surface">
      {/* ─── Top bar ─── */}
      <header className="h-14 bg-white border-b border-surface-dim flex items-center justify-between px-6">
        <div className="flex items-center gap-3">
          <Link href="/training" className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-purple-500 to-purple-700 flex items-center justify-center">
              <span className="text-white font-[family-name:var(--font-display)] text-xs font-bold">RR</span>
            </div>
            <span className="font-[family-name:var(--font-display)] font-bold text-sm text-ink">
              Admin Panel
            </span>
          </Link>
        </div>
        <Link
          href="/training"
          className="text-xs font-semibold text-purple-600 hover:text-purple-700 transition-colors"
        >
          &larr; Back to Training
        </Link>
      </header>

      <div className="max-w-6xl mx-auto p-8">
        {/* ─── Stats ─── */}
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 mb-8">
          <div className="bg-white border border-surface-dim rounded-xl p-5">
            <p className="text-xs text-muted font-semibold uppercase tracking-wider mb-1">Total Users</p>
            <p className="font-[family-name:var(--font-display)] text-3xl font-bold text-ink">
              {loading ? "—" : users.length}
            </p>
          </div>
          <div className="bg-white border border-surface-dim rounded-xl p-5">
            <p className="text-xs text-muted font-semibold uppercase tracking-wider mb-1">Full Access</p>
            <p className="font-[family-name:var(--font-display)] text-3xl font-bold text-green-600">
              {loading ? "—" : fullAccessCount}
            </p>
          </div>
          <div className="bg-white border border-surface-dim rounded-xl p-5">
            <p className="text-xs text-muted font-semibold uppercase tracking-wider mb-1">Paid Users</p>
            <p className="font-[family-name:var(--font-display)] text-3xl font-bold text-purple-600">
              {loading ? "—" : paidCount}
            </p>
          </div>
          <div className="bg-white border border-surface-dim rounded-xl p-5">
            <p className="text-xs text-muted font-semibold uppercase tracking-wider mb-1">Total Content</p>
            <p className="font-[family-name:var(--font-display)] text-3xl font-bold text-ink">{totalLessons}</p>
            <p className="text-[10px] text-muted mt-0.5">lessons across {curriculum.length} modules</p>
          </div>
        </div>

        {/* ─── Tabs ─── */}
        <div className="flex gap-1 mb-6 bg-surface-dim/50 p-1 rounded-xl w-fit">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`px-4 py-2 rounded-lg text-xs font-bold transition-all ${
                activeTab === tab.id
                  ? "bg-white text-ink shadow-sm"
                  : "text-muted hover:text-ink"
              }`}
            >
              {tab.label}
              {tab.count !== undefined && (
                <span className={`ml-1.5 px-1.5 py-0.5 rounded-full text-[10px] ${
                  activeTab === tab.id
                    ? "bg-purple-100 text-purple-700"
                    : "bg-surface-dim text-muted"
                }`}>
                  {tab.count}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* ─── Users Tab ─── */}
        {activeTab === "users" && (
          <div className="flex gap-8">
            <div className="flex-1">
              <div className="flex items-center justify-between mb-4">
                <h2 className="font-[family-name:var(--font-display)] text-lg font-bold text-ink">
                  User Management
                </h2>
                <button
                  onClick={() => { setShowInvite(true); setInviteResult(null); }}
                  className="text-xs font-bold text-white bg-purple-600 px-4 py-2 rounded-lg hover:bg-purple-700 transition-colors"
                >
                  + Invite User
                </button>
              </div>

              {error && (
                <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
                  {error}
                </div>
              )}

              {!loading && (
                <div className="mb-4 p-4 bg-white border border-surface-dim rounded-xl">
                  <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
                    <p className="text-sm text-ink">
                      <span className="font-bold">{inPoolCount}</span> of{" "}
                      <span className="font-bold">{trainees.length}</span>{" "}
                      trainees are in the HR Talent Pool.
                    </p>
                    {noProfileCount > 0 && (
                      <p className="text-sm text-muted">
                        <span className="font-bold text-ink">
                          {noProfileCount}
                        </span>{" "}
                        {noProfileCount === 1 ? "has" : "have"} not filled in a
                        profile yet — only they can do that.
                      </p>
                    )}
                    {poolProblemCount > 0 && (
                      <button
                        onClick={runBackfill}
                        disabled={backfilling}
                        className="text-xs font-bold text-white bg-purple-600 px-4 py-2 rounded-lg hover:bg-purple-700 transition-colors disabled:opacity-50"
                      >
                        {backfilling
                          ? "Pushing..."
                          : `Retry ${poolProblemCount} to Talent Pool`}
                      </button>
                    )}
                  </div>
                  {backfillResult && (
                    <p className="mt-3 text-sm text-muted">{backfillResult}</p>
                  )}
                </div>
              )}

              {loading ? (
                <div className="bg-white border border-surface-dim rounded-xl p-8 text-center">
                  <p className="text-sm text-muted">Loading users...</p>
                </div>
              ) : (
                <div className="bg-white border border-surface-dim rounded-xl overflow-hidden">
                  <table className="w-full">
                    <thead>
                      <tr className="border-b border-surface-dim">
                        <th className="text-left text-[10px] font-bold text-muted uppercase tracking-wider px-5 py-3">
                          User
                        </th>
                        <th className="text-left text-[10px] font-bold text-muted uppercase tracking-wider px-5 py-3">
                          Access
                        </th>
                        <th className="text-left text-[10px] font-bold text-muted uppercase tracking-wider px-5 py-3">
                          Role
                        </th>
                        <th className="text-left text-[10px] font-bold text-muted uppercase tracking-wider px-5 py-3">
                          Payment
                        </th>
                        <th className="text-left text-[10px] font-bold text-muted uppercase tracking-wider px-5 py-3">
                          Talent Pool
                        </th>
                        <th className="text-left text-[10px] font-bold text-muted uppercase tracking-wider px-5 py-3">
                          Joined
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-surface-dim">
                      {users.map((u) => {
                        const isSelected = selected === u.id;

                        return (
                          <tr
                            key={u.id}
                            onClick={() => setSelected(isSelected ? null : u.id)}
                            className={`cursor-pointer transition-colors ${
                              isSelected ? "bg-purple-50" : "hover:bg-surface-dim/50"
                            }`}
                          >
                            <td className="px-5 py-3">
                              <div className="flex items-center gap-3">
                                <div className="w-8 h-8 rounded-full bg-purple-100 flex items-center justify-center">
                                  <span className="text-xs font-bold text-purple-600">
                                    {(u.full_name || u.email || "?")
                                      .split(" ")
                                      .map((n) => n[0])
                                      .join("")
                                      .slice(0, 2)
                                      .toUpperCase()}
                                  </span>
                                </div>
                                <div>
                                  <p className="text-sm font-semibold text-ink">
                                    {u.full_name || "No name"}
                                  </p>
                                  <p className="text-[11px] text-muted">{u.email}</p>
                                </div>
                              </div>
                            </td>
                            <td className="px-5 py-3">
                              <span
                                className={`text-[11px] font-bold px-2.5 py-1 rounded-full ${
                                  u.access_level === "full"
                                    ? "bg-green-100 text-green-700"
                                    : "bg-amber-100 text-amber-700"
                                }`}
                              >
                                {u.access_level === "full" ? "Full Access" : "Free"}
                              </span>
                            </td>
                            <td className="px-5 py-3">
                              {u.role === "admin" ? (
                                <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-purple-100 text-purple-700">
                                  Admin
                                </span>
                              ) : (
                                <span className="text-xs text-muted">Trainee</span>
                              )}
                            </td>
                            <td className="px-5 py-3">
                              <span
                                className={`text-[11px] font-bold px-2.5 py-1 rounded-full ${
                                  u.payment_status === "paid"
                                    ? "bg-green-100 text-green-700"
                                    : u.payment_status === "pending"
                                      ? "bg-amber-100 text-amber-700"
                                      : "bg-surface-dim text-muted"
                                }`}
                              >
                                {u.payment_status === "paid"
                                  ? "Paid"
                                  : u.payment_status === "pending"
                                    ? "Pending"
                                    : u.invited_at
                                      ? "Invited"
                                      : "None"}
                              </span>
                            </td>
                            <td className="px-5 py-3">
                              <TalentBadge user={u} />
                            </td>
                            <td className="px-5 py-3">
                              <span className="text-xs text-muted">
                                {new Date(u.created_at).toLocaleDateString()}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Detail panel */}
            {selectedUser && (
              <div className="w-80 flex-shrink-0">
                <div className="bg-white border border-surface-dim rounded-xl p-5 sticky top-8">
                  <div className="flex items-center gap-3 mb-5">
                    <div className="w-12 h-12 rounded-full bg-purple-100 flex items-center justify-center">
                      <span className="text-base font-bold text-purple-600">
                        {(selectedUser.full_name || selectedUser.email || "?")
                          .split(" ")
                          .map((n) => n[0])
                          .join("")
                          .slice(0, 2)
                          .toUpperCase()}
                      </span>
                    </div>
                    <div>
                      <p className="text-sm font-bold text-ink">
                        {selectedUser.full_name || "No name"}
                      </p>
                      <p className="text-xs text-muted">{selectedUser.email}</p>
                    </div>
                  </div>

                  {/* Staff role */}
                  <p className="text-[10px] font-bold text-muted uppercase tracking-wider mb-2">
                    Role
                  </p>
                  <p className="text-xs text-muted mb-3">
                    An admin can reach this panel, approve certificates and invite
                    people. Trainees cannot — the panel 404s for them.
                  </p>
                  <button
                    onClick={() =>
                      setRole(
                        selectedUser.id,
                        selectedUser.role === "admin" ? "student" : "admin",
                      )
                    }
                    disabled={roleBusy === selectedUser.id}
                    className={`w-full mb-2 rounded-lg px-3 py-2 text-xs font-bold transition disabled:opacity-60 ${
                      selectedUser.role === "admin"
                        ? "border border-surface-dim text-muted hover:text-ink"
                        : "bg-purple-600 text-white hover:bg-purple-700"
                    }`}
                  >
                    {roleBusy === selectedUser.id
                      ? "Working…"
                      : selectedUser.role === "admin"
                        ? "Remove admin access"
                        : "Make this person an admin"}
                  </button>
                  {roleNote && <p className="text-xs text-muted mb-5">{roleNote}</p>}
                  <div className="mb-5" />

                  {/* Access control */}
                  <p className="text-[10px] font-bold text-muted uppercase tracking-wider mb-3">
                    Access Level
                  </p>
                  <div className="flex items-center justify-between p-3 rounded-lg border border-surface-dim mb-4">
                    <div>
                      <p className="text-xs font-semibold text-ink">
                        {selectedUser.access_level === "full" ? "Full Access" : "Free Access"}
                      </p>
                      <p className="text-[10px] text-muted">
                        {selectedUser.access_level === "full"
                          ? "All modules unlocked"
                          : "Introductory module only"}
                      </p>
                    </div>
                    <button
                      onClick={() =>
                        toggleAccess(
                          selectedUser.id,
                          selectedUser.access_level === "full" ? "free" : "full",
                        )
                      }
                      disabled={toggling === selectedUser.id}
                      className={`relative w-11 h-6 rounded-full transition-colors ${
                        selectedUser.access_level === "full"
                          ? "bg-green-500"
                          : "bg-surface-dim"
                      } ${toggling === selectedUser.id ? "opacity-50" : ""}`}
                    >
                      <span
                        className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${
                          selectedUser.access_level === "full"
                            ? "left-[22px]"
                            : "left-0.5"
                        }`}
                      />
                    </button>
                  </div>

                  {/* Details */}
                  <p className="text-[10px] font-bold text-muted uppercase tracking-wider mb-3">
                    Details
                  </p>
                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between">
                      <span className="text-muted">Payment</span>
                      <span className="font-semibold text-ink">{selectedUser.payment_status}</span>
                    </div>
                    {selectedUser.payment_reference && (
                      <div className="flex justify-between">
                        <span className="text-muted">Reference</span>
                        <span className="font-mono text-ink text-[10px]">
                          {selectedUser.payment_reference.slice(0, 16)}...
                        </span>
                      </div>
                    )}
                    {selectedUser.paid_at && (
                      <div className="flex justify-between">
                        <span className="text-muted">Paid</span>
                        <span className="text-ink">
                          {new Date(selectedUser.paid_at).toLocaleDateString()}
                        </span>
                      </div>
                    )}
                    {selectedUser.invited_at && (
                      <div className="flex justify-between">
                        <span className="text-muted">Invited</span>
                        <span className="text-ink">
                          {new Date(selectedUser.invited_at).toLocaleDateString()}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between">
                      <span className="text-muted">Joined</span>
                      <span className="text-ink">
                        {new Date(selectedUser.created_at).toLocaleDateString()}
                      </span>
                    </div>
                  </div>

                  {/* Deleting is permanent, so it sits apart from the
                      everyday controls and asks for the address in full. */}
                  <div className="mt-6 pt-4 border-t border-surface-dim">
                    {deleteFor !== selectedUser.id ? (
                      <button
                        onClick={() => {
                          setDeleteFor(selectedUser.id);
                          setDeleteTyped("");
                          setDeleteError(null);
                          setDeleteNeedsForce(false);
                        }}
                        className="w-full py-2 text-[11px] font-bold text-red-600 border border-red-200 rounded-lg hover:bg-red-50 transition-colors"
                      >
                        Delete this account
                      </button>
                    ) : (
                      <div>
                        <p className="text-[11px] font-bold text-red-600 mb-1">
                          Permanently delete this account
                        </p>
                        <p className="text-[11px] text-muted leading-relaxed mb-2">
                          Their progress, certificate and profile go with it. This
                          cannot be undone. Type{" "}
                          <span className="font-mono text-ink break-all">
                            {selectedUser.email}
                          </span>{" "}
                          to confirm.
                        </p>
                        <input
                          value={deleteTyped}
                          onChange={(e) => setDeleteTyped(e.target.value)}
                          placeholder="Type the email address"
                          className="w-full px-2.5 py-2 border border-surface-dim rounded-lg text-[11px] font-mono focus:outline-none focus:ring-2 focus:ring-red-400"
                        />

                        {deleteError && (
                          <p className="mt-2 text-[11px] text-red-600 bg-red-50 px-2.5 py-2 rounded-lg leading-relaxed">
                            {deleteError}
                          </p>
                        )}

                        <div className="flex gap-2 mt-3">
                          <button
                            onClick={() => {
                              setDeleteFor(null);
                              setDeleteTyped("");
                              setDeleteError(null);
                              setDeleteNeedsForce(false);
                            }}
                            className="flex-1 py-2 text-[11px] font-bold text-muted bg-surface-dim rounded-lg hover:bg-surface-dim/80"
                          >
                            Cancel
                          </button>
                          <button
                            onClick={() =>
                              handleDelete(
                                selectedUser.id,
                                deleteTyped.trim(),
                                deleteNeedsForce,
                              )
                            }
                            disabled={
                              deleteBusy ||
                              deleteTyped.trim().toLowerCase() !==
                                (selectedUser.email ?? "").toLowerCase()
                            }
                            className="flex-1 py-2 text-[11px] font-bold text-white bg-red-600 rounded-lg hover:bg-red-700 disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            {deleteBusy
                              ? "Deleting…"
                              : deleteNeedsForce
                                ? "Delete anyway"
                                : "Delete"}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ─── Invite Modal ─── */}
        {showInvite && (
          <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-2xl shadow-xl max-w-md w-full p-6">
              <div className="flex items-center justify-between mb-5">
                <h3 className="font-[family-name:var(--font-display)] text-lg font-bold text-ink">
                  Invite User
                </h3>
                <button
                  onClick={() => setShowInvite(false)}
                  className="text-muted hover:text-ink transition-colors"
                >
                  <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
                    <path d="M6 6L14 14M14 6L6 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                  </svg>
                </button>
              </div>

              <p className="text-sm text-muted mb-4">
                One address or a whole cohort. Each person gets full access and
                chooses their own password — nothing for you to pass on.
              </p>

              <form onSubmit={handleInvite} className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">
                    Email addresses
                  </label>
                  <textarea
                    required
                    rows={6}
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    className="w-full px-3 py-2 border border-surface-dim rounded-lg text-sm font-mono resize-y focus:outline-none focus:ring-2 focus:ring-purple-500"
                    placeholder={"ada@example.com\nBola Ade <bola@example.com>\nchidi@example.com, dapo@example.com"}
                  />
                  <p className="text-[11px] text-muted mt-1.5">
                    One per line, or pasted from a sheet. Names are picked up
                    when written as <span className="font-mono">Name &lt;email&gt;</span>.
                    Duplicates are ignored. Up to 100 at a time.
                  </p>
                </div>

                {inviteEmail.trim() && (
                  <p className="text-[11px] text-purple-700 bg-purple-50 px-3 py-2 rounded-lg">
                    {(inviteEmail.match(/[^\s<>,;"']+@[^\s<>,;"']+\.[^\s<>,;"']+/g) || []).length}{" "}
                    address(es) detected
                  </p>
                )}

                {inviteResult?.error && (
                  <p className="text-sm text-red-600 bg-red-50 px-3 py-2 rounded-lg">
                    {inviteResult.error}
                  </p>
                )}

                {inviteResult?.success && (
                  <div className="bg-green-50 border border-green-200 rounded-lg p-3">
                    <p className="text-sm text-green-700 font-semibold">
                      {inviteResult.success}
                    </p>
                  </div>
                )}

                {/* Per-address outcome. With a cohort, "sent 38 of 40" is
                    useless unless you can see which two missed. */}
                {inviteResult?.results && inviteResult.results.length > 1 && (
                  <div className="max-h-52 overflow-y-auto rounded-lg border border-surface-dim divide-y divide-surface-dim">
                    {inviteResult.results.map((r) => (
                      <div key={r.email} className="flex items-start gap-2 px-3 py-2">
                        <span className={`mt-0.5 text-xs ${r.ok ? "text-green-600" : "text-red-600"}`}>
                          {r.ok ? "✓" : "✕"}
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-ink break-all">{r.email}</p>
                          {!r.ok && <p className="text-[11px] text-red-600">{r.message}</p>}
                          {r.ok && r.status === "relinked" && (
                            <p className="text-[11px] text-muted">Existing account — sent a fresh link</p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {inviteResult?.rejected && inviteResult.rejected.length > 0 && (
                  <p className="text-[11px] text-amber-700 bg-amber-50 px-3 py-2 rounded-lg">
                    Couldn&apos;t read {inviteResult.rejected.length} line(s):{" "}
                    <span className="font-mono">{inviteResult.rejected.slice(0, 4).join(" · ")}</span>
                  </p>
                )}

                <div className="flex gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowInvite(false)}
                    className="flex-1 py-2.5 text-xs font-bold text-muted bg-surface-dim rounded-lg hover:bg-surface-dim/80 transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={inviteLoading}
                    className="flex-1 py-2.5 text-xs font-bold text-white bg-purple-600 rounded-lg hover:bg-purple-700 disabled:opacity-60 transition-colors"
                  >
                    {inviteLoading ? "Sending…" : "Send invitations"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ─── Certificates Tab ─── */}
        {activeTab === "certificates" && (
          <div className="bg-white rounded-xl border border-surface-dim overflow-hidden">
            <div className="px-5 py-4 border-b border-surface-dim">
              <h2 className="font-semibold text-ink">Certificate requests</h2>
              <p className="text-sm text-muted mt-1">
                A trainee can request one once they are within 5 lessons of finishing. Approving
                releases the PDF for download and makes the verification page public.
              </p>
              {certNote && <p className="text-sm text-purple-700 mt-2">{certNote}</p>}
            </div>

            {certificates.length === 0 ? (
              <p className="px-5 py-10 text-sm text-muted text-center">
                No requests yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="text-left text-xs uppercase tracking-wide text-muted border-b border-surface-dim">
                      <th className="px-5 py-3 font-medium">Name</th>
                      <th className="px-5 py-3 font-medium">Code</th>
                      <th className="px-5 py-3 font-medium">Lessons</th>
                      <th className="px-5 py-3 font-medium">Requested</th>
                      <th className="px-5 py-3 font-medium">Status</th>
                      <th className="px-5 py-3 font-medium text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {certificates.map((c) => (
                      <tr key={c.id} className="border-b border-surface-dim last:border-0">
                        <td className="px-5 py-3">
                          <div className="font-medium text-ink">{c.recipient_name}</div>
                          <div className="text-xs text-muted">{c.email}</div>
                        </td>
                        <td className="px-5 py-3 font-mono text-xs text-muted">{c.code}</td>
                        <td className="px-5 py-3 text-sm tabular-nums text-muted">
                          {c.lessons_completed ?? "—"} / {c.lessons_total ?? "—"}
                        </td>
                        <td className="px-5 py-3 text-sm text-muted">
                          {new Date(c.requested_at).toLocaleDateString("en-GB", {
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                          })}
                        </td>
                        <td className="px-5 py-3">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${
                              c.status === "approved"
                                ? "bg-green-50 text-green-700"
                                : c.status === "revoked"
                                  ? "bg-red-50 text-red-700"
                                  : "bg-amber-50 text-amber-700"
                            }`}
                          >
                            {c.status === "approved"
                              ? "Approved"
                              : c.status === "revoked"
                                ? "Revoked"
                                : "Pending"}
                          </span>
                        </td>
                        <td className="px-5 py-3 text-right">
                          {c.status === "pending" && (
                            <button
                              onClick={() => decideCertificate(c.id, "approve")}
                              disabled={certBusy === c.id}
                              className="rounded-lg bg-purple-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-purple-700 disabled:opacity-60"
                            >
                              {certBusy === c.id ? "Working…" : "Approve"}
                            </button>
                          )}
                          {c.status === "approved" && (
                            <button
                              onClick={() => decideCertificate(c.id, "revoke")}
                              disabled={certBusy === c.id}
                              className="rounded-lg border border-surface-dim px-3 py-1.5 text-xs font-medium text-muted hover:text-ink disabled:opacity-60"
                            >
                              {certBusy === c.id ? "Working…" : "Revoke"}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* ─── Placements Tab ─── */}
        {activeTab === "placements" && (
          <div className="space-y-4">
            <div className="bg-white rounded-xl border border-surface-dim overflow-hidden">
              <div className="px-5 py-4 border-b border-surface-dim flex items-start justify-between gap-4">
                <div>
                  <h2 className="font-semibold text-ink">Send a role to someone</h2>
                  <p className="text-sm text-muted mt-1">
                    It lands on their Placement page straight away. They see everything
                    except your private note, and answer yes or no themselves.
                  </p>
                </div>
                <button
                  onClick={() => setShowSendForm((v) => !v)}
                  className="shrink-0 rounded-lg bg-purple-600 px-4 py-2 text-xs font-bold text-white hover:bg-purple-700"
                >
                  {showSendForm ? "Cancel" : "New opportunity"}
                </button>
              </div>

              {showSendForm && (
                <form onSubmit={sendPlacement} className="px-5 py-5 space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="block">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-muted">Who</span>
                      <select
                        required
                        value={form.userId}
                        onChange={(e) => setForm({ ...form, userId: e.target.value })}
                        className="mt-1.5 w-full rounded-lg border border-surface-dim bg-white px-3 py-2 text-sm"
                      >
                        <option value="">Choose a trainee…</option>
                        {users.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.full_name || u.email} {u.full_name ? `· ${u.email}` : ""}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="block">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-muted">Type of role</span>
                      <select
                        value={form.engagementType}
                        onChange={(e) => setForm({ ...form, engagementType: e.target.value })}
                        className="mt-1.5 w-full rounded-lg border border-surface-dim bg-white px-3 py-2 text-sm"
                      >
                        <option value="direct_hire">Direct client hire</option>
                        <option value="outsourced">Outsourced role</option>
                        <option value="contract">Contract</option>
                        <option value="trial">Paid trial</option>
                      </select>
                    </label>

                    <label className="block">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-muted">Role title</span>
                      <input
                        required
                        value={form.roleTitle}
                        onChange={(e) => setForm({ ...form, roleTitle: e.target.value })}
                        placeholder="Acquisitions Cold Caller"
                        className="mt-1.5 w-full rounded-lg border border-surface-dim bg-white px-3 py-2 text-sm"
                      />
                    </label>

                    <label className="block">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-muted">
                        Client <span className="font-normal normal-case">(optional)</span>
                      </span>
                      <input
                        value={form.clientName}
                        onChange={(e) => setForm({ ...form, clientName: e.target.value })}
                        placeholder="Leave blank to keep it unnamed"
                        className="mt-1.5 w-full rounded-lg border border-surface-dim bg-white px-3 py-2 text-sm"
                      />
                    </label>
                  </div>

                  <label className="block">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-muted">What the job is</span>
                    <textarea
                      required
                      rows={4}
                      value={form.description}
                      onChange={(e) => setForm({ ...form, description: e.target.value })}
                      placeholder="A US property investor needs a cold caller for their seller pipeline…"
                      className="mt-1.5 w-full rounded-lg border border-surface-dim bg-white px-3 py-2 text-sm resize-y"
                    />
                  </label>

                  <label className="block">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-muted">
                      What they&apos;d be doing <span className="font-normal normal-case">(optional)</span>
                    </span>
                    <textarea
                      rows={3}
                      value={form.responsibilities}
                      onChange={(e) => setForm({ ...form, responsibilities: e.target.value })}
                      placeholder="150-200 dials a day from a provided list. Qualify and hand off to acquisitions…"
                      className="mt-1.5 w-full rounded-lg border border-surface-dim bg-white px-3 py-2 text-sm resize-y"
                    />
                  </label>

                  <div className="grid gap-4 sm:grid-cols-3">
                    {([
                      ["schedule", "Hours", "9am–5pm EST, Mon–Fri"],
                      ["compensation", "Pay", "$600/mo + bonus"],
                      ["location", "Location", "Remote (US client)"],
                    ] as const).map(([key, label, ph]) => (
                      <label key={key} className="block">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-muted">{label}</span>
                        <input
                          value={form[key]}
                          onChange={(e) => setForm({ ...form, [key]: e.target.value })}
                          placeholder={ph}
                          className="mt-1.5 w-full rounded-lg border border-surface-dim bg-white px-3 py-2 text-sm"
                        />
                      </label>
                    ))}
                  </div>

                  <label className="block">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-muted">
                      A line for them <span className="font-normal normal-case">(optional, shown on their page)</span>
                    </span>
                    <input
                      value={form.statusMessage}
                      onChange={(e) => setForm({ ...form, statusMessage: e.target.value })}
                      placeholder="Client wants to speak to two people this week — say yes by Thursday."
                      className="mt-1.5 w-full rounded-lg border border-surface-dim bg-white px-3 py-2 text-sm"
                    />
                  </label>

                  <label className="block">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-muted">
                      Private note <span className="font-normal normal-case">(never shown to the trainee)</span>
                    </span>
                    <input
                      value={form.adminNote}
                      onChange={(e) => setForm({ ...form, adminNote: e.target.value })}
                      placeholder="Client pays 40% margin. Second choice if Tolu says no."
                      className="mt-1.5 w-full rounded-lg border border-surface-dim bg-white px-3 py-2 text-sm"
                    />
                  </label>

                  <button
                    type="submit"
                    disabled={placementBusy}
                    className="rounded-lg bg-purple-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-purple-700 disabled:opacity-60"
                  >
                    {placementBusy ? "Sending…" : "Send to trainee"}
                  </button>
                </form>
              )}

              {placementNote && (
                <p className="px-5 pb-4 text-sm text-purple-700">{placementNote}</p>
              )}
            </div>

            {/* Everything sent so far */}
            <div className="bg-white rounded-xl border border-surface-dim overflow-hidden">
              <div className="px-5 py-4 border-b border-surface-dim">
                <h2 className="font-semibold text-ink">Pipeline</h2>
                <p className="text-sm text-muted mt-1">
                  Change a stage and the trainee&apos;s page updates with it.
                </p>
              </div>

              {placements.length === 0 ? (
                <p className="px-5 py-10 text-sm text-muted text-center">
                  Nothing sent yet.
                </p>
              ) : (
                <div className="divide-y divide-surface-dim">
                  {placements.map((p) => (
                    <div key={p.id} className="px-5 py-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-medium text-ink">{p.role_title}</p>
                          <p className="text-xs text-muted mt-0.5">
                            {p.trainee_name || p.trainee_email}
                            {p.client_name ? ` · ${p.client_name}` : ""}
                          </p>
                        </div>
                        <select
                          value={p.status}
                          disabled={placementBusy}
                          onChange={(e) => movePlacement(p.id, e.target.value)}
                          className="shrink-0 rounded-lg border border-surface-dim bg-white px-2.5 py-1.5 text-xs"
                        >
                          {PLACEMENT_STAGES.map((st) => (
                            <option key={st} value={st}>
                              {st.charAt(0).toUpperCase() + st.slice(1)}
                            </option>
                          ))}
                        </select>
                      </div>
                      {p.admin_note && (
                        <p className="mt-2 text-xs text-muted italic">
                          Private: {p.admin_note}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ─── Quizzes Tab ─── */}
        {activeTab === "quizzes" && (
          <div>
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-[family-name:var(--font-display)] text-lg font-bold text-ink">
                Quiz Management
              </h2>
            </div>

            <div className="space-y-3">
              {quizzes.map((quiz) => {
                const isExpanded = expandedQuiz === quiz.lessonId;
                return (
                  <div key={quiz.lessonId} className="bg-white border border-surface-dim rounded-xl overflow-hidden">
                    <button
                      onClick={() => setExpandedQuiz(isExpanded ? null : quiz.lessonId)}
                      className="w-full flex items-center gap-4 p-4 text-left hover:bg-surface-dim/30 transition-colors"
                    >
                      <div className="w-10 h-10 rounded-xl bg-blue-100 text-blue-600 flex items-center justify-center flex-shrink-0">
                        <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
                          <circle cx="10" cy="10" r="7" stroke="currentColor" strokeWidth="1.5" />
                          <path d="M8 8C8 6.9 8.9 6 10 6C11.1 6 12 6.9 12 8C12 9.1 11.1 10 10 10V11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                          <circle cx="10" cy="13.5" r="0.75" fill="currentColor" />
                        </svg>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-bold text-ink">{quiz.lessonTitle}</p>
                        <p className="text-[11px] text-muted">
                          {quiz.weekTitle} &middot; {quiz.dayTitle}
                        </p>
                      </div>
                      <span className="text-xs font-semibold text-blue-600 bg-blue-50 px-2.5 py-1 rounded-full">
                        {quiz.questions.length} questions
                      </span>
                      <svg
                        width="16" height="16" viewBox="0 0 16 16" fill="none"
                        className={`text-muted transition-transform ${isExpanded ? "rotate-180" : ""}`}
                      >
                        <path d="M4 6L8 10L12 6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                      </svg>
                    </button>

                    {isExpanded && (
                      <div className="border-t border-surface-dim px-4 py-4">
                        <div className="space-y-3">
                          {quiz.questions.map((q, i) => (
                            <div key={q.id} className="p-4 bg-surface-dim/40 rounded-lg">
                              <div className="flex items-start gap-3">
                                <span className="w-6 h-6 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center text-[11px] font-bold flex-shrink-0 mt-0.5">
                                  {i + 1}
                                </span>
                                <div className="flex-1">
                                  <p className="text-sm font-semibold text-ink mb-2">{q.question}</p>
                                  <div className="space-y-1.5">
                                    {q.options.map((opt, j) => (
                                      <div
                                        key={j}
                                        className={`flex items-center gap-2 text-xs px-3 py-2 rounded-lg ${
                                          j === q.correctIndex
                                            ? "bg-green-50 border border-green-200 text-green-800 font-semibold"
                                            : "bg-white border border-surface-dim text-ink/70"
                                        }`}
                                      >
                                        <span className="font-bold text-[10px]">{String.fromCharCode(65 + j)}.</span>
                                        {opt}
                                        {j === q.correctIndex && (
                                          <span className="ml-auto text-green-600 text-[10px] font-bold">&check; Correct</span>
                                        )}
                                      </div>
                                    ))}
                                  </div>
                                  <div className="mt-2 p-2 bg-amber-50 border border-amber-200 rounded-lg">
                                    <p className="text-[11px] text-amber-800">
                                      <span className="font-bold">Explanation:</span> {q.explanation}
                                    </p>
                                  </div>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ─── Role Plays Tab ─── */}
        {activeTab === "roleplays" && (
          <div>
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-[family-name:var(--font-display)] text-lg font-bold text-ink">
                Role Play Scenarios
              </h2>
            </div>

            <div className="space-y-3">
              {roleplays.map((rp) => {
                const isExpanded = expandedRoleplay === rp.lessonId;
                return (
                  <div key={rp.lessonId} className="bg-white border border-surface-dim rounded-xl overflow-hidden">
                    <button
                      onClick={() => setExpandedRoleplay(isExpanded ? null : rp.lessonId)}
                      className="w-full flex items-center gap-4 p-4 text-left hover:bg-surface-dim/30 transition-colors"
                    >
                      <div className="w-10 h-10 rounded-xl bg-orange-100 text-orange-600 flex items-center justify-center flex-shrink-0">
                        <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
                          <circle cx="7" cy="8" r="3" stroke="currentColor" strokeWidth="1.5" />
                          <circle cx="13" cy="8" r="3" stroke="currentColor" strokeWidth="1.5" />
                          <path d="M3 17C3 14.8 4.8 13 7 13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                          <path d="M17 17C17 14.8 15.2 13 13 13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                        </svg>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-bold text-ink">{rp.lessonTitle}</p>
                        <p className="text-[11px] text-muted">
                          {rp.weekTitle} &middot; {rp.dayTitle}
                        </p>
                      </div>
                      <svg
                        width="16" height="16" viewBox="0 0 16 16" fill="none"
                        className={`text-muted transition-transform ${isExpanded ? "rotate-180" : ""}`}
                      >
                        <path d="M4 6L8 10L12 6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                      </svg>
                    </button>

                    {isExpanded && (
                      <div className="border-t border-surface-dim px-4 py-4">
                        <div className="p-4 bg-orange-50/50 rounded-lg border border-orange-200/50">
                          <p className="text-sm text-ink/80 whitespace-pre-line leading-relaxed">
                            {rp.content}
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ─── Downloads Tab ─── */}
        {activeTab === "downloads" && (
          <div>
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-[family-name:var(--font-display)] text-lg font-bold text-ink">
                Downloadable Resources
              </h2>
            </div>

            <div className="bg-white border border-surface-dim rounded-xl overflow-hidden">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-surface-dim">
                    <th className="text-left text-[10px] font-bold text-muted uppercase tracking-wider px-5 py-3">File</th>
                    <th className="text-left text-[10px] font-bold text-muted uppercase tracking-wider px-5 py-3">Location</th>
                    <th className="text-left text-[10px] font-bold text-muted uppercase tracking-wider px-5 py-3">Lesson</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-dim">
                  {downloads.map((dl, i) => (
                    <tr key={i} className="hover:bg-surface-dim/30 transition-colors">
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-2">
                          <div className="w-8 h-8 rounded-lg bg-teal-100 text-teal-600 flex items-center justify-center flex-shrink-0">
                            <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                              <path d="M7 2V9M7 9L4 6M7 9L10 6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                              <path d="M3 11V12H11V11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                            </svg>
                          </div>
                          <span className="text-sm font-semibold text-ink">{dl.file}</span>
                        </div>
                      </td>
                      <td className="px-5 py-3">
                        <span className="text-xs text-muted">{dl.weekTitle} &middot; {dl.dayTitle}</span>
                      </td>
                      <td className="px-5 py-3">
                        <span className="text-xs text-muted">{dl.lessonTitle}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ─── Content Tab ─── */}
        {activeTab === "content" && (
          <div>
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-[family-name:var(--font-display)] text-lg font-bold text-ink">
                Curriculum Overview
              </h2>
            </div>

            <div className="space-y-4">
              {curriculum.map((week) => (
                <div key={week.id} className="bg-white border border-surface-dim rounded-xl overflow-hidden">
                  <div className="px-5 py-4 bg-surface-dim/30 border-b border-surface-dim">
                    <div className="flex items-center gap-3">
                      <span className="text-xl">{week.icon}</span>
                      <div>
                        <p className="text-sm font-bold text-ink">Module {week.week}: {week.title}</p>
                        <p className="text-xs text-muted">{week.subtitle} &middot; {week.days.length} days &middot; {week.days.reduce((s, d) => s + d.lessons.length, 0)} lessons</p>
                      </div>
                    </div>
                  </div>
                  <div className="divide-y divide-surface-dim">
                    {week.days.map((day) => {
                      const typeCounts: Record<string, number> = {};
                      day.lessons.forEach((l) => {
                        typeCounts[l.type] = (typeCounts[l.type] || 0) + 1;
                      });
                      const typeColorMap: Record<string, string> = {
                        video: "bg-red-100 text-red-700",
                        slides: "bg-purple-100 text-purple-700",
                        reading: "bg-amber-100 text-amber-700",
                        exercise: "bg-green-100 text-green-700",
                        quiz: "bg-blue-100 text-blue-700",
                        roleplay: "bg-orange-100 text-orange-700",
                        download: "bg-teal-100 text-teal-700",
                      };
                      const typeLabelMap: Record<string, string> = {
                        video: "Video", slides: "Slides", reading: "Reading",
                        exercise: "Exercise", quiz: "Quiz", roleplay: "Role Play", download: "Download",
                      };

                      return (
                        <div key={day.id} className="px-5 py-3 flex items-center gap-4">
                          <span className="w-7 h-7 rounded-lg bg-purple-100 text-purple-700 flex items-center justify-center text-xs font-bold flex-shrink-0">
                            {day.day}
                          </span>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-semibold text-ink">{day.title}</p>
                            <p className="text-xs text-muted truncate">{day.description}</p>
                          </div>
                          <div className="flex gap-1 flex-shrink-0">
                            {Object.entries(typeCounts).map(([type, count]) => (
                              <span
                                key={type}
                                className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${typeColorMap[type] || "bg-surface-dim text-muted"}`}
                              >
                                {count} {typeLabelMap[type] || type}
                              </span>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
