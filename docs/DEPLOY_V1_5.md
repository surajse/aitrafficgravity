# AI Traffic Gravity `v1.5.0-revenue` — Deployment Runbook (Hostinger + Cloudflare + Neon)

This guide deploys the verified Track A MVP (`v1.5.0-revenue`, 98/98 tests passing) without storing secrets in Git.

## 1. Local Env Prep (Already Scaffolded)

`apps/web/.env.local` has been created from `.env.example` (gitignored) with cryptographically random `BETTER_AUTH_SECRET` and `CRON_SECRET`. Fill in the remaining real values:

- `DATABASE_URL` (Neon Serverless Postgres)
- `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` (Upstash Redis)
- `DODO_PAYMENTS_API_KEY`, `DODO_PAYMENTS_WEBHOOK_KEY`, `DODO_STARTER_PRODUCT_ID`, `DODO_PRO_PRODUCT_ID`, `DODO_AGENCY_PRODUCT_ID` (start with `DODO_PAYMENTS_ENVIRONMENT="test_mode"`)
- `ATG_INGEST_URL` (set to your deployed Cloudflare Worker URL in Step 3)
- `NEXT_PUBLIC_APP_URL`, `BETTER_AUTH_URL` (your production/staging domain, e.g. `https://aitrafficgravity.com`)
- Optional: `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` (email/password auth works without them)

> **Security:** Never commit `.env.local` or paste live secret keys into chat or GitHub issues.

## 2. Neon Postgres Schema (15 Tables)

Initial versioned SQL migration: `apps/web/drizzle/0000_funny_king_bedlam.sql`.

```powershell
# Load DATABASE_URL in your shell, then push schema to Neon:
$env:DATABASE_URL="postgresql://...your-neon-url...?sslmode=require"
pnpm.cmd --filter @aitrafficgravity/web db:push
```

(Alternatively, run `apps/web/drizzle/0000_funny_king_bedlam.sql` in the Neon SQL Editor.)

## 3. Cloudflare Workers Paid ($5/mo) — Edge Ingestion & 5-Min Rollup

```powershell
# Login once in browser
pnpm.cmd dlx wrangler login

# Create D1 buffer, R2 archive bucket, and KV namespace
pnpm.cmd dlx wrangler d1 create atg-ingest-buffer
pnpm.cmd dlx wrangler r2 bucket create atg-raw-archive
pnpm.cmd dlx wrangler kv namespace create ATG_KV
```

Copy the returned **D1 `database_id`** and **KV `id`** into `apps/ingest-worker/wrangler.toml` (replace the `0000...` placeholders — these IDs are not secrets).

Then apply the D1 schema (zero secondary indexes), set `DATABASE_URL` as a Worker secret, and deploy:

```powershell
pnpm.cmd dlx wrangler d1 migrations apply atg-ingest-buffer --remote --config apps/ingest-worker/wrangler.toml
pnpm.cmd dlx wrangler secret put DATABASE_URL --config apps/ingest-worker/wrangler.toml
pnpm.cmd dlx wrangler deploy --config apps/ingest-worker/wrangler.toml
```

Verify health:

```powershell
curl https://atg-ingest-worker.<your-subdomain>.workers.dev/v1/health
```

## 4. Hostinger Business (Node.js 22) — Control Plane (`apps/web`)

1. Connect Hostinger Node.js 22 App to GitHub repo `surajse/aitrafficgravity` (`main` branch).
2. Root/build settings:
   - Install: `pnpm install --frozen-lockfile`
   - Build: `pnpm --filter @aitrafficgravity/web... build`
   - Start: `pnpm --filter @aitrafficgravity/web start`
3. Add all env vars from `.env.example` in Hostinger's environment panel (use **fresh production values** for `BETTER_AUTH_SECRET` and `CRON_SECRET`, and set `ATG_INGEST_URL` to your deployed Worker URL).
4. Set the **Dodo Payments webhook URL** to:
   - `https://<your-domain>/api/webhooks/dodo`
   - Subscribe to subscription lifecycle events (`subscription.active`, `subscription.renewed`, `subscription.cancelled`, etc.).
5. Add the **15-minute UTC Cron Job** in Hostinger hPanel (`*/15 * * * *`, strictly `< 255` chars, zero `%` characters):

   ```sh
   curl -fsS -X POST -H "Authorization: Bearer YOUR_CRON_SECRET" https://aitrafficgravity.com/api/cron/flush-meters
   ```

   This route runs `loadPendingMeterEvents()` against Neon `bot_rollups_15m`, aggregates multiple bot/path rows per `(orgId, siteId, bucketStart)`, and flushes idempotent `ai.edge.events` batches (max 1,000 events/batch) to Dodo Payments.

## 5. Production Smoke Test Checklist

1. Open `https://<your-domain>` and run a Free Auditor scan on a public site (`POST /api/audit`).
2. Sign up at `/login` (email/password creates a new tenant org automatically).
3. Create a site in `/dashboard/sites` and copy the one-time `atg_ing_*` token.
4. Send a test request to your Worker `/v1/ingest/batch`, wait ~5 min for the rollup cron, and verify rows appear in `/dashboard`.
5. Run a Dodo **Test Mode** checkout from `/dashboard/billing` and confirm the webhook updates `organizations.plan_tier`.
6. Once verified in Test Mode, switch `DODO_PAYMENTS_ENVIRONMENT` to `live_mode` with live keys and onboard your first 10–15 paying customers.
