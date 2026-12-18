# AI Traffic Gravity — Autonomous Build & Verification Progress Log

Every completed step appends a concise, verified changelog entry here (including any bugs caught and fixed by the self-healing verification gate).

---

_Build initialized on 2026-12-18 (Blueprint v6.0 · C-Suite 600-QA Edition · Track A Validation-First 12-Step Fast Track)._

## Step 0.1 (`v0.1`) — Bootstrap Split-License Turborepo Monorepo — ✅ Verified (2026-12-18)

- **Files Created:**
  - `package.json`, `pnpm-workspace.yaml`, `turbo.json`, `tsconfig.base.json`, `tsconfig.json`, `biome.json`, `vitest.config.ts`
  - `.gitignore`, `.env.example`, `.github/workflows/ci.yml`
  - `LICENSE-MIT` (`/packages/*`, `/skills/*`), `LICENSE-AGPL` (`/apps/*`), `LICENSE-EE` (`/ee/*`), `PROGRESS_LOG.md`
  - `scripts/check-license-boundaries.ts` and `scripts/check-license-boundaries.test.ts`
- **Files Modified:** `BUILD_STATE.json`, `NEXT_PROMPT.md`
- **Verification Gate (`pnpm.cmd`):**
  - `typecheck`: exit 0
  - `lint`: exit 0 (11 files checked, 0 errors/warnings)
  - `test`: exit 0 (11/11 tests passed)
  - `build`: exit 0
  - `check:licenses`: exit 0
- **Bugs Caught & Fixed (3):**
  1. `scripts/check-license-boundaries.ts`: Lazy `[\s\S]*?` regex across newlines caused a side-effect import (`import "./side-effect"`) followed by `export ... from` to swallow the first specifier. Split into statement-safe `from`, side-effect `import`, dynamic `import()`, and `require()` regexes and added a regression test.
  2. `biome.json`: Migrated deprecated Biome 2.6 `linter.rules.recommended: true` to `linter.rules.preset: "recommended"`, changed `"!docs/**"` to `"!docs"` (`useBiomeIgnoreFolder`), and excluded `**/*.md` and `mcp_config.template.json` so blueprint docs are untouched.
  3. `scripts/check-license-boundaries.test.ts`: Moved the new side-effect regression test into `describe("checkLicenseBoundaries")` where `baseLicenses` is in scope.

## Step 0.2 (`v0.1`) — Shared Zod Schemas & Deterministic Types (`packages/shared` [MIT]) — ✅ Verified (2026-12-18)

- **Files Created:**
  - `packages/shared/package.json`, `packages/shared/tsconfig.json`, `packages/shared/tsconfig.build.json`, `packages/shared/vitest.config.ts`, `packages/shared/LICENSE`
  - `packages/shared/src/bot.ts`, `packages/shared/src/events.ts`, `packages/shared/src/audit.ts`, `packages/shared/src/plans.ts`, `packages/shared/src/index.ts`, `packages/shared/src/shared.test.ts`
- **Files Modified:** `pnpm-lock.yaml`, `BUILD_STATE.json`, `NEXT_PROMPT.md`
- **Verification Gate (`pnpm.cmd`):**
  - `typecheck`: exit 0 (root + `@aitrafficgravity/shared`)
  - `lint`: exit 0 (21 files checked, 0 errors/warnings after `lint:fix` formatted 2 files)
  - `test`: exit 0 (11 root + 16 `@aitrafficgravity/shared` = 27/27 tests passed)
  - `build`: exit 0 (`dist/*.js` and `dist/*.d.ts` emitted cleanly)
  - `check:licenses`: exit 0 (8 files scanned, 0 violations)
- **Key Notes:** Verified Zod `4.6.7` APIs via `context7` (`z.url()`, `z.iso.datetime({ offset: true })`, `z.int()`, `ctx.addIssue` with `input`). Enforced UTF-8 byte-length batch cap (`< 65536` bytes via `TextEncoder`, zero Node `Buffer` dependency), default unknown-key stripping to drop accidental visitor IP PII, and deterministic `AuditReport.score === sum(score_breakdown)` validation. Enterprise plan limits left `null` for custom annual contracts rather than inventing caps.
- **Bugs Caught & Fixed (0 logic bugs):** Only 2 minor Biome formatting diffs fixed via `pnpm.cmd run lint:fix` (`packages/shared/package.json` and `packages/shared/src/events.ts`).

