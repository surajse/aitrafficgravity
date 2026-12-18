import { describe, expect, it } from "vitest";

import { sha256Hex } from "./auth.js";
import { app } from "./index.js";
import type { Env, StoredBlobPayload } from "./types.js";

interface RecordedInsert {
  sql: string;
  params: unknown[];
}

function createFakeEnv(initialKv: Record<string, string> = {}) {
  const kvStore = new Map<string, string>(Object.entries(initialKv));
  const inserts: RecordedInsert[] = [];

  const ATG_KV = {
    async get(key: string) {
      return kvStore.get(key) ?? null;
    },
    async put(key: string, value: string) {
      kvStore.set(key, value);
    },
    async delete(key: string) {
      kvStore.delete(key);
    },
  } as unknown as KVNamespace;

  const DB = {
    prepare(sql: string) {
      return {
        bind(...params: unknown[]) {
          return {
            async run() {
              inserts.push({ sql, params });
              return { success: true };
            },
          };
        },
      };
    },
  } as unknown as D1Database;

  const ARCHIVE_BUCKET = {} as unknown as R2Bucket;

  const env: Env = { DB, ARCHIVE_BUCKET, ATG_KV };
  return { env, kvStore, inserts };
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

const VALID_INGEST_TOKEN = "atg_ing_secret_test_key_01";
const VALID_PUBLIC_TOKEN = "atg_pub_public_site_01";

const sampleEvent = (overrides: Record<string, unknown> = {}) => ({
  event_id: "evt_01",
  timestamp: "2026-12-18T12:00:00Z",
  path: "/docs",
  method: "GET",
  status: 200,
  bytes_served: 1024,
  user_agent: "Mozilla/5.0 (compatible; GPTBot/1.2)",
  ...overrides,
});

describe("ingest-worker routes", () => {
  it("GET /v1/health returns 200 ok", async () => {
    const { env } = createFakeEnv();
    const res = await app.request("/v1/health", {}, env);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      status: "ok",
      service: "ingest-worker",
      version: "0.5.0",
    });
  });

  it("rejects missing, malformed, or unknown ingest tokens with 401 and zero D1 writes", async () => {
    const { env, inserts } = createFakeEnv();
    const body = JSON.stringify({ events: [sampleEvent()] });

    const r1 = await app.request("/v1/ingest/batch", { method: "POST", body }, env);
    expect(r1.status).toBe(401);

    const r2 = await app.request(
      "/v1/ingest/batch",
      {
        method: "POST",
        headers: { authorization: "Bearer wrong_prefix_123" },
        body,
      },
      env,
    );
    expect(r2.status).toBe(401);

    const r3 = await app.request(
      "/v1/ingest/batch",
      {
        method: "POST",
        headers: { authorization: `Bearer ${VALID_INGEST_TOKEN}` },
        body,
      },
      env,
    );
    expect(r3.status).toBe(401);
    expect(inserts).toHaveLength(0);
  });

  it("rejects inactive ingest keys with 401", async () => {
    const keyHash = await sha256Hex(VALID_INGEST_TOKEN);
    const { env, inserts } = createFakeEnv({
      [`ingest_key:${keyHash}`]: JSON.stringify({
        org_id: "org_1",
        site_id: "site_1",
        key_hash: keyHash,
        active: false,
      }),
    });

    const res = await app.request(
      "/v1/ingest/batch",
      {
        method: "POST",
        headers: { authorization: `Bearer ${VALID_INGEST_TOKEN}` },
        body: JSON.stringify({ events: [sampleEvent()] }),
      },
      env,
    );
    expect(res.status).toBe(401);
    expect(inserts).toHaveLength(0);
  });

  it("rejects raw body >= 64 KB with 413 and invalid JSON or >50 events with 400", async () => {
    const keyHash = await sha256Hex(VALID_INGEST_TOKEN);
    const { env, inserts } = createFakeEnv({
      [`ingest_key:${keyHash}`]: JSON.stringify({
        org_id: "org_1",
        site_id: "site_1",
        key_hash: keyHash,
        active: true,
      }),
    });

    const headers = {
      authorization: `Bearer ${VALID_INGEST_TOKEN}`,
      "content-type": "application/json",
    };

    const oversized = await app.request(
      "/v1/ingest/batch",
      { method: "POST", headers, body: "x".repeat(65_536) },
      env,
    );
    expect(oversized.status).toBe(413);

    const badJson = await app.request(
      "/v1/ingest/batch",
      { method: "POST", headers, body: "{bad json" },
      env,
    );
    expect(badJson.status).toBe(400);

    const tooManyEvents = Array.from({ length: 51 }, (_, i) =>
      sampleEvent({ event_id: `evt_${i}` }),
    );
    const tooManyRes = await app.request(
      "/v1/ingest/batch",
      {
        method: "POST",
        headers,
        body: JSON.stringify({ events: tooManyEvents }),
      },
      env,
    );
    expect(tooManyRes.status).toBe(400);
    expect(inserts).toHaveLength(0);
  });

  it("sheds traffic with 429 when Edge KV spend cap is exceeded and performs zero D1 inserts", async () => {
    const keyHash = await sha256Hex(VALID_INGEST_TOKEN);
    const { env, inserts } = createFakeEnv({
      [`ingest_key:${keyHash}`]: JSON.stringify({
        org_id: "org_capped",
        site_id: "site_1",
        key_hash: keyHash,
        active: true,
      }),
      "org_quota:org_capped": JSON.stringify({ used: 49_999, cap: 50_000 }),
    });

    const res = await app.request(
      "/v1/ingest/batch",
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${VALID_INGEST_TOKEN}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          events: [sampleEvent({ event_id: "e1" }), sampleEvent({ event_id: "e2" })],
        }),
      },
      env,
    );

    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({
      error: "monthly_event_quota_exceeded",
      used: 49_999,
      cap: 50_000,
    });
    expect(inserts).toHaveLength(0);
  });

  it("stores an entire batch as exactly 1 JSON blob row with zero visitor IP PII", async () => {
    const keyHash = await sha256Hex(VALID_INGEST_TOKEN);
    const { env, inserts } = createFakeEnv({
      [`ingest_key:${keyHash}`]: JSON.stringify({
        org_id: "org_1",
        site_id: "site_1",
        key_hash: keyHash,
        active: true,
      }),
      bot_cidrs: JSON.stringify({ gptbot: ["20.171.206.0/24"] }),
    });

    const res = await app.request(
      "/v1/ingest/batch",
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${VALID_INGEST_TOKEN}`,
          "content-type": "application/json",
          "x-atg-source-ip": "20.171.206.5",
        },
        body: JSON.stringify({
          collector: "node",
          events: [
            sampleEvent({ event_id: "e1", client_ip: "20.171.206.5" }),
            sampleEvent({
              event_id: "e2",
              user_agent: "Mozilla/5.0 (compatible; Google-Extended/1.0)",
            }),
          ],
        }),
      },
      env,
    );

    expect(res.status).toBe(202);
    const json = (await res.json()) as {
      accepted: number;
      batch_stored: boolean;
      verification_summary: Record<string, number>;
    };
    expect(json.accepted).toBe(2);
    expect(json.batch_stored).toBe(true);
    expect(json.verification_summary).toEqual({
      verified_crypto: 0,
      verified_ip: 1,
      self_declared_unverified: 1,
    });

    expect(inserts).toHaveLength(1);
    const row = inserts[0];
    expect(row?.sql).toContain("INSERT INTO raw_event_batches");
    expect(row?.params[0]).toBe("org_1");
    expect(row?.params[1]).toBe("site_1");
    expect(row?.params[3]).toBe(2);

    const payloadJson = String(row?.params[4]);
    expect(payloadJson).not.toContain("20.171.206.5");
    const unpacked = JSON.parse(payloadJson) as StoredBlobPayload;
    expect(unpacked.kind).toBe("bot_batch");
    if (unpacked.kind === "bot_batch") {
      expect(unpacked.events).toHaveLength(2);
      expect(unpacked.events[0]?.verification_tier).toBe("verified_ip");
      expect(unpacked.events[0]?.bot_id).toBe("gptbot");
      // Google-Extended MUST NEVER match as a User-Agent bot.
      expect(unpacked.events[1]?.bot_id).toBeUndefined();
      expect(unpacked.events[1]?.verification_tier).toBe("self_declared_unverified");
    }
  });

  it("verifies real Web Crypto Ed25519 signatures to upgrade to verified_crypto", async () => {
    const keyPair = (await crypto.subtle.generateKey({ name: "Ed25519" }, true, [
      "sign",
      "verify",
    ])) as CryptoKeyPair;
    const publicJwk = (await crypto.subtle.exportKey("jwk", keyPair.publicKey)) as JsonWebKey;
    const body = JSON.stringify({ collector: "next", events: [sampleEvent()] });
    const messageBytes = new TextEncoder().encode(body);
    const sigBuffer = await crypto.subtle.sign("Ed25519", keyPair.privateKey, messageBytes);
    const sigBase64 = uint8ToBase64(new Uint8Array(sigBuffer));

    const keyHash = await sha256Hex(VALID_INGEST_TOKEN);
    const { env, inserts } = createFakeEnv({
      [`ingest_key:${keyHash}`]: JSON.stringify({
        org_id: "org_1",
        site_id: "site_1",
        key_hash: keyHash,
        active: true,
      }),
      "bot_jwks:gptbot": JSON.stringify({
        keys: [{ kty: "OKP", crv: "Ed25519", x: publicJwk.x, kid: "key-2026-1" }],
      }),
      bot_cidrs: JSON.stringify({ gptbot: ["20.171.206.0/24"] }),
    });

    // Valid signature upgrades even from a non-CIDR IP.
    const validRes = await app.request(
      "/v1/ingest/batch",
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${VALID_INGEST_TOKEN}`,
          "content-type": "application/json",
          "x-atg-source-ip": "203.0.113.99",
          "x-atg-ed25519-key-id": "key-2026-1",
          "x-atg-ed25519-signature": sigBase64,
        },
        body,
      },
      env,
    );
    expect(validRes.status).toBe(202);
    const validJson = (await validRes.json()) as {
      verification_summary: Record<string, number>;
    };
    expect(validJson.verification_summary.verified_crypto).toBe(1);

    // Tampered signature must NOT upgrade to verified_crypto.
    const badSig = uint8ToBase64(new Uint8Array(64).fill(7));
    const invalidRes = await app.request(
      "/v1/ingest/batch",
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${VALID_INGEST_TOKEN}`,
          "content-type": "application/json",
          "x-atg-source-ip": "203.0.113.99",
          "x-atg-ed25519-key-id": "key-2026-1",
          "x-atg-ed25519-signature": badSig,
        },
        body,
      },
      env,
    );
    expect(invalidRes.status).toBe(202);
    const invalidJson = (await invalidRes.json()) as {
      verification_summary: Record<string, number>;
    };
    expect(invalidJson.verification_summary.verified_crypto).toBe(0);
    expect(invalidJson.verification_summary.self_declared_unverified).toBe(1);
    expect(inserts).toHaveLength(2);
  });

  it("POST /v1/ingest/client verifies public token + Origin and stores atg_ref event", async () => {
    const { env, inserts } = createFakeEnv({
      [`public_key:${VALID_PUBLIC_TOKEN}`]: JSON.stringify({
        org_id: "org_1",
        site_id: "site_1",
        allowed_origins: ["https://customer.example"],
        active: true,
      }),
    });

    const payload = JSON.stringify({
      atg_ref: "atg_r_0123456789abcdef",
      timestamp: "2026-12-18T12:00:00Z",
      landing_path: "/pricing",
      referrer_origin: "https://chatgpt.com",
      ai_engine: "chatgpt",
      attribution_type: "observed_explicit",
    });

    const wrongOrigin = await app.request(
      "/v1/ingest/client",
      {
        method: "POST",
        headers: {
          "x-atg-public-token": VALID_PUBLIC_TOKEN,
          origin: "https://evil.example",
        },
        body: payload,
      },
      env,
    );
    expect(wrongOrigin.status).toBe(401);
    expect(inserts).toHaveLength(0);

    const ok = await app.request(
      "/v1/ingest/client",
      {
        method: "POST",
        headers: {
          "x-atg-public-token": VALID_PUBLIC_TOKEN,
          origin: "https://customer.example",
        },
        body: payload,
      },
      env,
    );
    expect(ok.status).toBe(202);
    expect(await ok.json()).toEqual({ accepted: 1, atg_ref: "atg_r_0123456789abcdef" });
    expect(inserts).toHaveLength(1);
  });
});
