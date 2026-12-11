import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { getStaffUser } from "@/lib/staff";
import { NextRequest } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";

/** Most people in one go. Beyond this the email provider's hourly limit is
 *  the real ceiling anyway, and a half-finished batch is worse than a
 *  refused one. */
const MAX_PER_BATCH = 100;

type Entry = { email: string; name: string };

/**
 * Pull addresses out of whatever was pasted in. People send lists as
 * newlines, commas, "Name <email>", or a column copied out of a sheet —
 * all of which should work without anyone reformatting anything.
 */
export function parseInviteList(raw: string): { entries: Entry[]; rejected: string[] } {
  const EMAIL = /[^\s<>,;"']+@[^\s<>,;"']+\.[^\s<>,;"']+/g;
  const seen = new Set<string>();
  const entries: Entry[] = [];
  const rejected: string[] = [];

  for (const rawLine of raw.split(/[\n\r;]+/)) {
    const line = rawLine.trim();
    if (!line) continue;

    const found = line.match(EMAIL);

    if (!found || found.length === 0) {
      rejected.push(line);
      continue;
    }

    // Several addresses on one line — a pasted row or a comma-separated
    // list. Take them all and don't try to attach names to any of them.
    if (found.length > 1) {
      for (const f of found) {
        const email = f.toLowerCase();
        if (!seen.has(email)) { seen.add(email); entries.push({ email, name: "" }); }
      }
      continue;
    }

    // Exactly one address: whatever precedes it is probably the name.
    const email = found[0].toLowerCase();
    const name = line
      .replace(found[0], "")
      .replace(/[<>,"'\t]/g, " ")
      .trim()
      .replace(/\s+/g, " ");

    if (seen.has(email)) continue;
    seen.add(email);
    entries.push({ email, name });
  }

  return { entries, rejected };
}

async function inviteOne(
  admin: SupabaseClient,
  anon: SupabaseClient,
  staffId: string,
  origin: string,
  { email, name }: Entry,
): Promise<{ email: string; ok: boolean; status: string; message: string }> {
  const { data: existingProfiles } = await admin
    .from("profiles")
    .select("id, email, access_level")
    .eq("email", email)
    .limit(1);

  if (existingProfiles && existingProfiles.length > 0) {
    const existing = existingProfiles[0];

    if (existing.access_level !== "full") {
      await admin
        .from("profiles")
        .update({
          access_level: "full",
          invited_by: staffId,
          invited_at: new Date().toISOString(),
        })
        .eq("id", existing.id);
    }

    // Mark them as still owing a password. The proxy holds anyone carrying
    // this flag on /reset-password, so a link that gets half-used can't
    // leave someone inside the app with no way back in later.
    await admin.auth.admin.updateUserById(existing.id, {
      user_metadata: { must_set_password: true },
    });

    // Invite links expire. Someone invited last week who never opened it
    // can't be re-invited (the account exists) and has no password — so
    // send a fresh set-password link instead of failing.
    const { error: linkError } = await anon.auth.resetPasswordForEmail(email, {
      redirectTo: `${origin}/reset-password`,
    });

    return {
      email,
      ok: !linkError,
      status: linkError ? "failed" : "relinked",
      message: linkError
        ? `Already had an account and now has full access, but the email failed: ${linkError.message}`
        : "Already had an account. Granted full access and sent a fresh password link.",
    };
  }

  const { data: newUser, error: createError } =
    await admin.auth.admin.inviteUserByEmail(email, {
      redirectTo: `${origin}/reset-password`,
      data: { full_name: name || "", must_set_password: true },
    });

  if (createError) {
    return { email, ok: false, status: "failed", message: createError.message };
  }

  if (newUser?.user) {
    await new Promise((r) => setTimeout(r, 400)); // let the profile trigger fire
    await admin.from("profiles").upsert({
      id: newUser.user.id,
      full_name: name || "",
      email,
      access_level: "full",
      invited_by: staffId,
      invited_at: new Date().toISOString(),
    });
  }

  return { email, ok: true, status: "invited", message: "Invite sent." };
}

/**
 * POST — invite one person or a whole cohort.
 *   { email, name }  → single, as before
 *   { emails: "..." } → a pasted list, in whatever shape it arrived
 */
export async function POST(request: NextRequest) {
  try {
    const staff = await getStaffUser();
    if (!staff) return Response.json({ error: "Unauthorized" }, { status: 403 });

    const body = await request.json();
    const origin = new URL(request.url).origin;

    let entries: Entry[] = [];
    let rejected: string[] = [];

    if (typeof body.emails === "string" && body.emails.trim()) {
      ({ entries, rejected } = parseInviteList(body.emails));
    } else if (Array.isArray(body.emails)) {
      ({ entries, rejected } = parseInviteList(body.emails.join("\n")));
    } else if (body.email) {
      ({ entries, rejected } = parseInviteList(
        body.name ? `${body.name} <${body.email}>` : String(body.email),
      ));
    }

    if (!entries.length) {
      return Response.json(
        {
          error: rejected.length
            ? `No valid email addresses found. Couldn't read: ${rejected.slice(0, 5).join(", ")}`
            : "Enter at least one email address.",
        },
        { status: 400 },
      );
    }

    if (entries.length > MAX_PER_BATCH) {
      return Response.json(
        { error: `That's ${entries.length} addresses. Send at most ${MAX_PER_BATCH} at a time.` },
        { status: 400 },
      );
    }

    const admin = createAdminClient();
    // Same reasoning as the admin client: the recovery link is minted here
    // and opened elsewhere, so it must not be a PKCE link.
    const anon = createSupabaseClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { auth: { persistSession: false, flowType: "implicit" } },
    );

    // Sequential, not parallel. The mail provider rate-limits per hour and
    // firing forty at once is the fastest way to get the rest rejected.
    const results = [];
    for (const entry of entries) {
      results.push(await inviteOne(admin, anon, staff.id, origin, entry));
    }

    const sent = results.filter((r) => r.ok).length;
    const failed = results.filter((r) => !r.ok);

    return Response.json({
      success: sent > 0,
      sent,
      total: results.length,
      results,
      rejected,
      message:
        results.length === 1
          ? results[0].message
          : failed.length === 0
            ? `Sent ${sent} invitation${sent === 1 ? "" : "s"}.`
            : `Sent ${sent} of ${results.length}. ${failed.length} failed — see the list below.`,
    });
  } catch (error) {
    console.error("Invite error:", error);
    return Response.json({ error: "Failed to send invitations" }, { status: 500 });
  }
}
