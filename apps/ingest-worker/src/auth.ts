import type { IngestKeyRecord, PublicKeyRecord } from "./types.js";
import { IngestKeyRecordSchema, PublicKeyRecordSchema } from "./types.js";

const textEncoder = new TextEncoder();

export async function sha256Hex(value: string): Promise<string> {
  const bytes = textEncoder.encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const view = new Uint8Array(digest);
  let hex = "";
  for (const byte of view) {
    hex += byte.toString(16).padStart(2, "0");
  }
  return hex;
}

/**
 * Constant-time string comparison using an XOR accumulator over UTF-8 bytes.
 */
export function constantTimeEqual(a: string, b: string): boolean {
  const aBytes = textEncoder.encode(a);
  const bBytes = textEncoder.encode(b);
  if (aBytes.length !== bBytes.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < aBytes.length; i += 1) {
    diff |= (aBytes[i] ?? 0) ^ (bBytes[i] ?? 0);
  }
  return diff === 0;
}

function extractBearerToken(authorizationHeader: string | undefined): string | null {
  if (!authorizationHeader) {
    return null;
  }
  const match = /^Bearer\s+(\S+)$/i.exec(authorizationHeader.trim());
  return match?.[1] ?? null;
}

export async function verifyIngestKey(
  kv: KVNamespace,
  authorizationHeader: string | undefined,
): Promise<IngestKeyRecord | null> {
  const token = extractBearerToken(authorizationHeader);
  if (!token?.startsWith("atg_ing_") || token.length <= "atg_ing_".length) {
    return null;
  }

  const computedHash = await sha256Hex(token);
  const rawRecord = await kv.get(`ingest_key:${computedHash}`);
  if (!rawRecord) {
    return null;
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawRecord);
  } catch {
    return null;
  }

  const parsed = IngestKeyRecordSchema.safeParse(parsedJson);
  if (!parsed.success || !parsed.data.active) {
    return null;
  }

  if (!constantTimeEqual(computedHash, parsed.data.key_hash)) {
    return null;
  }

  return parsed.data;
}

function normalizeOrigin(raw: string): string | null {
  try {
    return new URL(raw).origin.toLowerCase();
  } catch {
    return null;
  }
}

export async function verifyPublicToken(
  kv: KVNamespace,
  token: string | undefined,
  originHeader: string | undefined,
): Promise<PublicKeyRecord | null> {
  if (!token?.startsWith("atg_pub_") || token.length <= "atg_pub_".length) {
    return null;
  }
  if (!originHeader) {
    return null;
  }
  const normalizedOrigin = normalizeOrigin(originHeader);
  if (!normalizedOrigin) {
    return null;
  }

  const rawRecord = await kv.get(`public_key:${token}`);
  if (!rawRecord) {
    return null;
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawRecord);
  } catch {
    return null;
  }

  const parsed = PublicKeyRecordSchema.safeParse(parsedJson);
  if (!parsed.success || !parsed.data.active) {
    return null;
  }

  const allowed = parsed.data.allowed_origins.some(
    (entry) => normalizeOrigin(entry) === normalizedOrigin,
  );
  return allowed ? parsed.data : null;
}