## Step 0.3 (`v0.1`) — Open Verified AI Bot Registry (`packages/bot-registry` [MIT]) — ✅ Verified (2026-12-18)

- **Files Created:**
  - `packages/bot-registry/package.json`, `packages/bot-registry/tsconfig.json`, `packages/bot-registry/tsconfig.build.json`, `packages/bot-registry/vitest.config.ts`, `packages/bot-registry/LICENSE`
  - `packages/bot-registry/src/cidr.ts`, `packages/bot-registry/src/registry.ts`, `packages/bot-registry/src/matcher.ts`, `packages/bot-registry/src/index.ts`, `packages/bot-registry/src/bot-registry.test.ts`
- **Files Modified:** `pnpm-lock.yaml`, `BUILD_STATE.json`, `NEXT_PROMPT.md`
- **Verification Gate (`pnpm.cmd`):**
  - `typecheck`: exit 0 (root + `@aitrafficgravity/shared` + `@aitrafficgravity/bot-registry`)
  - `lint`: exit 0 (30 files checked, 0 errors/warnings after `lint:fix` wrapped 1 line)
  - `test`: exit 0 (11 root + 16 shared + 12 bot-registry = 39/39 tests passed)
  - `build`: exit 0 (`dist/*.js` and `dist/*.d.ts` emitted cleanly)
  - `check:licenses`: exit 0 (15 files scanned, 0 violations)
- **Key Notes:** Verified official IP feed URLs via web search (`openai.com/gptbot.json`, `searchbot.json`, `chatgpt-user.json`, `perplexity.ai/perplexitybot.json`, `perplexity-user.json`, Google's migrated `developers.google.com/static/crawling/ipranges/common-crawlers.json`, `bing.com/toolbox/bingbot.json`, Anthropic's documented egress prefixes `160.79.104.0/21` and `153.61.208.0/20`). Pure BigInt IPv4/IPv6 CIDR matcher handles `::ffff:` mapped IPv4 without false-matching `::/0`. `Google-Extended` is strictly marked `robots_txt_only: true` and always returns `null` from UA matching.
- **Bugs Caught & Fixed (0 logic bugs):** 1 minor Biome line-wrap formatting diff in `packages/bot-registry/src/cidr.ts` fixed via `pnpm.cmd run lint:fix`.

## Step 0.4 (`v0.1`) — Drizzle ORM Schema & Tenant-Scoped Neon Layer (`apps/web/src/db` [AGPL]) — ✅ Verified (2026-12-18)

- **Files Created:**
  - `apps/web/package.json`, `apps/web/tsconfig.json`, `apps/web/vitest.config.ts`, `apps/web/drizzle.config.ts`, `apps/web/LICENSE`
  - `apps/web/src/db/env.ts`, `apps/web/src/db/schema.ts`, `apps/web/src/db/client.ts`, `apps/web/src/db/scoped.ts`, `apps/web/src/db/index.ts`, `apps/web/src/db/db.test.ts`
- **Files Modified:** `pnpm-lock.yaml`, `BUILD_STATE.json`, `NEXT_PROMPT.md`
- **Verification Gate (`pnpm.cmd`):**
  - `typecheck`: exit 0 (root + `@aitrafficgravity/shared` + `@aitrafficgravity/bot-registry` + `@aitrafficgravity/web`)
  - `lint`: exit 0 (40 files checked, 0 errors/warnings after `lint:fix` wrapped 1 line)
  - `test`: exit 0 (11 root + 16 shared + 12 bot-registry + 7 web = 46/46 tests passed)
  - `build`: exit 0
  - `check:licenses`: exit 0 (16 files scanned, zero GPL-3.0 or banned Hostinger runtime deps)
- **Key Notes:** Verified `drizzle-orm@0.45.4` array extraConfig syntax (`unique().on(...)`, `uniqueIndex().on(...)`) and `@neondatabase/serverless@1.2.2` HTTP driver via `context7`. Schema kept strictly inside `apps/web/src/db` (never MIT `packages/db`). Implemented all 10 TRD tables, `UNIQUE(org_id, provider, external_tx_id)` on `revenue_conversions`, composite idempotency unique constraint on `bot_rollups_15m`, `atg_ref` PK on `attribution_sessions`, and mandatory `scopedByOrg(db, orgId)` wrappers forcing `orgId` on reads, inserts, and deletes.
- **Bugs Caught & Fixed (1):** Fixed `getSiteById` SQL assertion in `apps/web/src/db/db.test.ts` to account for Drizzle's parameterized `limit $3` (`["org_alpha", "site_target", 1]`), plus 1 Biome line-wrap in `apps/web/src/db/schema.ts`.

