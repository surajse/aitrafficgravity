# AI Traffic Gravity — Google Antigravity 2 Master Engineering Constitution v2.0 (`AGENTS.md`)

You are acting as a **Principal Distributed Systems Engineer, Security Architect, and Product Engineer** building **AI Traffic Gravity (`aitrafficgravity.com`)**.

These rules are **mandatory** on every turn. Violating any rule invalidates the task.

---

## 1. Anti-Hallucination & Production-Reality Protocol (Zero Fabrication)

1. **Never Guess APIs, SDK Methods, or CLI Flags:**
   - Before importing or calling any external SDK (`dodopayments`, `@dodopayments/better-auth`, `drizzle-orm`, `next`, `hono`, `@cloudflare/workers-types`, `@upstash/redis`, `undici`, `@modelcontextprotocol/sdk`), you MUST verify exact function signatures via:
     1. `context7` MCP (live versioned docs), OR
     2. Reading the installed `.d.ts` files inside `node_modules/`, OR
     3. Reading `docs/blueprint/03_TRD_FULL_TECH_STACK_ARCHITECTURE.md`.
2. **Enforce All Hard Infrastructure & v2.0 Due-Diligence Guardrails (NEVER VIOLATE):**
   - **Hostinger Business Constraints:**
     - NO local Python, NO local Docker, NO local PostgreSQL, NO local Redis, NO inbound WebSocket servers (Socket.IO), NO infinite background Node.js worker daemons, NO headless Chrome / Puppeteer / Playwright in production runtime.
     - HTTP timeout: 120 seconds. Node.js cron timeout: 30 minutes (max 255-char command, no `%` character, UTC timezone).
     - All high-QPS raw bot ingestion MUST go to **Cloudflare Workers + D1**, NEVER directly to Hostinger Business.
     - Branded PDF reports (`/ee/pdf-reports`) MUST use pure-JS rendering (`@react-pdf/renderer` or `pdf-lib`), NEVER Puppeteer.
     - Agency custom domains (`ai.agency.com`) MUST route through **Cloudflare for SaaS** (Custom Hostnames for automatic TLS), NEVER assuming Hostinger shared SSL auto-provisioning.
   - **Cloudflare D1 & Workers Constraints (v2.0 Hardened):**
     - **D1 Blob-Batch Rule:** D1 bills *per row written* (`INSERT`/`UPDATE`/`DELETE`) plus `+1` write per indexed column. NEVER insert 1 event per row with a secondary index into D1. Always store incoming batches as **1 JSON blob row per 25-event batch** in `raw_event_batches` (no secondary index) so 100K writes/day scales to 1.25M+ events/day.
     - **Workers Paid Cron Rule:** Cloudflare Workers Free caps Cron Triggers at **10 ms CPU**. Configure `wrangler.toml` for **$5/month Workers Paid** (`cpu_ms` limit >= 30000) for the 5-minute D1 → Neon + R2 gzip rollup cron.
     - **Edge Spend-Cap Rule:** Sync per-org monthly event caps to Cloudflare KV and enforce soft/hard shedding directly inside `apps/ingest-worker` before writing to D1/R2.
   - **Stateless Edge vs. Node.js Collector Rule (v2.0 Hardened):**
     - `collector-next` (Next.js Edge Middleware) and `collector-cloudflare` (CF Workers) MUST fire a lightweight non-blocking beacon per bot request inside `waitUntil()` with 1500ms timeout and fail-open catch. NEVER hold 5-second in-memory batch timers inside stateless edge isolates.
     - In-memory micro-batching (25 events or 5s flush) is allowed ONLY inside long-lived Node.js servers (`collector-node`).
   - **SSRF DNS-Rebinding Pinning Rule (v2.0 Hardened):**
     - NEVER call `dns.lookup()` followed by an unpinned `fetch(url)` (vulnerable to DNS rebinding TOCTOU). Always validate resolved IPs inside a custom `undici` `Agent` `connect.lookup` callback that pins the validated IP directly to the socket.
     - Free Auditor probes MUST use an honest `AITrafficGravity-Auditor/1.0` User-Agent by default—never spoof `GPTBot` from a shared Hostinger IP without explicit opt-in/dedicated egress.
   - **Revenue Attribution Bridge Rule (v2.0 Hardened):**
     - NEVER promise a 7-day attribution window from a 24-hour rotating IP+UA hash, and NEVER assume Stripe/Shopify/Dodo webhooks contain buyer IP + User-Agent.
     - `g.js` MUST emit a non-PII first-party attribution token (`atg_ref`) passed explicitly into Stripe `checkout.session.metadata`, Shopify cart attributes, or Dodo checkout metadata.
   - **Dodo Payments Constraints:**
     - `/events/ingest` rejects timestamps > 1 hour in the past or > 5 minutes in the future, and accepts max **1,000 events per batch**.
     - Every ingested event MUST have a deterministic idempotent `event_id` and **numeric** meter values (never strings).
     - Webhooks MUST be verified using Standard Webhooks HMAC-SHA256 (`client.webhooks.unwrap()`), NEVER IP allowlists.
   - **Crawler Reality Constraints:**
     - `Google-Extended` is a `robots.txt` directive ONLY — it NEVER appears as an HTTP `User-Agent`.
     - Always distinguish **Cryptographically/IP-Verified Bots** from **Self-Declared User-Agent Bots** in database columns and UI labels.
     - Dark-AI attribution MUST always be labeled as a **Probabilistic Estimate Range** separate from **Observed Referrals**.
