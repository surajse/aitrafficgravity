import { createHash, randomBytes } from "node:crypto";

export interface GeneratedSiteTokens {
  publicToken: string;
  ingestSecretPlaintext: string;
  ingestSecretHash: string;
  verificationToken: string;
}

export function hashIngestSecret(plaintext: string): string {
  return createHash("sha256").update(plaintext).digest("hex");
}

/**
 * Generates cryptographically strong per-site tokens.
 * The plaintext `atg_ing_*` secret is returned to the caller ONCE on creation
 * and only its SHA-256 hash (`ingestSecretHash`) is persisted in Neon Postgres.
 */
export function generateSiteTokens(): GeneratedSiteTokens {
  const publicToken = `atg_pub_${randomBytes(12).toString("hex")}`;
  const ingestSecretPlaintext = `atg_ing_${randomBytes(24).toString("hex")}`;
  const verificationToken = `atg_verify_${randomBytes(16).toString("hex")}`;

  return {
    publicToken,
    ingestSecretPlaintext,
    ingestSecretHash: hashIngestSecret(ingestSecretPlaintext),
    verificationToken,
  };
}

export function normalizeSiteDomain(raw: string): string {
  const trimmed = raw.trim().toLowerCase();
  const withScheme = /^https?:\/\//.test(trimmed) ? trimmed : `https://${trimmed}`;
  const parsed = new URL(withScheme);
  return parsed.hostname.replace(/^www\./, "");
}