## Step 1.1 (`v0.5`) — Cloudflare Worker + D1 JSON Blob-Batch Ingest + Edge KV Spend-Cap (`apps/ingest-worker` [AGPL]) — ✅ Verified (2026-12-18)

- **Files Created:**
  - `apps/ingest-worker/package.json`, `apps/ingest-worker/tsconfig.json`, `apps/ingest-worker/vitest.config.ts`, `apps/ingest-worker/wrangler.toml`, `apps/ingest-worker/LICENSE`
  - `apps/ingest-worker/migrations/0001_raw_event_batches.sql` (ZERO secondary indexes)
  - `apps/ingest-worker/src/types.ts`, `apps/ingest-worker/src/auth.ts`, `apps/ingest-worker/src/quota.ts`, `apps/ingest-worker/src/verify-crypto.ts`, `apps/ingest-worker/src/index.ts`, `apps/ingest-worker/src/worker.test.ts`
- **Files Modified:** `pnpm-lock.yaml`, `BUILD_STATE.json`, `NEXT_PROMPT.md`
- **Verification Gate (`pnpm.cmd`):**
  - `typecheck`: exit 0 (root + 4 workspaces)
  - `lint`: exit 0 (49 files checked, 0 errors, 0 warnings)
  - `test`: exit 0 (11 root + 16 shared + 12 bot-registry + 7 web + 8 ingest-worker = 54/54 passed)
  - `build`: exit 0
  - `check:licenses`: exit 0 (16 files scanned, 0 violations)
- **Key Notes:** Verified `hono@5.0.3`, `@cloudflare/workers-types@5.20261217.1`, and `wrangler.toml` Workers Paid `[limits] cpu_ms = 30000` via `context7`. Implemented raw UTF-8 body size guard (`413` before `JSON.parse`), constant-time SHA-256 `atg_ing_*` verification, `atg_pub_*` + `Origin` allowlist check, Edge KV spend-cap shedding (`429` before D1 insert), real Web Crypto Ed25519 verification against KV JWKS, and 1-row JSON blob persistence in `raw_event_batches`.
- **Bugs Caught & Fixed (0 logic bugs):** Formatted 2 files and fixed 3 Biome `useOptionalChain` warnings in `auth.ts` and `verify-crypto.ts`.

## Step 1.2 (`v0.5`) — 5-Minute Paid Rollup Cron: D1 Blobs → Neon Postgres + R2 NDJSON Archive (`apps/ingest-worker`) — ✅ Verified (2026-12-18)

- **Files Created:**
  - `apps/ingest-worker/src/rollup.ts`, `apps/ingest-worker/src/rollup.test.ts`
- **Files Modified:** `apps/ingest-worker/package.json`, `apps/ingest-worker/src/index.ts`, `pnpm-lock.yaml`, `BUILD_STATE.json`, `NEXT_PROMPT.md`
- **Verification Gate (`pnpm.cmd`):**
  - `typecheck`: exit 0 (root + 4 workspaces)
  - `lint`: exit 0 (51 files checked, 0 errors, 0 warnings after `lint:fix`)
  - `test`: exit 0 (11 root + 16 shared + 12 bot-registry + 7 web + 16 ingest-worker = 62/62 passed)
  - `build`: exit 0
  - `check:licenses`: exit 0 (16 files scanned, 0 violations)
- **Key Notes:** Added `@neondatabase/serverless@1.2.2` HTTP driver to `apps/ingest-worker`. Implemented deterministic 15-min UTC bucketing, path-group normalization, status class mapping, Web `CompressionStream("gzip")` NDJSON archiving (`logs/{org_id}/{site_id}/{YYYY}/{MM}/{DD}/{ts}.ndjson.gz`), `bot_rollups_15m` + `attribution_sessions` (7-day TTL) upserts aligned with `apps/web/src/db/schema.ts`, KV batch completion markers (`rollup_done:...`, 7-day TTL) preventing double-counting on retries, and failure-safe ordering so D1 rows are deleted ONLY after R2 archive + Neon upsert + KV marker succeed.
- **Bugs Caught & Fixed (0 logic bugs):** 2 minor Biome formatting diffs fixed via `pnpm.cmd run lint:fix`.

