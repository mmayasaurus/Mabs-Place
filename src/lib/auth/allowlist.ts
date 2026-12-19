// Edge-runtime compatible email allowlist helpers (no Node fs/crypto imports).

export function parseAllowedEmails(envValue: string | undefined): string[] {
  if (!envValue) return [];

  const seen = new Set<string>();
  const normalized: string[] = [];

  for (const part of envValue.split(',')) {
    const email = part.trim().toLowerCase();
    if (email && !seen.has(email)) {
      seen.add(email);
      normalized.push(email);
    }
  }

  return normalized;
}

export function isEmailAllowed(
  email: string | null | undefined,
  allowedEmails: string[]
): boolean {
  if (!email || allowedEmails.length === 0) return false;

  const candidate = email.trim().toLowerCase();
  if (!candidate) return false;

  for (const entry of allowedEmails) {
    if (entry.trim().toLowerCase() === candidate) {
      return true;
    }
  }

  return false;
}
