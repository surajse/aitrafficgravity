# MVP & 90-Day Execution Specification v2.0 — Validation-First Fast Track

**Goal:** Ship a hardened, zero-bug **12-Step Validation MVP** on `aitrafficgravity.com` in **Days 1–21** (targeting non-Cloudflare Next.js & Node.js teams first), collect live paid revenue via Dodo Payments in **Days 22–60 ($1K–$2K MRR)**, and unlock Agency White-Label + Agent Twin in **Days 61–90 ($2.5K–$5K MRR baseline, $10K stretch)**.

---

## 1. Track A: 12-Step Validation-First Fast Track (Days 1–21 — Ship First!)

### IN SCOPE (Steps 0.1 → 2.4 — Everything Needed for First Paying Customers)
1. **Split-License Monorepo & CI (Steps 0.1–0.4):** `pnpm` + Turborepo + Biome + Vitest + MIT/AGPL boundary lint + `@aitrafficgravity/shared` + `@aitrafficgravity/bot-registry` + Drizzle Neon schema in `apps/web/src/db`.
2. **Hardened Cloudflare Ingest Pipeline (Steps 1.1–1.2):** Hono Worker + **D1 JSON Blob-Batch (`raw_event_batches`)** + Edge KV spend-cap shedding + 3-Tier Bot Verification (Ed25519 + CIDR + UA) + 5-min Workers Paid ($5/mo) Rollup Cron → Neon + R2 gzip archive.
3. **Launch Collector Duo (Step 1.3):**
   - `@aitrafficgravity/collector-next` (Next.js Edge Middleware, per-hit `waitUntil()`, fail-open).
   - `@aitrafficgravity/collector-node` (Express/Hono/Fastify, 25-event / 5s micro-batching).
4. **Ungated Free Auditor & Landing Page (Steps 2.1–2.2):** Undici IP-pinned SSRF shield, honest `AITrafficGravity-Auditor/1.0` UA, Upstash Redis rate limit, deterministic 0–100 Gravity Readiness Score, SPA blindness alert, HTML-to-Markdown token estimator, shareable `/audit/[id]`.
5. **Auth, Telemetry Dashboard & Dodo Checkout (Steps 2.3–2.4):** Better Auth multi-tenant orgs + sites, 10s SWR polling bot telemetry dashboard, MIT Tailwind/Radix pricing UI + Dodo Payments Starter ($49/mo) & Pro ($99/mo) checkout + HMAC webhooks + 15-min Hostinger meter-flush cron.

### STRICTLY FROZEN UNTIL 10+ PAYING CUSTOMERS (Track B)
- ⏸️ WordPress PHP plugin (`collector-wp`) — build only when first WordPress agency commits.
- ⏸️ WebMCP SDK (`webmcp-sdk`) — W3C draft opposed by WebKit; defer until Chrome adoption proves demand.
- ⏸️ HTTP 402 / x402 USDC Monetization Gate — defer until 50+ sites route telemetry through your edge.
- ⏸️ ClickHouse OLAP, SAML SSO, SOC 2 audit logs, Docker Compose enterprise stack — defer until $10K+ MRR or enterprise LOI.

---

## 2. Deterministic Gravity Readiness Score Rubric (0–100 Points)

Computed by pure, unit-tested functions in `packages/auditor-core/src/score.ts`:

| Dimension | Max Points | Deterministic Scoring Rule |
| :--- | :---: | :--- |
| **1. Bot Policy Clarity (`robots.txt`)** | 25 | +10 valid reachable `robots.txt`; +10 explicit rules separating search vs. training AI bots (no accidental blanket block of search bots); +5 `Content-Signal` header present. |
| **2. Non-JS Crawlability (Anti-SPA)** | 25 | +25 server-rendered meaningful text (>500 visible chars outside `<script>`); 0 if empty SPA shell (`<div id="root"></div>` with <150 visible text chars). |
| **3. Token Efficiency & Markdown Readiness** | 20 | +10 if `Accept: text/markdown` returns `text/markdown`; +10 scaled linearly by HTML-to-Markdown signal ratio. |
| **4. Structured Semantic Markup** | 20 | +12 valid `application/ld+json` Schema.org block; +5 canonical URL + OpenGraph/meta parity; +3 valid `llms.txt` (informational dev-docs bonus). |
| **5. Agent Actionability (MCP / WebMCP)** | 10 | +5 reachable `/.well-known/mcp` manifest; +5 declarative WebMCP (`toolname`) or `modelContext` readiness markers. |

---

## 3. Definition of Done (Release Gate per Version)

1. `pnpm typecheck && pnpm lint && pnpm test && pnpm build && pnpm run check:licenses` exits `0`.
2. Zero cross-tenant IDOR vulnerabilities (automated Vitest tenant isolation suite).
3. Zero SSRF or DNS-rebinding bypasses in `undici` pinned lookup test matrix.
4. Zero browser console errors or broken mobile layouts in Playwright MCP E2E run.
5. Zero GPL-3.0 packages inside `apps/web` or `packages/*`.