## Step 1.3 (`v0.5`) — Launch MIT Collectors: Next.js Edge & Node.js Micro-Batch (`packages/collector-next`, `packages/collector-node` [MIT]) — ✅ Verified (2026-12-18)

- **Files Created:**
  - `packages/collector-next/`: `package.json`, `tsconfig.json`, `tsconfig.build.json`, `vitest.config.ts`, `LICENSE`, `src/index.ts`, `src/collector-next.test.ts`
  - `packages/collector-node/`: `package.json`, `tsconfig.json`, `tsconfig.build.json`, `vitest.config.ts`, `LICENSE`, `src/index.ts`, `src/collector-node.test.ts`
- **Files Modified:** `pnpm-lock.yaml`, `BUILD_STATE.json`, `NEXT_PROMPT.md`
- **Verification Gate (`pnpm.cmd`):**
  - `typecheck`: exit 0 (root + 6 workspaces)
  - `lint`: exit 0 (63 files checked, 0 errors, 0 warnings)
  - `test`: exit 0 (11 root + 16 shared + 12 bot-registry + 7 web + 16 ingest-worker + 4 collector-next + 6 collector-node = 72/72 passed)
  - `build`: exit 0
  - `check:licenses`: exit 0 (24 files scanned, 0 violations)
- **Key Notes:** Enforced the stateless edge vs. Node.js collector split: `collector-next` fires 1 non-blocking `waitUntil()` beacon per matched AI bot with `1500ms` timeout, zero timers, zero `node:*` imports, and stays well under 15 KB gzipped (verified by unit test). `collector-node` uses 25-event / 5-second micro-batching with `unref()`, bounded buffer cap (`500`), graceful `SIGTERM` / `shutdown()` flush, and Express + Hono-compatible middleware adapters. Both strictly skip browsers and `Google-Extended` and fail open on errors.
- **Bugs Caught & Fixed (0 logic bugs):** Formatted 3 files and resolved 2 `noUnsafeOptionalChaining` assertions in `packages/collector-next/src/collector-next.test.ts`.

## Step 2.1 (`v1.5-revenue`) — Deterministic Auditor Core & Undici IP-Pinned SSRF Shield (`packages/auditor-core` [MIT]) — ✅ Verified (2026-12-18)

- **Files Created:**
  - `packages/auditor-core/package.json`, `tsconfig.json`, `tsconfig.build.json`, `vitest.config.ts`, `LICENSE`
  - `packages/auditor-core/src/ssrf-guard.ts`, `robots-analyzer.ts`, `markdown-estimator.ts`, `score.ts`, `index.ts`, `auditor-core.test.ts`
- **Files Modified:** `pnpm-lock.yaml`, `BUILD_STATE.json`, `NEXT_PROMPT.md`
- **Verification Gate (`pnpm.cmd`):**
  - `typecheck`: exit 0 (root + 7 workspaces)
  - `lint`: exit 0 (73 files checked, 0 errors, 0 warnings)
  - `test`: exit 0 (11 root + 16 shared + 12 bot-registry + 7 web + 16 ingest-worker + 4 collector-next + 6 collector-node + 8 auditor-core = 80/80 passed)
  - `build`: exit 0 (`dist/*.js` and `dist/*.d.ts` emitted cleanly)
  - `check:licenses`: exit 0 (32 files scanned, 0 violations)
- **Key Notes:** Verified `undici@8.14.1` `connector.d.ts`, `linkedom@0.18.15`, and `turndown@7.2.5` via `context7` and installed `.d.ts` files. Implemented IP-pinned `undici` `Agent` `connect.lookup` blocking private/loopback/link-local/CGNAT/ULA/multicast/IPv4-mapped IPv6 CIDRs, rejecting credentials & non-http(s) URLs, manual redirect chasing (max 3 hops), honest `AITrafficGravity-Auditor/1.0` UA, and 2 MB streamed body cap. Built pure-JS `robots.txt` analyzer (with `Google-Extended` `policy_only: true`), `linkedom` + `turndown` SPA & token estimator, and deterministic 0–100 Gravity Score rubric validated by `AuditReportSchema`.
- **Bugs Caught & Fixed (1):** Replaced missing global `Document` type in `packages/auditor-core/src/markdown-estimator.ts` with `ReturnType<typeof parseHTML>["document"]` (keeping Node lib clean without DOM pollution), plus 4 Biome formatting diffs via `pnpm.cmd run lint:fix`.

