import { NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getStaffUser } from "@/lib/staff";

// GET: List all users with their profiles
export async function GET() {
  try {
    const user = await getStaffUser();

    if (!user) {
      return Response.json({ error: "Unauthorized" }, { status: 403 });
    }

    const admin = createAdminClient();
    const { data: profiles, error } = await admin
      .from("profiles")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      return Response.json({ error: error.message }, { status: 500 });
    }

    // Talent Pool state, so staff can see who has reached HR without asking.
    // A separate read rather than a join: PostgREST can only embed across a
    // declared foreign key, and trainee_profiles points at auth.users, not at
    // profiles. Two reads of a few dozen rows is not worth a schema change.
    const { data: talent } = await admin
      .from("trainee_profiles")
      .select("user_id, full_name, talent_synced_at, talent_sync_error");

    const byUser = new Map(
      (talent ?? []).map((t) => [t.user_id as string, t]),
    );

    const users = (profiles ?? []).map((p) => {
      const t = byUser.get(p.id as string);
      // Four states, because they need four different responses: chase the
      // trainee, chase HR, fix the data, or nothing.
      const talent_state = !t
        ? "no_profile"
        : t.talent_sync_error
          ? "error"
          : t.talent_synced_at
            ? "synced"
            : "pending";
      return {
        ...p,
        talent_state,
        talent_synced_at: t?.talent_synced_at ?? null,
        talent_sync_error: t?.talent_sync_error ?? null,
      };
    });

    return Response.json({ users });
  } catch (error) {
    console.error("Admin users error:", error);
    return Response.json({ error: "Failed to fetch users" }, { status: 500 });
  }
}

// PATCH: Update a user's access level, or their staff role
export async function PATCH(request: NextRequest) {
  try {
    const user = await getStaffUser();

    if (!user) {
      return Response.json({ error: "Unauthorized" }, { status: 403 });
    }

    const body = await request.json();
    const { userId, accessLevel, role } = body;

    if (!userId) {
      return Response.json({ error: "userId is required" }, { status: 400 });
    }

    const admin = createAdminClient();

    // ── Role change ───────────────────────────────────────────────
    if (role !== undefined) {
      if (!["student", "admin"].includes(role)) {
        return Response.json({ error: "Invalid role" }, { status: 400 });
      }

      // Removing your own admin rights locks you out of the panel that
      // grants them, so it is refused here rather than discovered later.
      if (userId === user.id && role !== "admin") {
        return Response.json(
          { error: "You can't remove your own admin access. Ask another admin to do it." },
          { status: 400 },
        );
      }

      // The last admin standing can't be demoted either.
      if (role !== "admin") {
        const { count } = await admin
          .from("profiles")
          .select("id", { count: "exact", head: true })
          .eq("role", "admin");
        if ((count ?? 0) <= 1) {
          return Response.json(
            { error: "That's the only admin left. Promote someone else first." },
            { status: 400 },
          );
        }
      }

      const { error: roleError } = await admin
        .from("profiles")
        .update({
          role,
          // Staff see the whole programme; nobody should be supporting
          // trainees from behind the paywall they're asking about.
          ...(role === "admin" ? { access_level: "full" } : {}),
        })
        .eq("id", userId);

      if (roleError) {
        return Response.json({ error: roleError.message }, { status: 500 });
      }

      return Response.json({ success: true, role });
    }

    // ── Access level change ───────────────────────────────────────
    if (!["free", "full"].includes(accessLevel)) {
      return Response.json(
        { error: "Invalid userId or accessLevel" },
        { status: 400 },
      );
    }

    const { error } = await admin
      .from("profiles")
      .update({
        access_level: accessLevel,
        // If granting full via admin, mark as invited
        ...(accessLevel === "full"
          ? { invited_by: user.id, invited_at: new Date().toISOString() }
          : {}),
      })
      .eq("id", userId);

    if (error) {
      return Response.json({ error: error.message }, { status: 500 });
    }

    return Response.json({ success: true });
  } catch (error) {
    console.error("Admin update error:", error);
    return Response.json(
      { error: "Failed to update user" },
      { status: 500 },
    );
  }
}

/**
 * DELETE: remove a user outright — auth record and profile.
 *
 * This is irreversible and there is no undo, so the guards matter more
 * than the convenience. The caller must pass the account's own email as
 * `confirmEmail`; a mistyped or stale row id then deletes nothing rather
 * than the wrong person.
 */
export async function DELETE(request: NextRequest) {
  try {
    const staff = await getStaffUser();
    if (!staff) return Response.json({ error: "Unauthorized" }, { status: 403 });

    const { userId, confirmEmail, force } = await request.json();
    if (!userId || !confirmEmail) {
      return Response.json(
        { error: "A user and a confirming email address are both required." },
        { status: 400 },
      );
    }

    const admin = createAdminClient();

    const { data: target } = await admin
      .from("profiles")
      .select("id, email, full_name, role, access_level, payment_status")
      .eq("id", userId)
      .maybeSingle();

    if (!target) {
      return Response.json({ error: "No such user." }, { status: 404 });
    }

    // The typed address must match the row being deleted. This is what
    // stops a stale list or a misclick taking out the wrong account.
    if ((target.email ?? "").toLowerCase() !== String(confirmEmail).toLowerCase()) {
      return Response.json(
        { error: "That email doesn't match this account. Nothing was deleted." },
        { status: 400 },
      );
    }

    if (userId === staff.id) {
      return Response.json(
        { error: "You can't delete your own account." },
        { status: 400 },
      );
    }

    if (target.role === "admin") {
      return Response.json(
        { error: "Demote this admin to trainee first, then delete." },
        { status: 400 },
      );
    }

    // Someone who paid has a receipt and possibly a certificate. Deleting
    // them loses both, so it takes a deliberate second pass.
    if (target.payment_status === "paid" && !force) {
      return Response.json(
        {
          error:
            "This account has paid. Deleting it loses their payment record and certificate. Re-send with force to go ahead.",
          requiresForce: true,
        },
        { status: 409 },
      );
    }

    // Deleting the auth user cascades to every table keyed on auth.users.
    const { error: authError } = await admin.auth.admin.deleteUser(userId);
    if (authError) {
      return Response.json({ error: authError.message }, { status: 500 });
    }

    // The profile row usually goes with it; clear any remainder so a
    // deleted address can be invited again cleanly.
    await admin.from("profiles").delete().eq("id", userId);

    console.info(
      `User deleted: ${target.email} (${userId}) by ${staff.id} at ${new Date().toISOString()}`,
    );

    return Response.json({
      success: true,
      deleted: { email: target.email, name: target.full_name },
    });
  } catch (error) {
    console.error("Admin delete error:", error);
    return Response.json({ error: "Failed to delete user" }, { status: 500 });
  }
}
