# Step-by-Step Autonomous Build Prompts v2.0 (Track A: 12-Step Validation Fast Track + Track B: Scale Roadmap)

Every prompt is **atomic, deterministic, due-diligence hardened, and bug-gated**. Antigravity 2 executes them one-by-one each time you type **`continue`**.

---

# TRACK A — Validation-First Fast Track (12 Atomic Steps | `v0.1 → v1.5-revenue` | Days 1–21)

*Goal: Ship live edge telemetry, ungated auditor, multi-tenant dashboard, and Dodo Payments checkout to your first 10–15 paying Next.js/Node.js customers in 3 weeks.*

## PHASE 0 — Monorepo Foundation, Split-License & Database (`v0.1`)

### Step 0.1 — Bootstrap Split-License Turborepo Monorepo
- **Goal:** Initialize `pnpm` workspaces + Turborepo + strict TypeScript (`tsconfig.base.json`) + Biome + Vitest + GitHub Actions CI + License files (`LICENSE-MIT`, `LICENSE-AGPL`, `LICENSE-EE`) + `PROGRESS_LOG.md`.
- **Anti-Slop & License Guard (`scripts/check-license-boundaries.ts`):** Verify (a) `packages/*` and `skills/*` (MIT) NEVER import from `apps/*` (AGPL) or `ee/*` (Proprietary), and (b) `apps/web` NEVER depends on GPL-3.0 packages (`@billingsdk/*`) or banned Hostinger deps (`puppeteer`, `playwright`, `socket.io`).
- **Verify:** `pnpm typecheck && pnpm lint && pnpm test && pnpm run check:licenses`.

### Step 0.2 — Shared Zod Schemas & Deterministic Types (`packages/shared` [MIT])
- **Goal:** Create `@aitrafficgravity/shared` containing canonical Zod schemas for `BotEdgeEvent`, `ClientVisitEvent`, `BatchIngestPayload` (max 50 events, <64 KB), `BotVerificationTier`, `BotCategory`, `AuditReport`, `BotPolicyRule`, and `PlanLimits`.
- **Tests:** Vitest suite verifying valid payloads, oversized batch rejection (>50 events / >64 KB), and strict key stripping.

### Step 0.3 — Open Verified AI Bot Registry (`packages/bot-registry` [MIT])
- **Goal:** Create `@aitrafficgravity/bot-registry` covering `GPTBot`, `OAI-SearchBot`, `ChatGPT-User`, `ClaudeBot`, `Claude-SearchBot`, `Claude-User`, `PerplexityBot`, `Perplexity-User`, `Googlebot`, `GoogleOther`, `Bingbot`, `Applebot-Extended`, `Meta-ExternalAgent`, plus `Google-Extended` explicitly marked `robots_txt_only: true` (MUST NEVER match as a User-Agent).
- **Tests:** Pure CIDR IPv4/IPv6 matcher tests, `Google-Extended` UA null-match assertion, and spoof detection (`User-Agent: GPTBot` from non-OpenAI IP → `self_declared_unverified`).

### Step 0.4 — Drizzle ORM Schema & Tenant-Scoped Neon Layer (`apps/web/src/db` [AGPL])
- **Goal:** Implement the complete Drizzle Postgres schema from `03_TRD` inside `apps/web/src/db` (NOT MIT `packages/db`!) including `organizations`, `sites`, `bot_rollups_15m`, `attribution_sessions` (`atg_ref` 7-day TTL), `attribution_rollups_1h`, `revenue_conversions`, `public_audits`, `bot_policies`, `dodo_usage_flush_batches`, and `dodo_webhook_events` using `@neondatabase/serverless` HTTP driver + typed `zod` env validation.
- **Security:** Export mandatory `scopedByOrg(orgId)` query helpers so cross-tenant IDOR is structurally prevented.

---

## PHASE 1 — Hardened Edge Ingestion & Launch Collector Duo (`v0.5`)

### Step 1.1 — Cloudflare Worker + D1 JSON Blob-Batch Ingest + Edge KV Spend-Cap (`apps/ingest-worker` [AGPL])
- **Goal:** Scaffold Hono Cloudflare Worker (`wrangler.toml` configured for **$5/mo Workers Paid** with D1, R2, KV bindings + 5-min Cron trigger) exposing `POST /v1/ingest/batch`, `POST /v1/ingest/client`, and `GET /v1/health`.
- **Hardened v2.0 Logic:**
  - Verify `atg_ing_*` SHA-256 hash against KV cache.
  - Check per-org monthly event spend cap in Cloudflare KV (`org_quota:<orgId>`) and shed cleanly (`429`) if hard cap exceeded.
  - Run 3-Tier Bot Verification (`Ed25519` RFC 9421 via Web Crypto + 1h KV JWKS → KV CIDR → UA).
  - Insert entire validated batch as **1 single JSON blob row** into `raw_event_batches` (zero secondary indexes!).