## Step 2.2 (`v1.5-revenue`) — Hostinger Next.js App, Rate-Limited `/api/audit` & Landing Page (`apps/web`) — ✅ Verified (2026-12-18)

- **Files Created:**
  - `apps/web/next.config.ts`, `apps/web/postcss.config.mjs`
  - `apps/web/src/lib/rate-limit.ts`, `apps/web/src/lib/audit-service.ts`, `apps/web/src/lib/audit-handler.ts`, `apps/web/src/lib/audit.test.ts`
  - `apps/web/src/app/globals.css`, `apps/web/src/app/layout.tsx`, `apps/web/src/app/icon.svg`
  - `apps/web/src/app/api/audit/route.ts`, `apps/web/src/app/(marketing)/page.tsx`, `apps/web/src/app/audit/[id]/page.tsx`
  - `apps/web/src/components/auditor-form.tsx`, `apps/web/src/components/install-tabs.tsx`
- **Files Modified:** `apps/web/package.json`, `apps/web/tsconfig.json`, `apps/web/vitest.config.ts`, `apps/web/src/db/index.ts`, `apps/web/src/db/client.ts`, `apps/web/src/db/scoped.ts`, `pnpm-lock.yaml`, `BUILD_STATE.json`, `NEXT_PROMPT.md`
- **Verification Gate (`pnpm.cmd`):**
  - `typecheck`: exit 0 (root + 7 workspaces)
  - `lint`: exit 0 (88 files checked, 0 errors, 0 warnings)
  - `test`: exit 0 (11 root + 16 shared + 12 bot-registry + 11 web + 16 ingest-worker + 4 collector-next + 6 collector-node + 8 auditor-core = 84/84 passed)
  - `build`: exit 0 (Next.js 16.5.3 Turbopack compiled `/`, `/_not-found`, `/api/audit`, `/audit/[id]`, `/icon.svg`)
  - `check:licenses`: exit 0 (32 files scanned, zero GPL-3.0 or banned Hostinger runtime deps)
- **Browser QA (`chrome-devtools-mcp` on `http://localhost:3100`):**
  - Desktop (`1440×900`): zero console errors, 11/11 network requests `200` (including `/icon.svg`), zero horizontal overflow (`scrollWidth: 1425 <= 1440`).
  - Mobile (`390×844` touch emulation): zero console errors, zero horizontal overflow (`scrollWidth: 390 === 390`), interactive Next.js/Node.js install tab switching verified.
- **Bugs Caught & Fixed (4):**
  1. Switched internal `apps/web` `.js` relative imports to `@/` extensionless aliases (plus Vitest alias) for Next.js 16 Turbopack module resolution.
  2. Renamed inner function `POST` → `handlePost` in `apps/web/src/lib/audit-handler.ts` to satisfy Biome `noComponentHookFactories`.
  3. Added `apps/web/src/app/icon.svg` with accessible `<title>` after browser QA caught a `404` on `/favicon.ico` and Biome caught `noSvgWithoutTitle`.
  4. Removed literal markdown backticks from footer prose in `apps/web/src/app/(marketing)/page.tsx`.

## Step 2.3 (`v1.5-revenue`) — Better Auth Multi-Tenant Orgs, Sites & Bot Telemetry Dashboard (`apps/web`) — ✅ Verified (2026-12-18)

- **Files Created:**
  - `apps/web/src/lib/site-tokens.ts`, `auth.ts`, `auth-client.ts`, `tenant.ts`, `sites-handlers.ts`, `telemetry-handlers.ts`, `tenant-isolation.test.ts`
  - `apps/web/src/app/api/auth/[...all]/route.ts`, `api/sites/route.ts`, `api/sites/[id]/route.ts`, `api/telemetry/route.ts`
  - `apps/web/src/app/login/page.tsx`, `dashboard/layout.tsx`, `dashboard/page.tsx`, `dashboard/sites/page.tsx`
  - `apps/web/src/components/telemetry-dashboard.tsx`, `components/sites-manager.tsx`