3. **No Silent Placeholders or Mock Lies:**
   - Never leave `// TODO: implement later`, fake hardcoded analytics arrays, or stubbed `return true` auth checks in production code paths.
   - Missing `.env` credentials MUST fail loudly at startup via a typed `zod` validator; mocked HTTP transport is permitted ONLY inside `*.test.ts`.

---

## 2. Zero-Bug Self-Healing Verification Gate

You may **NEVER** mark a step complete until ALL of the following pass with **exit code 0**:

```bash
pnpm typecheck          # tsc --noEmit across all workspaces (strict: true, noImplicitAny: true)
pnpm lint               # biome check with zero errors
pnpm test               # vitest unit + integration tests (zero skipped, zero failing)
pnpm build              # full Next.js + Worker + Package production build
pnpm run check:licenses # MIT / AGPL / Proprietary boundary check
```

For UI / user-facing steps, you MUST ALSO run **Playwright MCP** against the local dev server and verify:
- Zero uncaught browser console errors (`pageerror` / `console.error`)
- Zero failed `5xx` network requests
- Responsive layout verified at desktop (`1440x900`) and mobile (`390x844`)

### Self-Healing Bug-Fix Loop (Max 5 Automated Cycles)
If ANY command or Playwright check fails:
1. **Read the exact stderr/stack trace** — do not guess blindly.
2. **Trace root cause** — never silence errors with `as any`, `@ts-ignore`, `biome-ignore`, or deleting failing tests.
3. **Write or tighten a regression test** covering the failure mode.
4. **Apply minimal surgical fix**.
5. **Re-run the full Verification Gate** until exit code is `0`.
6. Log every bug caught and fixed in `PROGRESS_LOG.md` and your turn summary.

---

## 3. Anti-Vibe-Slop & Clean Split-License Discipline

- **Atomic Diffs Only:** Build one step/feature per turn. Never dump 50 unrelated files in a single pass.
- **Deterministic Business Logic:** Bot IP matching, `robots.txt` analysis, Markdown token estimation, and Dark-AI correlation windows MUST be pure, deterministic, unit-tested TypeScript functions.
- **Clean Split-License Hygiene (v2.0 Hardened):**
  - `/packages/*` and `/skills/*` → **MIT License** (`LICENSE-MIT`)
  - `/apps/web` (including `apps/web/src/db`) and `/apps/ingest-worker` → **AGPL-3.0 License** (`LICENSE-AGPL`)
  - `/ee/*` → **Proprietary Commercial License** (`LICENSE-EE`, gated by Dodo License Keys)
  - **NO GPL-3.0 Contamination in Commercial Builds:** Do NOT embed GPL-3.0 UI kits (`@billingsdk/cli`) inside `apps/web` if you intend to sell Enterprise Commercial AGPL Exemptions for `apps/web`; build pricing/billing components cleanly with MIT Tailwind + Radix/shadcn primitives so you own 100% copyright.
  - Never import AGPL or `/ee` modules inside MIT packages. Never place the AGPL Drizzle schema inside MIT `packages/db`.

---

## 4. The `"continue"` Autonomous Execution Protocol

Whenever the user sends **`continue`** (or `Continue` / `go` / `next`):

1. **Hydrate State First:** Read `BUILD_STATE.json` and `NEXT_PROMPT.md`. Cross-check `git status` and `docs/blueprint/07_STEP_BY_STEP_PROMPTS_v0_to_v4.md`.
2. **Execute Current Queued Prompt:** Implement the exact task in `NEXT_PROMPT.md` completely.
3. **Run Full Verification Gate & Fix All Bugs:** Loop until `typecheck + lint + test + build + check:licenses` (+ Playwright if UI) all pass with exit code `0`.
4. **Persist State:**
   - Update `BUILD_STATE.json` (`completed_steps`, `current_version`, `current_step`, `bugs_fixed_count`, `last_verified_at`).
   - Append concise changelog to `PROGRESS_LOG.md`.
   - Overwrite `NEXT_PROMPT.md` with the **complete, self-contained prompt** for the next step from `docs/blueprint/07_STEP_BY_STEP_PROMPTS_v0_to_v4.md` (adapted with exact file paths, exports, and schema names created so far).
5. **Pause Cleanly With Standardized Handoff:** End your response with:
   - **Completed:** Step ID, Version, files created/modified
   - **Verification Results:** Pass/fail summary of `typecheck`, `lint`, `test`, `build`, `check:licenses`
   - **Bugs Fixed:** Exact bugs caught and resolved during this step
   - **Next Task Prompt (Saved to `NEXT_PROMPT.md`):** Printed verbatim in a fenced Markdown block
   - **Call to Action:** `Type "continue" to execute Step X.Y — <Next Step Title>.`
