import { createAdminClient } from "@/lib/supabase/admin";
import { getStaffUser } from "@/lib/staff";
import { NextRequest } from "next/server";

/** GET — every placement, newest first, with the trainee's name and email. */
export async function GET() {
  const user = await getStaffUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 403 });

  const admin = createAdminClient();
  const { data: rows, error } = await admin
    .from("placements")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) return Response.json({ error: error.message }, { status: 500 });

  const ids = [...new Set((rows ?? []).map((r) => r.user_id as string))];
  const people = new Map<string, { name: string; email: string }>();
  if (ids.length) {
    const { data: profiles } = await admin
      .from("profiles")
      .select("id, full_name, email")
      .in("id", ids);
    for (const p of profiles ?? []) {
      people.set(p.id as string, {
        name: (p.full_name as string) ?? "",
        email: (p.email as string) ?? "",
      });
    }
  }

  return Response.json({
    placements: (rows ?? []).map((r) => ({
      ...r,
      trainee_name: people.get(r.user_id as string)?.name ?? "",
      trainee_email: people.get(r.user_id as string)?.email ?? "",
    })),
  });
}

/** POST — send an opportunity to one trainee. It appears on their account
 *  immediately; there is no separate publish step. */
export async function POST(request: NextRequest) {
  const user = await getStaffUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 403 });

  const body = await request.json();
  const {
    userId,
    roleTitle,
    clientName,
    engagementType,
    description,
    responsibilities,
    schedule,
    compensation,
    location,
    statusMessage,
    adminNote,
  } = body;

  if (!userId || !roleTitle?.trim() || !description?.trim()) {
    return Response.json(
      { error: "A trainee, a role title and a description are required." },
      { status: 400 },
    );
  }

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("placements")
    .insert({
      user_id: userId,
      role_title: roleTitle.trim(),
      client_name: clientName?.trim() || null,
      engagement_type: engagementType || "direct_hire",
      description: description.trim(),
      responsibilities: responsibilities?.trim() || null,
      schedule: schedule?.trim() || null,
      compensation: compensation?.trim() || null,
      location: location?.trim() || null,
      status_message: statusMessage?.trim() || null,
      admin_note: adminNote?.trim() || null,
      created_by: user.id,
    })
    .select("id")
    .single();

  if (error) return Response.json({ error: error.message }, { status: 500 });

  return Response.json({
    success: true,
    id: data.id,
    message: "Sent. It's on their account now.",
  });
}

/** PATCH — move a placement along, or update the line the trainee reads. */
export async function PATCH(request: NextRequest) {
  const user = await getStaffUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 403 });

  const { placementId, status, statusMessage, adminNote } = await request.json();
  if (!placementId) {
    return Response.json({ error: "placementId is required" }, { status: 400 });
  }

  const patch: Record<string, unknown> = {};
  if (status !== undefined) patch.status = status;
  if (statusMessage !== undefined) patch.status_message = statusMessage?.trim() || null;
  if (adminNote !== undefined) patch.admin_note = adminNote?.trim() || null;

  if (!Object.keys(patch).length) {
    return Response.json({ error: "Nothing to change" }, { status: 400 });
  }

  const admin = createAdminClient();
  const { error } = await admin.from("placements").update(patch).eq("id", placementId);
  if (error) return Response.json({ error: error.message }, { status: 500 });

  return Response.json({ success: true, message: "Updated." });
}