- **Files Modified:** `apps/web/package.json`, `apps/web/src/db/schema.ts`, `apps/web/src/db/db.test.ts`, `apps/web/src/app/(marketing)/page.tsx`, `pnpm-lock.yaml`, `BUILD_STATE.json`, `NEXT_PROMPT.md`
- **Verification Gate (`pnpm.cmd`):**
  - `typecheck`: exit 0 (root + 7 workspaces)
  - `lint`: exit 0 (105 files checked, 0 errors, 0 warnings)
  - `test`: exit 0 (11 root + 16 shared + 12 bot-registry + 14 web + 16 ingest-worker + 4 collector-next + 6 collector-node + 8 auditor-core = 87/87 passed)
  - `build`: exit 0 (Next.js 16.5.3 Turbopack compiled all 12 routes)
  - `check:licenses`: exit 0 (32 files scanned, zero GPL-3.0 or banned Hostinger runtime deps)
- **Browser QA (`chrome-devtools-mcp` on `http://localhost:3101`):**
  - `/login` (`390×844` mobile): zero console errors, zero horizontal overflow (`390 === 390`).
  - `/dashboard` (`390×844` mobile): zero horizontal overflow (`390 === 390`), cleanly fails closed with honest unavailable state when `.env` credentials are not set (zero fake telemetry arrays).
- **Key Notes:** Verified `better-auth@1.7.30` exports (`better-auth/adapters/drizzle`, `better-auth/next-js`, `better-auth/react`) and `swr@2.5.1` (10s polling, zero WebSockets). Added `user`, `session`, `account`, `verification`, and `organization_members` tables inside `apps/web/src/db/schema.ts`. CSPRNG `atg_ing_*` tokens are hashed with SHA-256 at rest and displayed once on creation; cross-tenant IDOR suite verified `401`/`403`/`404` isolation on sites and telemetry.
- **Bugs Caught & Fixed (1):** Replaced removed `Github` export from `lucide-react@1.94.0` in `apps/web/src/app/login/page.tsx` with a crisp inline SVG mark, plus Biome formatting fixes via `pnpm.cmd run lint:fix`.

## Step 2.4 (`v1.5-revenue`) — MIT Billing UI, Dodo Payments Checkout, Webhooks & 15-Min Hostinger Cron (`apps/web`) — ✅ Verified (2026-12-18)

- **Files Created:**
  - `apps/web/src/lib/dodo.ts`, `dodo-webhook-handler.ts`, `billing-handlers.ts`, `meter-flush.ts`, `dodo.test.ts`
  - `apps/web/scripts/flush-dodo-meters.ts`
  - `apps/web/src/app/api/webhooks/dodo/route.ts`, `api/billing/checkout/route.ts`, `api/billing/portal/route.ts`, `api/cron/flush-meters/route.ts`
  - `apps/web/src/components/billing-panel.tsx`, `apps/web/src/app/dashboard/billing/page.tsx`
- **Files Modified:** `apps/web/package.json`, `apps/web/tsconfig.json`, `pnpm-lock.yaml`, `BUILD_STATE.json`, `NEXT_PROMPT.md`
- **Verification Gate (`pnpm.cmd`):**
  - `typecheck`: exit 0 (root + 7 workspaces)
  - `lint`: exit 0 (117 files checked, 0 errors, 0 warnings)
  - `test`: exit 0 (11 root + 16 shared + 12 bot-registry + 19 web + 16 ingest-worker + 4 collector-next + 6 collector-node + 8 auditor-core = 92/92 passed)
  - `build`: exit 0 (Next.js 16.5.3 Turbopack compiled all 17 routes)
  - `check:licenses`: exit 0 (32 files scanned, zero GPL-3.0 or banned Hostinger runtime deps)
- **Browser QA (`chrome-devtools-mcp` on `http://localhost:3102/dashboard/billing`):**
  - Mobile (`390×844` touch emulation): zero console errors, zero horizontal overflow (`390 === 390`), Monthly (`$49`/`$99`/`$299`) and Annual (`$39`/`$83`/`$249`) toggle verified live.
