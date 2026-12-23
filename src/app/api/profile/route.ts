import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { syncToTalentPool, toTalentPayload } from "@/lib/talent-sync";
import { NextRequest } from "next/server";

const TEXT_FIELDS = [
  "full_name", "phone", "whatsapp", "country", "city",
  "track", "headline", "summary",
  "availability", "setup",
  "vocaroo_url", "loom_url", "resume_url", "linkedin", "photo_url",
] as const;

const DATE_FIELDS = ["trained_on", "start_date"] as const;
const ARRAY_FIELDS = ["skills", "tools", "languages"] as const;

// Clamped to the same range the database constraint enforces, so a tampered
// request fails here with a clear message rather than as a 500 from Postgres.
const NUMBER_FIELDS = [["years_experience", 0, 20]] as const;

/** GET — the signed-in trainee's own profile. */
export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const admin = createAdminClient();
  const { data } = await admin
    .from("trainee_profiles")
    .select("*")
    .eq("user_id", user.id)
    .maybeSingle();

  // Fall back to the name on the account so the form isn't blank on day one.
  let seedName: string | null = null;
  if (!data) {
    const { data: base } = await admin
      .from("profiles")
      .select("full_name")
      .eq("id", user.id)
      .maybeSingle();
    seedName = base?.full_name ?? null;
  }

  return Response.json({
    profile: data ?? null,
    seed: { full_name: seedName },
    email: user.email,
  });
}

/** PUT — save the profile, then push it to the HR Talent Pool. */
export async function PUT(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json();
  const row: Record<string, unknown> = { user_id: user.id };

  for (const f of TEXT_FIELDS) {
    if (f in body) {
      const v = typeof body[f] === "string" ? body[f].trim() : null;
      row[f] = v || null;
    }
  }
  for (const f of DATE_FIELDS) {
    if (f in body) row[f] = body[f] || null; // '' would be an invalid date
  }
  for (const f of ARRAY_FIELDS) {
    if (f in body) {
      row[f] = Array.isArray(body[f])
        ? body[f].map((s: unknown) => String(s).trim()).filter(Boolean)
        : String(body[f] ?? "")
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean);
    }
  }
  for (const [f, min, max] of NUMBER_FIELDS) {
    if (f in body) {
      const n = Number(body[f]);
      row[f] = Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : null;
    }
  }

  if ("experience" in body) {
    const list = Array.isArray(body.experience) ? body.experience : [];
    row.experience = list
      .filter((e: Record<string, unknown>) => e && (e.title || e.company))
      .map((e: Record<string, unknown>) => ({
        title: String(e.title ?? "").trim(),
        company: String(e.company ?? "").trim(),
        industry: String(e.industry ?? "").trim(),
        years: String(e.years ?? "").trim(),
        duties: String(e.duties ?? "").trim(),
      }));
  }

  const admin = createAdminClient();
  const { data: saved, error } = await admin
    .from("trainee_profiles")
    .upsert(row, { onConflict: "user_id" })
    .select("*")
    .single();

  if (error) {
    console.error("Profile save failed:", error);
    return Response.json({ error: "Couldn't save your profile." }, { status: 500 });
  }

  // The save is what matters; the HR push is best-effort and its outcome is
  // recorded on the row so staff can see who hasn't landed in the pool.
  const sync = await syncToTalentPool(
    toTalentPayload(saved as Record<string, unknown>, user.email ?? ""),
  );

  await admin
    .from("trainee_profiles")
    .update({
      talent_synced_at: sync.ok ? new Date().toISOString() : saved.talent_synced_at,
      talent_sync_error: sync.ok ? null : sync.error,
    })
    .eq("user_id", user.id);

  return Response.json({
    success: true,
    profile: saved,
    talentPool: sync.ok
      ? { ok: true, photo: sync.withPhoto }
      : { ok: false, error: sync.error },
  });
}
