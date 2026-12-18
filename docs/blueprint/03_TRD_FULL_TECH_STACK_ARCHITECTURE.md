# Technical Requirements Document (TRD) — Full Tech Stack & Hardened Architecture v2.0

**System Name:** AI Traffic Gravity (`aitrafficgravity.com`)  
**Architecture Pattern:** Hybrid Edge-Offload Control Plane + Split-License TypeScript Monorepo  
**Primary Stack:** Next.js 15/16 (App Router) · Hono · TypeScript (Strict) · Drizzle ORM · Neon Serverless Postgres · Cloudflare Workers Paid ($5/mo) + D1 (Blob-Batch) + R2 + KV + Cloudflare for SaaS · Upstash Redis · Undici · Dodo Payments · Better Auth · Vitest · Playwright

---

## 1. Hard Infrastructure Constraints & v2.0 Resolutions

| Resource / Constraint | Platform Reality | Hardened v2.0 Architectural Rule |
| :--- | :--- | :--- |
| **Hostinger Business** | 2 shared cores, 1.5–3 GB RAM, 120 NPROC, 60 Entry Processes; NO Python/Docker/Postgres/Redis/WebSockets/Puppeteer/Custom-CNAME-SSL | Hostinger serves ONLY Control Plane UI, SSRF-pinned Auditor, Dodo/Revenue Webhooks, pure-JS PDFs (`@react-pdf/renderer`), and finite 15-min Cron. Agency custom domains proxy via **Cloudflare for SaaS**. |
| **Cloudflare D1 Writes** | Bills **per row written** (`INSERT`/`UPDATE`/`DELETE`) + `+1` write per indexed column; 1 KB and 100 KB rows both count as 1 row | Store batches as **1 JSON blob row per 25-event batch** in `raw_event_batches` (zero secondary index) → 2 writes per 25 events = **1.25M+ events/day** on Free, **625M+ events/mo** on $5/mo Paid. |
| **Cloudflare Workers Cron** | Workers Free caps Cron Triggers at **10 ms CPU**; Workers Paid ($5/mo) gives **30s–5m CPU** + 50M D1 writes/mo | Budget **$5/mo Workers Paid** from Day 1 of live traffic for the 5-min D1 → Neon + R2 gzip rollup cron. |
| **Edge Isolate Ephemerality** | Next.js Edge & CF Worker isolates freeze/recycle after `waitUntil()` | Edge collectors flush **per bot hit via `waitUntil()`** (1500ms timeout, fail-open). Reserve 25-event / 5s in-memory micro-batching strictly for long-lived `collector-node`. |
| **SSRF DNS Rebinding** | `dns.lookup()` before standard `fetch()` has a TOCTOU race window | Use a custom `undici` `Agent` with a pinned `connect.lookup` callback that blocks private/loopback/link-local/ULA CIDRs and binds the socket directly to the validated IP. |
| **Commercial Dual-Licensing** | GPL-3.0 UI (`@billingsdk/cli`) inside `apps/web` blocks selling proprietary Enterprise AGPL exemptions | Build pricing, meter, and credit UI using **MIT Tailwind + Radix/shadcn** components inside `apps/web`. Keep Drizzle schema inside `apps/web/src/db` (never MIT `packages/db`). |

### 1.2 Corrected High-Level Data Flow

```text
[Customer Website: Next.js Edge / CF Worker] ──(waitUntil single beacon)──┐
[Customer Website: Node.js Express/Hono]     ──(25-event / 5s batch)──────┤
                                                                          ▼
[Cloudflare Worker: ingest.aitrafficgravity.com (Hono — Workers Paid $5/mo)]
   ├── 1. Verify API Key (atg_ing_* / atg_pub_* + Origin) via KV Cache
   ├── 2. Edge Spend-Cap Check (KV org quota counter -> shed if cap exceeded)
   ├── 3. 3-Tier Bot Verification (Ed25519 RFC 9421 → KV CIDR Match → UA Match)
   ├── 4. Insert 1 JSON Blob Row → Cloudflare D1 (raw_event_batches, NO secondary index)
   ▼
[Cloudflare Scheduled Cron (Every 5 mins, 30s+ CPU Paid)]
   ├── Read & unpack JSON blob rows → Aggregate 15-min rollups + Dark-AI Correlation
   ├── Upsert rollups via Neon Serverless HTTP Driver → [Neon Postgres]
   ├── Archive raw gzipped NDJSON → [Cloudflare R2] + Delete processed D1 blob rows
   ▼
[Hostinger Business: aitrafficgravity.com (Next.js App Router, Node 22)]
   ├── Ungated Auditor API (Undici IP-Pinned SSRF Shield + Upstash Redis rate limit)
   ├── Authenticated Multi-Tenant Dashboard (Better Auth + MIT Tailwind/Radix Billing UI)
   ├── Webhook Receivers (Dodo HMAC-SHA256, Stripe/Shopify/Dodo atg_ref Revenue Sync)
   ├── Pure-JS Branded PDF Generator (@react-pdf/renderer) + CF for SaaS White-Label
   └── Hostinger 15-min Node.js Cron → Dodo Payments /events/ingest (max 1000/batch)
```

