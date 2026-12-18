# Track A Complete (`v1.5.0-revenue`) — Ready for Customer Validation or Track B

All **12/12 Track A Validation-First steps** (`0.1 → 2.5`) are built, tested (**97/97 passing**), linted, built, and license-boundary verified.

## Recommended Next Actions (Before Unlocking Track B)
1. Run `git init` and push `aitrafficgravity/gravity`, tag **`v1.5.0-revenue`**, and configure GitHub Actions CI (`.github/workflows/ci.yml`).
2. Provision staging/prod secrets from `.env.example` (Neon `DATABASE_URL`, Upstash Redis, Better Auth, Dodo Payments test/live keys, `CRON_SECRET`) and real Cloudflare D1/R2/KV IDs in `apps/ingest-worker/wrangler.toml`.
3. Run `pnpm.cmd --filter @aitrafficgravity/web db:push` against Neon and apply `apps/ingest-worker/migrations/0001_raw_event_batches.sql` to D1.
4. Onboard your first 10–15 paying Next.js / Node.js customers.

---

## Queued Next Phase (When Ready) — Track B · Step 3.1 (`v2.0`)

Type **`unlock-track-b`** (or paste the task below) to start Phase 3:

### Task: Cookieless-First `g.js` (<1.5 KB gzipped) & `atg_ref` Token Emitter (`packages/client-script` [MIT])

1. Scaffold MIT package `packages/client-script` (`@aitrafficgravity/client-script`) capturing explicit AI referrers (`chatgpt.com`, `perplexity.ai`, `claude.ai`, `gemini.google.com`, `copilot.microsoft.com`, `meta.ai`).
2. Emit non-PII first-party attribution token `atg_ref` (`atg_r_<16hex>`), exposed on `window.atgRef` with optional 7-day first-party cookie for checkout metadata handoff (`Stripe checkout.session.metadata.atg_ref`, Shopify `_atg_ref`, Dodo checkout metadata).
3. Support `/api/atg/e` reverse-proxy ingestion endpoint and enforce **`gzipBytes <= 1536`** in Vitest CI tests.
4. Run full Verification Gate (`pnpm.cmd typecheck && pnpm.cmd lint && pnpm.cmd test && pnpm.cmd build && pnpm.cmd run check:licenses`), update `BUILD_STATE.json` + `PROGRESS_LOG.md`, overwrite `NEXT_PROMPT.md` with **Step 3.2**, and pause cleanly.
