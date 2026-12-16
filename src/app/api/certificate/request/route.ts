import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkEligibility, generateCertificateCode } from "@/lib/certificates";
import { formatName, validateName } from "@/lib/name-format";

/** POST — ask for a certificate. Eligibility is recomputed here from the
 *  progress table; the browser's opinion of it is never trusted. */
export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const admin = createAdminClient();

  const { data: rows } = await admin
    .from("lesson_progress")
    .select("lesson_id")
    .eq("user_id", user.id)
    .eq("completed", true);

  const eligibility = checkEligibility((rows ?? []).map((r) => r.lesson_id as string));

  if (!eligibility.eligible) {
    return Response.json(
      {
        error: `${eligibility.completed} of ${eligibility.total} lessons complete. ${eligibility.remainingToUnlock} more and you can request it.`,
        ...eligibility,
      },
      { status: 400 },
    );
  }

  const { data: existing } = await admin
    .from("certificates")
    .select("id, status")
    .eq("user_id", user.id)
    .neq("status", "revoked")
    .maybeSingle();

  if (existing) {
    return Response.json({
      success: true,
      status: existing.status,
      message:
        existing.status === "approved"
          ? "Your certificate is already approved."
          : "Your request is already with the team.",
    });
  }

  const { data: profile } = await admin
    .from("profiles")
    .select("full_name, email")
    .eq("id", user.id)
    .maybeSingle();

  // The trainee confirms the spelling before this is ever printed. A
  // certificate with someone's name wrong is worse than no certificate,
  // and reissuing one means revoking the first.
  let submitted = "";
  try {
    const body = await request.json();
    submitted = typeof body?.name === "string" ? body.name : "";
  } catch {
    /* no body: fall through to the stored name */
  }

  const fallback =
    (profile?.full_name ?? "").trim() ||
    (user.user_metadata?.full_name as string | undefined)?.trim() ||
    "";

  const chosen = submitted.trim() || fallback;
  const problem = validateName(chosen);
  if (problem) {
    return Response.json({ error: problem, needsName: true, suggestion: formatName(fallback) }, { status: 400 });
  }
  const recipientName = formatName(chosen);

  const { error } = await admin.from("certificates").insert({
    user_id: user.id,
    code: generateCertificateCode(),
    recipient_name: recipientName,
    status: "pending",
    lessons_completed: eligibility.completed,
    lessons_total: eligibility.total,
  });

  if (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }

  // They have just told us how their name is spelled; it is the best copy
  // we hold, so the profile takes it too.
  if (recipientName !== (profile?.full_name ?? "")) {
    await admin.from("profiles").update({ full_name: recipientName }).eq("id", user.id);
  }

  return Response.json({
    success: true,
    status: "pending",
    recipientName,
    message: "Requested. The team will review it and you'll be able to download it once approved.",
  });
}