---

## 2. Split-License Monorepo Structure (`pnpm` + `Turborepo`)

```text
aitrafficgravity/
├── AGENTS.md                           # Antigravity 2 v2.0 engineering constitution
├── BUILD_STATE.json                    # Autonomous state ledger (Track A / Track B)
├── NEXT_PROMPT.md                      # Next atomic prompt for "continue"
├── PROGRESS_LOG.md                     # Verified build & bug-fix log
├── LICENSE-MIT                         # Applies strictly to /packages/* and /skills/*
├── LICENSE-AGPL                        # Applies strictly to /apps/*
├── LICENSE-EE                          # Applies strictly to /ee/* (Proprietary Commercial)
├── apps/
│   ├── web/                            # [AGPL-3.0 / Dual-Licensable — ZERO GPL-3.0 DEPS]
│   │   ├── src/db/                     # Drizzle ORM Postgres schema + tenant-scoped helpers
│   │   ├── src/app/
│   │   │   ├── (marketing)/            # Landing page + Ungated Free Auditor UI
│   │   │   ├── (dashboard)/            # Multi-tenant Dashboard, Dark-AI, Revenue, MIT Billing UI
│   │   │   └── api/
│   │   │       ├── audit/route.ts      # Undici IP-pinned SSRF-guarded Free Auditor
│   │   │       ├── auth/[...all]/      # Better Auth + @dodopayments/better-auth
│   │   │       ├── webhooks/dodo/      # Standard Webhooks HMAC-SHA256 handler
│   │   │       ├── webhooks/revenue/   # Stripe, Shopify, Dodo atg_ref revenue webhooks
│   │   │       └── cron/flush-meters/  # Secret-authenticated Dodo meter flush fallback
│   │   └── scripts/flush-dodo-meters.ts
│   └── ingest-worker/                  # [AGPL-3.0] Cloudflare Worker (Hono + D1 + R2 + KV)
├── packages/                           # [ALL MIT LICENSED — ZERO AGPL/EE IMPORTS]
│   ├── shared/                         # Zod schemas, event types, score rubric
│   ├── bot-registry/                   # Open verified AI bot definitions + CIDR sync
│   ├── auditor-core/                   # Undici IP-pinned SSRF guard + robots/SPA/Markdown/score
│   ├── collector-next/                 # Next.js Edge middleware (per-hit waitUntil, fail-open)
│   ├── collector-node/                 # Express/Hono/Fastify middleware (25-event micro-batch)
│   ├── collector-cloudflare/           # CF Worker middleware (Track B)
│   ├── client-script/                  # <1.5 KB g.js emitting explicit atg_ref attribution token
│   ├── webmcp-sdk/                     # WebMCP + /.well-known/mcp wrapper (Track B)
│   ├── x402-gate/                      # HTTP 402 / x402 USDC middleware (Track B)
│   └── mcp-server/                     # @aitrafficgravity/mcp-server (STDIO/HTTP)
├── skills/gravity/                     # [MIT] npx skills add aitrafficgravity/gravity
└── ee/                                 # [PROPRIETARY COMMERCIAL — DODO LICENSE GATED]
    ├── license-validator.ts            # Dodo public API validator + 7-day signed grace cache
    ├── white-label/                    # Cloudflare for SaaS custom-hostname resolver & theme
    ├── pdf-reports/                    # Pure-JS @react-pdf/renderer executive & pitch PDFs
    └── enterprise-auth/                # SAML SSO, RBAC & SOC 2 audit logs (Track B)
```

---

## 3. Hardened Database Schemas (Drizzle ORM)

### 3.1 Cloudflare D1 Hot Buffer Schema (Blob-Batch — 50× Higher Capacity)
```sql
-- ZERO secondary indexes! Each row stores up to 25 events as a single JSON payload.
-- 1 INSERT + 1 DELETE = 2 writes per 25 events (12.5 events per D1 write).
CREATE TABLE IF NOT EXISTS raw_event_batches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  org_id TEXT NOT NULL,
  site_id TEXT NOT NULL,
  ts_ms INTEGER NOT NULL,
  event_count INTEGER NOT NULL,
  payload_json TEXT NOT NULL
);
```

