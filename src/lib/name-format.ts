/**
 * Names as they should look printed on a certificate.
 *
 * Trainees type their names in a hurry, on phones, with autocapitalise off.
 * "amaka obi", "AMAKA OBI" and "amaka  obi" are all the same person and all
 * belong on the certificate as "Amaka Obi". What this must never do is
 * flatten a name whose owner capitalises it unusually — so anything the
 * trainee confirms by hand is taken as given.
 */

// Lowercase inside a name, never at the start: van der Merwe, Chukwu de Souza.
const PARTICLES = new Set([
  "van", "von", "der", "den", "de", "del", "della", "di", "da", "dos", "du",
  "la", "le", "bin", "binte", "ibn", "al", "el", "ter", "ten",
]);

// Ordinals stay fully upper; generational suffixes are words, not acronyms.
const ROMAN = new Set(["ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x"]);
const SUFFIX = new Set(["jr", "sr"]);

function capWord(w: string): string {
  if (!w) return w;
  return w[0].toUpperCase() + w.slice(1).toLowerCase();
}

/** Capitalise across internal punctuation: Emah-Emah, O'Brien, D'Angelo. */
function capSegmented(word: string): string {
  return word
    .split("-")
    .map((part) =>
      part
        .split("'")
        .map((bit, i) =>
          // O'brien -> O'Brien, but don't touch a trailing possessive-looking 's
          i > 0 && bit.length === 1 ? bit.toLowerCase() : capWord(bit),
        )
        .join("'"),
    )
    .join("-");
}

export function formatName(raw: string): string {
  const words = (raw ?? "").replace(/\s+/g, " ").trim().split(" ").filter(Boolean);

  return words
    .map((word, i) => {
      const lower = word.toLowerCase();
      const bare = lower.replace(/[.,]/g, "");

      if (ROMAN.has(bare)) return bare.toUpperCase();
      if (SUFFIX.has(bare)) {
        // "Jr", not "JR" — it reads as a word on a printed certificate.
        return capWord(bare) + ".";
      }
      // A particle only lowercases mid-name — never as the first word.
      if (i > 0 && i < words.length - 1 && PARTICLES.has(bare)) return bare;

      // Mc is reliable; Mac is not ("Macey" must not become "MacEy").
      if (/^mc[a-z]{2,}$/.test(lower)) {
        return "Mc" + capWord(lower.slice(2));
      }

      return capSegmented(word);
    })
    .join(" ");
}

/**
 * What to show a trainee as the starting point, before they confirm it.
 * An email local-part is a last resort and is never a real name, so it is
 * returned unformatted — the point is that it looks wrong enough to fix.
 */
export function suggestedName(
  profileName?: string | null,
  metadataName?: string | null,
  email?: string | null,
): { name: string; fromEmail: boolean } {
  const candidate = (profileName ?? "").trim() || (metadataName ?? "").trim();
  if (candidate) return { name: formatName(candidate), fromEmail: false };
  return { name: (email ?? "").split("@")[0] ?? "", fromEmail: true };
}

/** Rejects what can't go on a certificate. Deliberately permissive on script. */
export function validateName(name: string): string | null {
  const n = (name ?? "").trim();
  if (n.length < 2) return "Enter your full name.";
  if (n.length > 60) return "That's too long for the certificate — 60 characters at most.";
  if (!/[\p{L}]/u.test(n)) return "Your name needs at least one letter.";
  if (/[0-9]/.test(n)) return "Names on certificates can't contain numbers.";
  if (/[<>{}@#$%^*_=+|\\/]/.test(n)) return "Remove any symbols from your name.";
  if (!n.includes(" ")) return "Enter your first and last name.";
  return null;
}