- **Tests:** Miniflare/Vitest tests for `401` invalid key, `429` edge spend-cap shedding, real Ed25519 test keypair verification, and 1-row blob persistence.

### Step 1.2 — 5-Minute Paid Rollup Cron: D1 Blobs → Neon Postgres + R2 NDJSON Archive (`apps/ingest-worker`)
- **Goal:** Implement Cloudflare `scheduled()` handler (Workers Paid 30s+ CPU) that reads `raw_event_batches` in chunks, unpacks JSON arrays, aggregates 15-minute rollups, idempotently upserts into Neon `bot_rollups_15m`, archives raw gzipped NDJSON to R2 (`logs/{org_id}/{site_id}/{YYYY}/{MM}/{DD}/{ts}.ndjson.gz`), and deletes processed D1 blob rows.
- **Tests:** Idempotency test (running twice does not double-count `request_count`) + R2 gzip round-trip test.

### Step 1.3 — Launch MIT Collectors: Next.js Edge (`waitUntil`) & Node.js (`Micro-Batch`) (`packages/collector-next`, `packages/collector-node` [MIT])
- **Goal:**
  - `@aitrafficgravity/collector-next`: Wraps Next.js Edge Middleware firing **1 lightweight non-blocking beacon per bot hit inside `event.waitUntil()`** (1500ms `AbortSignal.timeout`, strict fail-open, zero in-memory timers!).
  - `@aitrafficgravity/collector-node`: Express/Hono/Fastify middleware with **25-event / 5-second in-memory micro-batching** + graceful `SIGTERM` flush for long-lived Node servers.
- **Tests:** Verify failing ingest endpoint never throws or delays responses; verify Next.js Edge fires per-hit and Node batches 25 events.

---

## PHASE 2 — Ungated Auditor, Dashboard & Live Dodo Payments MRR (`v1.5-revenue`)

### Step 2.1 — Deterministic Auditor Core & Undici IP-Pinned SSRF Shield (`packages/auditor-core` [MIT])
- **Goal:** Build pure auditor library:
  - `ssrf-guard.ts`: Custom `undici` `Agent` with `connect.lookup` IP pinning blocking all private/loopback/link-local/CGNAT/ULA IPv4 & IPv6 CIDRs (zero DNS-rebinding TOCTOU), `redirect: 'manual'` (max 3 hops), 8s timeout, 2 MB body cap, honest `AITrafficGravity-Auditor/1.0` User-Agent.
  - `robots-analyzer.ts` (5 bots + `Google-Extended` policy-only note), `markdown-estimator.ts` (`linkedom` + `turndown` + SPA empty-shell detector), `score.ts` (0–100 rubric).
- **Tests:** Exhaustive SSRF & DNS-rebinding matrix (`127.0.0.1`, `169.254.169.254`, `[::1]`, `::ffff:127.0.0.1`, redirect-to-localhost) + scoring snapshots.

### Step 2.2 — Hostinger Next.js App, Rate-Limited `/api/audit` & Landing Page (`apps/web`)
- **Goal:** Bootstrap Next.js App Router configured for Hostinger Business Node 22, Upstash Redis rate limiter (5 audits/IP/hr), 10-min Neon `public_audits` cache, `POST /api/audit`, shareable `/audit/[id]`, and above-the-fold Ungated Auditor landing page with 1-click Next.js / Node MIT install tabs.
- **Verify:** Full Verification Gate + **Playwright MCP** at `1440x900` and `390x844` (zero console errors, zero 5xx).

### Step 2.3 — Better Auth Multi-Tenant Orgs, Sites & Bot Telemetry Dashboard (`apps/web`)
- **Goal:** Wire Better Auth (email + GitHub OAuth), default Org creation, Site CRUD (`/dashboard/sites`, display `atg_ing_*` once, store SHA-256 hash), and `/dashboard` with 10s SWR polling (no WebSockets): KPI cards, Verified vs. Unverified split, Category breakdown, Top Crawled URLs, `robots.txt` Violations, and Live Bot Feed.
- **Security Test:** Dedicated Vitest cross-tenant IDOR suite proving Org A cannot access Org B (`403`/`404`) + Playwright E2E login/dashboard check.

### Step 2.4 — MIT Billing UI, Dodo Payments Checkout, Webhooks & 15-Min Hostinger Cron (`apps/web`)
- **Goal:**
  - Build Starter ($49/mo), Pro ($99/mo), Agency ($299/mo) pricing & usage meter UI using **MIT Tailwind + Radix/shadcn** components (zero GPL-3.0!).
  - Integrate `@dodopayments/better-auth` checkout & Customer Portal + `POST /api/webhooks/dodo` verified via `client.webhooks.unwrap()` with `dodo_webhook_events` idempotency.
  - Build finite Hostinger 15-min Node.js cron (`apps/web/scripts/flush-dodo-meters.ts`) flushing `ai.edge.events` in chunks of max 1,000 events with deterministic `event_id`, numeric `value`, and >50m stale-timestamp recovery clamping.
