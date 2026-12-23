/**
 * Push a graduate's profile into the HR Talent Pool on the team portal.
 *
 * The two sides are separate Supabase projects with separate databases.
 * The team portal exposes one public function, submit_talent_profile(p jsonb),
 * which inserts or updates a row in `talent` keyed on email. That function is
 * the whole contract — nothing here touches the team portal's tables directly.
 */

// Publishable key, the same one the public talent form at
// team.remoteroleshub.com/talent-form.html already uses. Overridable so the
// target can be pointed at a staging project without a code change.
const TEAM_URL =
  process.env.TEAM_SUPABASE_URL ?? "https://hkjnnzmevimgiptxrqip.supabase.co";
const TEAM_KEY =
  process.env.TEAM_SUPABASE_KEY ??
  "sb_publishable_J62HEk_V3hz6857D-tlV2Q_pw9L-0DE";

export type TalentPayload = {
  full_name?: string | null;
  email: string;
  phone?: string | null;
  whatsapp?: string | null;
  country?: string | null;
  city?: string | null;
  track?: string | null;
  trained_on?: string | null;
  headline?: string | null;
  summary?: string | null;
  skills?: string[];
  tools?: string[];
  languages?: string[];
  availability?: string | null;
  start_date?: string | null;
  setup?: string | null;
  vocaroo_url?: string | null;
  loom_url?: string | null;
  resume_url?: string | null;
  linkedin?: string | null;
  photo_url?: string | null;
  years_experience?: number | null;
  experience?: unknown[];
};

export type SyncOutcome =
  | { ok: true; withPhoto: boolean }
  | { ok: false; error: string };

/**
 * Keys the team portal's function may not know yet. Sent on the first attempt,
 * dropped on the retry, so a column landing on their side needs no deploy here.
 */
const NEWER_KEYS = ["photo_url", "years_experience"] as const;

/**
 * The team portal stores an experience entry's `years` as a number, so a
 * free-text duration ("24 months") makes the whole push fail on a numeric
 * cast — which is how one real profile was lost. The form now writes a plain
 * number, but older rows hold phrases typed by hand, and nothing stops a
 * future import from doing the same. Coerce here, at the one place everything
 * leaves for the team side, rather than trusting what is already stored.
 *
 * Months are converted rather than dropped: "24 months" is real experience
 * and rounding it to 2 years is closer to the truth than sending nothing.
 */
function yearsToNumber(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string") return null;
  const s = v.trim().toLowerCase();
  const m = s.match(/\d+(?:\.\d+)?/);
  if (!m) return null;
  const n = Number.parseFloat(m[0]);
  if (!Number.isFinite(n) || n < 0) return null;
  // "18 months" -> 1.5. Anything else is read as years.
  const asYears = /month/.test(s) ? n / 12 : n;
  return Math.round(asYears * 10) / 10;
}

/** Normalize each role so a bad duration can't take the whole profile down. */
function normalizeExperience(entries: unknown[]): unknown[] {
  return entries.map((entry) => {
    if (!entry || typeof entry !== "object") return entry;
    const role = { ...(entry as Record<string, unknown>) };
    if ("years" in role) {
      const n = yearsToNumber(role.years);
      // An unreadable duration is omitted, not guessed: the rest of the role
      // is still worth sending.
      if (n === null) delete role.years;
      else role.years = n;
    }
    return role;
  });
}

async function callRpc(payload: Record<string, unknown>) {
  const res = await fetch(`${TEAM_URL}/rest/v1/rpc/submit_talent_profile`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: TEAM_KEY,
      Authorization: `Bearer ${TEAM_KEY}`,
    },
    body: JSON.stringify({ p: payload }),
    // The trainee shouldn't wait on the HR side being slow.
    signal: AbortSignal.timeout(12_000),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    // The team-portal function validates with RAISE, which arrives as a
    // PostgREST error with code P0001 and a message written for a person
    // ("Please enter your full name"). Pass that through as-is; anything
    // else is a fault on our side and gets the raw detail.
    let detail = text.slice(0, 400);
    let userFacing = false;
    try {
      const body = JSON.parse(text);
      if (body?.message) {
        detail = String(body.message);
        userFacing = body.code === "P0001";
      }
    } catch {
      /* not JSON; keep the raw text */
    }
    return { ok: false as const, status: res.status, detail, userFacing };
  }
  return { ok: true as const };
}

/**
 * Best-effort push. Never throws — the caller has already saved the profile
 * locally and a failure here must not lose the trainee's work.
 *
 * Some keys are newer than the function on the team side. Rather than
 * coordinate a deploy, send them and retry once without them if the function
 * rejects the payload. Once the columns land, the first attempt sticks.
 */
export async function syncToTalentPool(
  payload: TalentPayload,
): Promise<SyncOutcome> {
  if (!payload.email) return { ok: false, error: "No email on the profile." };
  // The team-portal function raises on a missing name; catch it here so the
  // trainee gets the message without a round trip.
  if (!payload.full_name?.trim()) {
    return { ok: false, error: "Add your full name so we can put you forward." };
  }

  const full = { ...payload } as Record<string, unknown>;
  // Drop empties so a blank field never overwrites something HR has filled in.
  for (const [k, v] of Object.entries(full)) {
    if (v === null || v === undefined || v === "") delete full[k];
  }

  try {
    const first = await callRpc(full);
    if (first.ok) return { ok: true, withPhoto: Boolean(payload.photo_url) };

    // Only retry for a fault on our side. A P0001 is the team portal telling
    // the trainee something ("Add your full name"); dropping keys won't help
    // and the second call would just overwrite the useful message.
    const hasNewerKeys = NEWER_KEYS.some((k) => k in full);
    if (!first.userFacing && hasNewerKeys) {
      const trimmed = { ...full };
      for (const k of NEWER_KEYS) delete trimmed[k];
      const second = await callRpc(trimmed);
      if (second.ok) return { ok: true, withPhoto: false };
      return {
        ok: false,
        error: second.userFacing
          ? second.detail
          : `Talent pool refused the profile (HTTP ${second.status}). ${second.detail}`,
      };
    }

    return {
      ok: false,
      error: first.userFacing
        ? first.detail
        : `Talent pool refused the profile (HTTP ${first.status}). ${first.detail}`,
    };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return { ok: false, error: `Couldn't reach the talent pool: ${msg}` };
  }
}

/** Shape a stored trainee_profiles row into what the RPC expects. */
export function toTalentPayload(
  row: Record<string, unknown>,
  email: string,
): TalentPayload {
  const str = (k: string) => (row[k] as string | null) ?? null;
  const arr = (k: string) => (Array.isArray(row[k]) ? (row[k] as string[]) : []);

  return {
    email,
    full_name: str("full_name"),
    phone: str("phone"),
    whatsapp: str("whatsapp"),
    country: str("country"),
    city: str("city"),
    track: str("track"),
    trained_on: str("trained_on"),
    headline: str("headline"),
    summary: str("summary"),
    skills: arr("skills"),
    tools: arr("tools"),
    languages: arr("languages"),
    availability: str("availability"),
    start_date: str("start_date"),
    setup: str("setup"),
    vocaroo_url: str("vocaroo_url"),
    loom_url: str("loom_url"),
    resume_url: str("resume_url"),
    linkedin: str("linkedin"),
    photo_url: str("photo_url"),
    years_experience:
      typeof row.years_experience === "number" ? row.years_experience : null,
    experience: normalizeExperience(
      Array.isArray(row.experience) ? (row.experience as unknown[]) : [],
    ),
  };
}
