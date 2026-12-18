import { BotJwksRecordSchema } from "./types.js";

export interface Ed25519VerifyInput {
  kv: KVNamespace;
  botId: string;
  keyId: string | undefined;
  signatureBase64: string | undefined;
  messageBytes: Uint8Array;
}

function decodeBase64(input: string): Uint8Array | null {
  try {
    const normalized = input.trim().replaceAll("-", "+").replaceAll("_", "/");
    const padLen = (4 - (normalized.length % 4)) % 4;
    const padded = normalized + "=".repeat(padLen);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

/**
 * Verifies an Ed25519 (RFC 9421) signature using the Web Crypto API against the
 * vendor public JWKS cached in Cloudflare KV (`bot_jwks:<botId>`, 1h TTL).
 * Returns false on any missing key, malformed encoding, or verification failure.
 */
export async function verifyBotEd25519Signature(input: Ed25519VerifyInput): Promise<boolean> {
  if (!input.keyId || !input.signatureBase64) {
    return false;
  }

  const signatureBytes = decodeBase64(input.signatureBase64);
  if (signatureBytes?.byteLength !== 64) {
    return false;
  }

  const rawJwks = await input.kv.get(`bot_jwks:${input.botId.toLowerCase()}`);
  if (!rawJwks) {
    return false;
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawJwks);
  } catch {
    return false;
  }

  const parsedJwks = BotJwksRecordSchema.safeParse(parsedJson);
  if (!parsedJwks.success) {
    return false;
  }

  const jwk = parsedJwks.data.keys.find((key) => key.kid === input.keyId);
  if (!jwk) {
    return false;
  }

  try {
    const publicKey = await crypto.subtle.importKey("jwk", jwk, { name: "Ed25519" }, false, [
      "verify",
    ]);
    return await crypto.subtle.verify("Ed25519", publicKey, signatureBytes, input.messageBytes);
  } catch {
    return false;
  }
}
