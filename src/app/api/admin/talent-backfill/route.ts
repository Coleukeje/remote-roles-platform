import { createAdminClient } from "@/lib/supabase/admin";
import { getStaffUser } from "@/lib/staff";
import { syncToTalentPool, toTalentPayload } from "@/lib/talent-sync";

/**
 * Re-push stored profiles into the HR Talent Pool.
 *
 * The normal path pushes a profile at the moment the trainee saves it. That
 * leaves two gaps: profiles written before the bridge existed, and profiles
 * the team portal refused for a reason since fixed. This walks what is already
 * stored and sends it again.
 *
 * It cannot invent what was never filled in. A trainee who has not completed
 * the profile form has no row here and nothing to push — no run of this will
 * put them in front of HR.
 *
 * Sends are sequential on purpose. The team portal is a small instance and a
 * burst of parallel writes is how you take it down during a working day; the
 * whole set is a few dozen rows, so the wait costs nothing.
 */

export const maxDuration = 60;

type Result = {
  email: string;
  status: "synced" | "failed" | "skipped";
  detail?: string;
};

export async function POST(request: Request) {
  try {
    const staff = await getStaffUser();
    if (!staff) {
      return Response.json({ error: "Unauthorized" }, { status: 403 });
    }

    // `retryFailedOnly` is the cheap, safe default for day-to-day use: it
    // touches nothing that is already working.
    let retryFailedOnly = false;
    try {
      const body = await request.json();
      retryFailedOnly = Boolean(body?.retryFailedOnly);
    } catch {
      /* no body is fine */
    }

    const admin = createAdminClient();

    const { data: rows, error } = await admin
      .from("trainee_profiles")
      .select("*")
      .order("updated_at", { ascending: false });

    if (error) {
      return Response.json({ error: error.message }, { status: 500 });
    }

    // trainee_profiles has no email; it lives on the account row.
    const { data: accounts, error: accountsError } = await admin
      .from("profiles")
      .select("id, email");

    if (accountsError) {
      return Response.json({ error: accountsError.message }, { status: 500 });
    }

    const emailById = new Map(
      (accounts ?? []).map((a) => [a.id as string, a.email as string]),
    );

    const results: Result[] = [];

    for (const row of rows ?? []) {
      const email = emailById.get(row.user_id as string);

      if (!email) {
        results.push({
          email: `(no account for ${row.user_id})`,
          status: "skipped",
          detail: "Profile row has no matching account.",
        });
        continue;
      }

      if (retryFailedOnly && !row.talent_sync_error) {
        results.push({ email, status: "skipped", detail: "Already synced." });
        continue;
      }

      const outcome = await syncToTalentPool(toTalentPayload(row, email));

      if (outcome.ok) {
        await admin
          .from("trainee_profiles")
          .update({
            talent_synced_at: new Date().toISOString(),
            talent_sync_error: null,
          })
          .eq("user_id", row.user_id);
        results.push({ email, status: "synced" });
      } else {
        // Keep the reason. It is the only record of why someone never
        // reached HR, and it is what the staff list shows.
        await admin
          .from("trainee_profiles")
          .update({ talent_sync_error: outcome.error })
          .eq("user_id", row.user_id);
        results.push({ email, status: "failed", detail: outcome.error });
      }
    }

    const summary = {
      synced: results.filter((r) => r.status === "synced").length,
      failed: results.filter((r) => r.status === "failed").length,
      skipped: results.filter((r) => r.status === "skipped").length,
    };

    console.log(
      `[talent-backfill] by ${staff.email}: ${JSON.stringify(summary)}`,
    );

    return Response.json({ summary, results });
  } catch (e) {
    console.error("Talent backfill error:", e);
    const msg = e instanceof Error ? e.message : String(e);
    return Response.json({ error: msg }, { status: 500 });
  }
}
