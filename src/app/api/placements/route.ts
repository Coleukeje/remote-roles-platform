import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { NextRequest } from "next/server";

/** PATCH — the trainee accepting or declining an opportunity.
 *  Nothing else about a placement is theirs to change. */
export async function PATCH(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const { placementId, response, note } = await request.json();
  if (!placementId || !["interested", "declined"].includes(response)) {
    return Response.json({ error: "A placement and a response are required." }, { status: 400 });
  }

  const admin = createAdminClient();

  // Scope the update to this user's own row, so a guessed id does nothing.
  const { data: existing } = await admin
    .from("placements")
    .select("id, status")
    .eq("id", placementId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!existing) return Response.json({ error: "Not found" }, { status: 404 });

  // Once it has moved past the trainee's hands, their answer is already in.
  if (!["shared", "interested", "declined"].includes(existing.status as string)) {
    return Response.json(
      { error: "This one has already moved on — talk to your trainer if something changed." },
      { status: 400 },
    );
  }

  const { error } = await admin
    .from("placements")
    .update({
      status: response,
      trainee_note: note?.trim() || null,
      responded_at: new Date().toISOString(),
    })
    .eq("id", placementId)
    .eq("user_id", user.id);

  if (error) return Response.json({ error: error.message }, { status: 500 });

  return Response.json({
    success: true,
    message:
      response === "interested"
        ? "Noted — we'll put you forward and update you here."
        : "Noted. We'll keep looking.",
  });
}
