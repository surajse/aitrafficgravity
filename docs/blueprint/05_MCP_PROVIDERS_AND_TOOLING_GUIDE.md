# MCP Providers & Tooling Guide v6.0 (C-Suite 600-QA Edition) (Full Tech Stack — Including Official Hostinger MCP)

Connecting the right **Model Context Protocol (MCP)** servers turns Google Antigravity 2 into a **zero-hallucination, live-verifying full-stack engineer** across Frontend UI/UX, SEO, Edge/Backend, Database, Hostinger Deployment, and Dodo Payments.

> **Critical Context-Window Rule:** Never enable all 14 MCPs simultaneously — too many tool schemas bloat agent context and degrade reasoning. Keep **5–6 MCPs active per phase** using the swap schedule below.

---

## 1. Phase-Swapping Schedule (Keep Only 5–6 Active at Once)

| Build Phase | Active MCPs (5–6 Max) | Exact Purpose |
| :--- | :--- | :--- |
| **Steps 0.1–2.1 (Core, Edge & UI)** | `context7`, `shadcn`, `github`, `cloudflare`, `neon`, `playwright` | Zero-hallucination docs, MIT UI components, D1/Workers/Neon live checks, browser visual QA. |
| **Steps 2.2–2.4 (Auditor, Deploy & Dodo)** | `context7`, `playwright`, `cloudflare`, `hostinger`, `upstash`, `fetch` (+ **Dodo Agent Skills** & terminal `npx lighthouse`) | Live Hostinger Node.js deploy + DNS/SSL, Redis rate-limit check, SEO Core Web Vitals, Dodo billing/webhooks. |
| **Track B & Post-Launch** | Swap in `stripe-test` (`rk_test_*`), `sentry`, and optional `firecrawl` | `atg_ref` Stripe revenue webhook QA, live production stack-trace triage, Agent Twin parity QA. |

---

## 2. Complete MCP Provider Directory (All Layers)

| Stack Layer | MCP Provider | Package / Remote URL | Exact Role in `aitrafficgravity.com` |
| :--- | :--- | :--- | :--- |
| **Anti-Hallucination** | **Context7 MCP** (Upstash) | `@upstash/context7-mcp` | Live version-exact docs for Next.js 15/16, Drizzle ORM, Hono, Better Auth, Tailwind, `undici`, and Dodo SDK. |
| **Frontend UI / UX** | **shadcn/ui MCP** | `npx -y shadcn@latest mcp` | Pulls clean **MIT Tailwind + Radix** dashboard, table, and billing components into `apps/web` (zero GPL-3.0 conflicts). |
| **Frontend QA & E2E** | **Playwright MCP** | `@playwright/mcp@latest` | Launches real Chromium on `localhost:3000` for desktop (`1440×900`) & mobile (`390×844`) visual + console error QA. |
| **SEO & Auditor QA** | **Fetch MCP** *(+ `npx lighthouse`)* | `@modelcontextprotocol/server-fetch` | Live-probes `robots.txt`, `sitemap.xml`, JSON-LD, `Content-Signal`, and `Accept: text/markdown` headers. |
| **Edge & Workers** | **Cloudflare MCP** | `@cloudflare/mcp-server-cloudflare` | Inspects Workers Paid, D1 (`raw_event_batches`), R2 buckets, KV spend-caps, and Cloudflare for SaaS. |
| **Database** | **Neon MCP** | `@neondatabase/mcp-server-neon` | Copy-on-write Postgres branching per feature, Drizzle migration verification, and `EXPLAIN ANALYZE`. |
| **Rate Limit & Cache** | **Upstash MCP** | `@upstash/mcp-server` | Inspects Redis rate-limit keys (`5 audits/IP/hr`) and cache hit-rates on `/api/audit`. |
| **Hosting, DNS & SSL** | **Hostinger MCP** (Official) | `https://mcp.hostinger.com` *(or `@hostinger/mcp` scoped binaries)* | Manages Hostinger Business Node.js GitHub auto-deploy, `aitrafficgravity.com` DNS, SSL, `audit-hosting`, and later KVM VPS. |
| **Billing (MoR)** | **Dodo Agent Skills + Terraform** | `@dodopayments/opencode-plugin` + Dodo Terraform Provider | Exact `dodopayments` & `@dodopayments/better-auth` Standard Webhooks HMAC, `/events/ingest` meters, Credits, License Keys. |
| **Revenue Sync QA** | **Stripe MCP** *(Test Mode)* | `@stripe/mcp` (`rk_test_*`) | Verifies `checkout.session.completed` webhook payloads & `atg_ref` metadata in Track B. |
| **Git & Debugging** | **GitHub + Sequential Thinking** | `@modelcontextprotocol/server-github` + `@modelcontextprotocol/server-sequential-thinking` | Manages PRs/CI on `aitrafficgravity/gravity` + structured root-cause debugging for Ed25519 & SSRF. |
| **Production Triage** | **Sentry MCP** *(post-launch)* | `@sentry/mcp-server` | Fetches live production stack traces from Hostinger Next.js & Cloudflare Workers for automated regression tests. |
| **Optional (Track B)** | **Firecrawl MCP** / **Figma MCP** | `firecrawl-mcp` / Official Figma MCP | Benchmarks HTML-to-Markdown parity or imports Figma design tokens if used. |

---

## 3. Security & Least-Privilege Token Rules

1. **Never commit `mcp_config.json` or `.env` to Git.** Only `mcp_config.template.json` and `.env.example` belong in Git.
2. **Hostinger MCP Safety:** Prefer the hosted OAuth endpoint (`https://mcp.hostinger.com`) or scoped local binaries (`hostinger-hosting-mcp`, `hostinger-dns-mcp`, `hostinger-domains-mcp`). Always run read-only `audit-hosting` first and manually approve any destructive call.
3. **Dev / Staging / Test Keys Only During Build:** Neon `dev` branch key, Cloudflare staging token, Dodo `test_mode` key, Stripe `rk_test_*` read-only key. Paste live production secrets manually in Hostinger hPanel and Cloudflare Dashboard.