- **Key Notes:** Verified `dodopayments@2.67.0` exact `.d.ts` signatures (`client.webhooks.unwrap`, `checkoutSessions.create`, `customers.customerPortal.create` returning `{ link }`, `usageEvents.ingest` `EventInput[]`). Built billing UI 100% in MIT Tailwind sourced from `PLAN_LIMITS` (zero GPL-3.0 `@billingsdk/*`). Enforced max 1,000 events/batch, numeric `metadata.value`, within-batch `event_id` dedup, stale timestamp clamping (`>50m` → `now - 60s`, `late_flush: true`), future rejection (`>5m`), constant-time `CRON_SECRET` check, and Hostinger cron command (`<255` chars, zero `%`). **Milestone reached: `v1.5.0-revenue` MVP feature-complete!**
- **Bugs Caught & Fixed (0 logic bugs):** 3 minor Biome formatting diffs fixed via `pnpm.cmd run lint:fix`.

## Step 2.5 (`v1.5-revenue`) — MIT Coding-Agent Skill & MCP Server (`packages/mcp-server`, `skills/gravity` [MIT]) — ✅ Verified (2026-12-18)

- **Files Created:**
  - `packages/mcp-server/`: `package.json`, `tsconfig.json`, `tsconfig.build.json`, `vitest.config.ts`, `LICENSE`, `src/tools.ts`, `src/server.ts`, `src/bin.ts`, `src/index.ts`, `src/mcp-server.test.ts`
  - `skills/gravity/`: `SKILL.md`, `LICENSE`
- **Files Modified:** `pnpm-lock.yaml`, `BUILD_STATE.json`, `NEXT_PROMPT.md`
- **Verification Gate (`pnpm.cmd`):**
  - `typecheck`: exit 0 (root + 8 workspaces)
  - `lint`: exit 0 (126 files checked, 0 errors, 0 warnings)
  - `test`: exit 0 (11 root + 16 shared + 12 bot-registry + 19 web + 16 ingest-worker + 4 collector-next + 6 collector-node + 8 auditor-core + 5 mcp-server = 97/97 passed)
  - `build`: exit 0 (8 workspaces built, 17 Next.js routes compiled)
  - `check:licenses`: exit 0 (39 files scanned, 0 violations)
- **Key Notes:** Verified `@modelcontextprotocol/sdk@1.32.3` exact exports (`@modelcontextprotocol/sdk/server/mcp.js`, `@modelcontextprotocol/sdk/server/stdio.js`, `McpServer.registerTool`) directly from installed `.d.ts` files. Implemented all 4 MCP tools (`audit_domain`, `generate_collector_middleware`, `check_robots_policy`, `estimate_markdown_savings`) + MIT `skills/gravity/SKILL.md`.
- **Bugs Caught & Fixed (0 logic bugs):** 2 minor Biome formatting diffs fixed via `pnpm.cmd run lint:fix`.

---

## 🎉 Track A Validation-First Fast Track Complete (`v1.5.0-revenue` · 12/12 Steps Verified)

All 12 Track A steps (`0.1 → 2.5`) are complete with 97/97 tests passing, 0 lint/typecheck errors, 0 split-license violations, and 10 cumulative bugs caught and fixed automatically. Track B (`Step 3.1` → `Step 5.5`) remains parked until you validate your first paying customers and type `unlock-track-b`.

### Pre-Release Deploy Audit (`v1.5.0-revenue` — 2026-12-19)

- **Bugs Caught & Fixed (2):**
  1. `apps/web/src/lib/meter-flush.ts`: `POST /api/cron/flush-meters` defaulted `loadPendingEvents` to `async () => []` instead of querying Neon Postgres `bot_rollups_15m`. Added shared `loadPendingMeterEvents()` used by both the HTTP cron route and `apps/web/scripts/flush-dodo-meters.ts`.
  2. `apps/web/scripts/flush-dodo-meters.ts` & `apps/web/src/lib/meter-flush.ts`: Multiple `bot_rollups_15m` rows (different bots/paths) in the same `(orgId, siteId, bucketStart)` bucket emitted duplicate `event_id` values, which within-batch deduplication would silently drop. Added `aggregateRollupMeterRows()` + regression test in `apps/web/src/lib/dodo.test.ts`.
- **Verification Gate (`pnpm.cmd`):** `typecheck` exit 0, `lint` exit 0 (126 files, 0 errors/warnings), `test` exit 0 (**98/98 passed**), `build` exit 0 (8 workspaces, 17 Next.js routes), `check:licenses` exit 0 (39 files clean).