- **Tag:** **`v1.5.0-revenue`** — Validation MVP live on `aitrafficgravity.com`! Pause here to onboard 10–15 paying customers before typing `unlock-track-b`.

### Step 2.5 — MIT Coding-Agent Skill & MCP Server (`packages/mcp-server`, `skills/gravity` [MIT])
- **Goal:** Ship `@aitrafficgravity/mcp-server` (`audit_domain`, `generate_collector_middleware`, `check_robots_policy`, `estimate_markdown_savings`) + `skills/gravity/SKILL.md` for `npx skills add aitrafficgravity/gravity` to drive viral developer acquisition.

---

# TRACK B — Scale Roadmap (Unlock After First Paying Customers | `v2.0 → v4.0`)

## PHASE 3 — Explicit `atg_ref` Revenue Attribution & Dark-AI Engine (`v2.0`)
- **Step 3.1 — Cookieless-First `g.js` (<1.5 KB gzipped) & `atg_ref` Token Emitter (`packages/client-script` [MIT]):** Captures explicit AI referrers, emits non-PII `atg_ref` (`window.atgRef` + optional 7-day first-party cookie), supports `/api/atg/e` reverse proxy. Assert `gzipBytes <= 1536` in CI.
- **Step 3.2 — Client Ingestion & `attribution_sessions` Persistence (`apps/ingest-worker`):** Verify `atg_pub_*` + `Origin`, persist 7-day `atg_ref` sessions in Neon, store zero raw IP PII.
- **Step 3.3 — Probabilistic Dark-AI Correlation Engine (`apps/ingest-worker` & `apps/web`):** Correlate `user_action_fetcher` spikes with unattributed `Direct` surges within `[2s, 180s]` minus 14-day Z-score baseline; display Observed vs. Probabilistic Range in separate UI panels.
- **Step 3.4 — Native `atg_ref` Revenue Webhooks: Stripe, Shopify & Dodo (`apps/web`):** Verify provider HMAC signatures, extract `atg_ref` from checkout metadata/cart attributes, join `attribution_sessions`, render AI Revenue, RPV, and Conversion Rate by engine.

## PHASE 4 — Agent Twin, Agency White-Label & Self-Hosted License Keys (`v2.5`)
- **Step 4.1 — Cloud-Agnostic Agent Twin Middleware (`collector-next`, `collector-node`, `collector-cloudflare` [MIT]):** `Accept: text/markdown` + JSON-LD + `Content-Signal` + `Vary: Accept` + token savings telemetry.
- **Step 4.2 — Anti-Cloaking Semantic Parity Monitor (`packages/auditor-core` & `apps/web`):** Deterministic heading/canonical/link/text similarity checker (≥98% parity) with Slack/Webhook alerts.
- **Step 4.3 — Proprietary `/ee` Dodo License Validator (`ee/license-validator.ts`):** `POST https://live.dodopayments.com/licenses/validate` + 7-day HMAC-signed offline grace cache.
- **Step 4.4 — Proprietary `/ee` Agency White-Label (CF for SaaS) & Pure-JS Branded PDFs (`ee/white-label`, `ee/pdf-reports`):** Custom hostname resolution via Cloudflare for SaaS, custom branding, Dodo per-domain Add-On counter, and pure-JS `@react-pdf/renderer` Executive & Prospect Pitch PDFs.
- **Step 4.5 — Credit-Metered Citation Probes & Optional WordPress Collector (`apps/web`, `packages/collector-wp`):** Opt-in Dodo Credit Entitlements (`ai.citation.probes`) with atomic credit checks + WP plugin when agency demand pulls it.

## PHASE 5 — Programmable Policy, WebMCP, x402 Rail & Enterprise Scale (`v3.0 → v4.0` — Post-$10K MRR)
- **Step 5.1 — Per-Route, Per-Bot Policy Control Plane (`apps/web` & `apps/ingest-worker`):** Visual policy builder synced to Cloudflare KV in <5s (`allow_free`, `serve_markdown`, `throttle`, `block`, `require_x402`).
- **Step 5.2 — Edge Throttle & Stealth Scraper PoW Challenge (`packages/collector-cloudflare`).**
- **Step 5.3 — HTTP 402 / x402 USDC Monetization Middleware & Publisher Ledger (`packages/x402-gate` [MIT] & `apps/web`).**
- **Step 5.4 — WebMCP & `/.well-known/mcp` Telemetry SDK (`packages/webmcp-sdk` [MIT]).**
- **Step 5.5 — Self-Hosted Docker Stack (`docker/docker-compose.yml`), ClickHouse OLAP Adapter, SAML SSO, RBAC & SOC 2 Logs (`ee/enterprise-auth`).**