### 3.2 Neon Serverless Postgres Schema (Control Plane & Rollups)
Key tables (all tenant queries strictly scoped by `org_id` via `apps/web/src/db/scoped.ts`):
- `organizations` (plan tier, `dodo_customer_id`, `dodo_subscription_id`, `included_events_monthly`, `event_spend_cap_multiplier` synced to Edge KV, `citation_credits_balance`, `white_label_domain`, `ee_license_key_hash`).
- `sites` (`org_id`, `domain`, `public_token` `atg_pub_*`, `ingest_secret_hash` SHA-256 of `atg_ing_*`, `verification_token`, `agent_twin_enabled`, `anti_cloaking_min_parity`).
- `bot_rollups_15m` (15-min aggregated hits by `bot_id`, `bot_category`, `verification_tier`, `path_group`, `status_class`, `robots_policy_violation`, `markdown_served`, `request_count`, `bytes_served`, `est_tokens_saved`).
- `attribution_sessions` (`atg_ref TEXT PRIMARY KEY`, `org_id`, `site_id`, `ai_engine`, `attribution_type` `'observed_explicit' | 'probabilistic_dark_ai'`, `landing_path`, `first_seen_at`, `expires_at` — 7-day TTL for explicit checkout join!).
- `attribution_rollups_1h` (hourly observed vs. probabilistic Dark-AI estimates with `dark_ai_low_est`, `dark_ai_high_est`, `confidence_score`).
- `revenue_conversions` (`org_id`, `site_id`, `provider` `'stripe' | 'shopify' | 'dodo'`, `external_tx_id`, `amount_cents`, `currency`, `atg_ref`, `ai_engine`, `attribution_type`, `occurred_at`, `UNIQUE(org_id, provider, external_tx_id)`).
- `public_audits`, `bot_policies`, `dodo_usage_flush_batches`, `dodo_webhook_events`.

---

## 4. Core Security & Integration Contracts

### 4.1 Undici IP-Pinned SSRF Shield (`packages/auditor-core/src/ssrf-guard.ts`)
1. Allow only `http:` and `https:` URLs; strip credentials and fragments.
2. Instantiate a custom `undici` `Agent` with `connect: { lookup: pinnedSafeLookup }`:
   - Inside `pinnedSafeLookup`, resolve DNS via `dns.lookup(hostname, { all: true })`.
   - Reject ANY IP matching RFC 1918, loopback, link-local, CGNAT, multicast, or IPv6 ULA (`127.0.0.0/8`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.0.0/16`, `100.64.0.0/10`, `::1`, `fc00::/7`, `fe80::/10`, IPv4-mapped IPv6 `::ffff:127.0.0.1`).
   - Pass the validated IP directly to the `lookup` callback so `undici` connects to that exact IP (zero TOCTOU DNS rebinding).
3. Enforce `redirect: 'manual'` (max 3 hops, re-validating every hop), `AbortSignal.timeout(8000)`, and a hard **2 MB** body stream cap.

### 4.2 Explicit `atg_ref` Revenue Attribution Bridge
1. `g.js` detects explicit AI referrers (`chatgpt.com`, `perplexity.ai`, `claude.ai`, `gemini.google.com`, `copilot.microsoft.com`, `meta.ai`) and generates a random non-PII `atg_ref` (`atg_r_<16hex>`), registering it via `POST /v1/ingest/client` into `attribution_sessions` (7-day TTL) and exposing `window.atgRef` (plus optional 7-day first-party cookie `atg_ref`).
2. Merchants pass `atg_ref` in checkout metadata (`stripe.checkout.sessions.create({ metadata: { atg_ref } })`, Shopify cart attribute `_atg_ref`, or Dodo checkout metadata).
3. `/api/webhooks/revenue/{stripe|shopify|dodo}` verifies provider HMAC signatures, reads `atg_ref` from metadata, joins against `attribution_sessions`, and inserts idempotently into `revenue_conversions`.

### 4.3 Dodo Payments & 15-Minute Hostinger Cron
- **Billing UI:** Built with MIT Tailwind + Radix/shadcn components inside `apps/web` (100% copyright owned for Enterprise dual-licensing).
- **Auth & Checkout:** `@dodopayments/better-auth` + Standard Webhooks HMAC-SHA256 verification (`client.webhooks.unwrap()`) + `dodo_webhook_events` idempotency.
- **Hostinger Cron (`*/15 * * * *`, UTC, <140 chars, zero `%`):**
  `/opt/alt/alt-nodejs22/root/bin/node --env-file=/home/uXXXX/domains/aitrafficgravity.com/hbuilds/config/.env /home/uXXXX/domains/aitrafficgravity.com/hbuilds/current/nodejs/scripts/flush-dodo-meters.js`
  Flushes in chunks of max 1,000 events, deterministic `event_id`, numeric `value`, clamps stale recovery timestamps (>50m → `now - 60s` with `late_flush: true`).
