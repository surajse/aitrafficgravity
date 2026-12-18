# Product Requirements Document (PRD) — AI Traffic Gravity v2.0 (`aitrafficgravity.com`)

**Document Status:** Production Blueprint v2.0 (Due-Diligence Hardened)  
**Domain:** `https://aitrafficgravity.com`  
**GitHub Organization / Repo:** `aitrafficgravity/gravity` (Split-License Monorepo)  
**Primary Billing Rail:** Dodo Payments (Merchant of Record)  
**Target Launch Infrastructure:** Hostinger Business (Control Plane) + Cloudflare Workers Paid ($5/mo for 30s Cron CPU & 50M D1 writes) + D1 Blob-Batch + R2 + KV + Neon Serverless Postgres + Upstash Redis

---

## 1. Executive Vision & Problem Statement

### 1.1 The Architectural Shift
Web traffic has bifurcated into human browsing and autonomous agent retrieval:
- **~60% of HTML requests** across global networks are automated bots and AI crawlers (`GPTBot`, `OAI-SearchBot`, `ClaudeBot`, `Claude-User`, `PerplexityBot`, `Googlebot`).
- **Organic click erosion:** Google AI Overviews reduce outbound clicks by 38%–58% on affected queries, while brands cited inside AI answers retain **>2x the clicks** of uncited peers.
- **Extreme crawl-to-refer asymmetry:** AI platforms consume 53:1 to 179:1 pages per human referral sent back, while 15%–39% of crawler activity ignores or leaks past `robots.txt`.
- **Total analytics blindness:** Client-side scripts (GA4, Plausible, Fathom) miss non-JavaScript AI crawlers completely, and unattributed clicks from ChatGPT, Gemini mobile apps, and Claude disappear into `Direct` traffic ("Dark-AI Traffic").

### 1.2 Product Thesis & Primary Wedge
**AI Traffic Gravity** is the **Open-Source Agentic Web Telemetry, Dark-AI Attribution, and Monetization Control Plane**.
- **Phase 1 Wedge (Non-Cloudflare Origins First):** Target **Vercel/Next.js SaaS teams, Node.js apps, Shopify stores, and WordPress agencies**—where Cloudflare's built-in proxy telemetry is absent—to win uncontested edge adoption before expanding into multi-cloud enterprises.
- **Four Progressive Layers:**
  1. **See** every verified AI crawler and user-action agent hitting your origin.
  2. **Attribute** explicit referrals and probabilistic Dark-AI visits directly to Stripe, Shopify, and Dodo revenue via an explicit non-PII `atg_ref` checkout metadata handoff.
  3. **Serve** clean, cloud-agnostic Markdown + JSON-LD + `Content-Signal` + WebMCP interfaces with anti-cloaking semantic parity checks.
  4. **Monetize & Govern** bot access per-route via programmable policies and **HTTP 402 / x402** USDC micropayments.

### 1.3 Explicit Non-Goals
- **NO Public SaaS Bidding / Promotional Leaderboard.**
- **NO Standalone `llms.txt` SaaS** (keep only as a minor informational check inside the free auditor).
- **NO Unlimited Prompt-Polling GEO Wrapper** (protects ~88%–90% gross margin; optional citation probes exist strictly as credit-metered auto-top-up add-ons).
- **NO Consulting / Custom Freelance Retainers Inside Dodo Payments** (prohibited by Dodo's Merchant Acceptance Policy).

---

## 2. Target Customer Personas (ICPs)

| Priority | Persona | Primary Pain Point | Entry Wedge | Target Plan |
| :---: | :--- | :--- | :--- | :--- |
| **P0 (Days 1–30)** | **Next.js / Node.js SaaS Founder (Non-Cloudflare)** | Zero server-side AI bot visibility on Vercel/Node; displaced by Profound's enterprise-only pivot | Free Auditor + MIT Next.js/Node Collector + Agent Skill | Starter ($49/mo) → Pro ($99/mo) |
| **P1 (Days 31–60)** | **SEO / GEO / Digital Agency Owner** | 62% lack centralized AI visibility dashboard; Profound charges $399/client workspace | Branded PDF Pitch Audit + White-Label (`ai.agency.com` via CF for SaaS) | **Agency White-Label ($299/mo + $25/extra)** |
| **P1 (Days 31–60)** | **Growth / E-Commerce Head** | Cannot tie ChatGPT/Perplexity/Dark-AI visits to Stripe/Shopify checkouts | `g.js` + `atg_ref` Checkout Metadata Revenue Sync | Pro ($99/mo) + Metered Overages |
| **P2 (Post-$10K MRR)** | **Regulated Enterprise / Publisher CTO** | Needs self-hosted Docker, commercial AGPL exemption, SSO/SAML, HTTP 402 monetization | Self-Hosted Docker + Dodo License Key | **Enterprise ($799–$1,999/mo Annual ACH/SEPA)** |

---

## 3. Four-Layer Progressive Product Specification

### Layer 1: Edge Bot Telemetry + Free Ungated Auditor (Track A: Days 1–21)
- **Ungated Free Auditor (`aitrafficgravity.com`):** Zero login wall, <15s runtime, Undici IP-pinned SSRF guard, Upstash Redis rate limit (5/IP/hr), 10-min Neon cache. Uses honest `AITrafficGravity-Auditor/1.0` User-Agent (never spoofs `GPTBot` from Hostinger's shared IP). Outputs deterministic 0–100 **Gravity Readiness Score**, 5-bot `robots.txt` analysis (with `Google-Extended` policy-only note), SPA blindness check, HTML-to-Markdown token savings, and stack-specific MIT install snippet.
- **MIT Edge & Server Collectors:**
  - `@aitrafficgravity/collector-next` (Next.js Edge Middleware: single non-blocking `waitUntil()` beacon per bot request, <1ms overhead, fail-open).
  - `@aitrafficgravity/collector-node` (Express/Hono/Fastify: 25-event / 5s in-memory micro-batching for long-lived Node servers).
  - `@aitrafficgravity/collector-cloudflare` (Cloudflare Workers `ctx.waitUntil()` beacon, added in Track B).
  - `aitrafficgravity-wp` (WordPress PHP plugin, added only when agency demand triggers).
- **Open Verified Bot Registry (`@aitrafficgravity/bot-registry`):** 3-tier verification (`verified_crypto` Ed25519 RFC 9421, `verified_ip` official CIDRs, `self_declared_unverified` UA-only) across 4 categories (`training_crawler`, `search_rag_indexer`, `user_action_fetcher`, `undeclared_scraper`).

### Layer 2: Dark-AI Attribution & Revenue Engine (Days 22–60)
- **Cookieless-First Client Script (`g.js`, <1.5 KB gzipped):** Captures explicit AI referrals (`chatgpt.com`, `perplexity.ai`, `claude.ai`, `gemini.google.com`, `copilot.microsoft.com`, `meta.ai`) and generates a non-PII first-party attribution token (`atg_ref`, stored in URL/sessionStorage or optional 7-day first-party cookie for 7-day checkout windows).
- **Explicit Checkout Metadata Revenue Bridge:** Merchants pass `atg_ref` into Stripe `checkout.session.metadata.atg_ref`, Shopify cart attributes (`_atg_ref`), or Dodo checkout metadata so webhook receivers match checkouts accurately (avoiding impossible IP+UA webhook joins).
- **Probabilistic Dark-AI Correlation Engine:** Matches `user_action_fetcher` spikes against unattributed `Direct` hits within Δt ∈ [2s, 180s], subtracting 14-day rolling Direct Z-score baseline. Displays **Observed Referrals** and **Estimated Dark-AI Range** in strictly separate UI panels.

### Layer 3: Agent Twin, Agency White-Label & Self-Hosted Commercial (Days 61–90)
- **Cloud-Agnostic Agent Twin Middleware:** Serves `Accept: text/markdown` + JSON-LD + `Content-Signal` + `Vary: Accept` with an automated **Anti-Cloaking Semantic Parity Monitor** (≥98% parity threshold).
- **Proprietary `/ee` Agency White-Label:** Custom domains (`ai.agency.com`) provisioned via **Cloudflare for SaaS** (100 free custom hostnames with auto-TLS), custom branding, unlimited client view seats, and pure-JS branded PDF Executive & Pitch Audits (`@react-pdf/renderer` / `pdf-lib`).
- **Self-Hosted Commercial License Keys:** Validated via Dodo's public API with 7-day signed offline grace cache.

### Layer 4: Programmable Bot Policy & HTTP 402 / x402 Gate (Frozen Until $10K+ MRR / Enterprise Pull)
- Per-route, per-bot KV policies (`allow_free`, `serve_markdown`, `throttle`, `block`, `require_x402`) + x402 USDC micropayment gate (`packages/x402-gate`) + ClickHouse OLAP + SAML SSO.

---

## 4. Monetization, Margin & India Compliance Guardrails

| Tier | Price (Monthly / Annual) | Dodo Product Configuration | Included Limits | Modeled Gross Margin |
| :--- | :--- | :--- | :--- | :--- |
| **Community (Free)** | $0 (No card) | Free Cloud or Self-Hosted AGPL | 1 site, 50K edge events/mo, 30-day retention | Loss leader (<$0.05/user) |
| **Starter (Cloud)** | **$49/mo** ($39/mo annual) | Usage-Based + Meter + Credit Entitlement | 3 sites, 500K edge events/mo ($10/M overage), 1-yr retention, Revenue sync, 150 credits/mo | **~88.5%** (incl. $5/mo CF Workers Paid) |
| **Pro (Cloud)** | **$99/mo** ($83/mo annual) | Usage-Based + Auto Top-Up Credits | 10 sites, 2M edge events/mo ($10/M overage), Agent Twin + Anti-Cloaking, 500 credits/mo, Slack alerts | **~89.8%** |
| **Agency White-Label** | **$299/mo** ($249/mo annual) | Usage-Based + Per-Domain Add-Ons ($25/extra) | 10 client domains, 5M edge events/mo, CF for SaaS custom domain, pure-JS branded PDFs | **~88.7%** |
| **Enterprise / Self-Hosted** | **$799–$1,999/mo** (Annual ACH/SEPA) | Subscription License Key + One-Time Annual ACH/SEPA | Commercial AGPL exemption (100% MIT/first-party UI, zero GPL), SSO/SAML, SOC 2 logs | **~93%–95%** |

- **Edge Spend-Cap Protection:** Sync `included_events_monthly * event_spend_cap_multiplier` to Cloudflare KV so `ingest-worker` sheds excess traffic at the edge during scraper storms before burning D1/R2 writes.
- **Dodo Payments Cash-Flow Rules:** Minimum $49/mo floor (beating 6.0% + $0.40 intl recurring fee); Annual ACH/SEPA (1.5% capped at $15/€15) for Agency/Enterprise; raise payout threshold to $1,000+ once MRR > $2,000; Recovery Suite ON Day 1.
- **India Tax Year 2026–27 Rules:** Start as Dodo Individual (KYC + PAN + Bank); verify FIRA/e-FIRC on payout #1; register GST + file annual LUT before ₹20 lakh turnover (~$21,505 ARR at ₹93/USD); do NOT claim Section 58 (formerly 44ADA) 50% presumptive tax on SaaS/license revenue.

---

## 5. Realistic Revenue & Validation Milestones

- **North Star Metric:** Weekly Active Sites Sending Verified Bot Events (WASVBE).
- **Day 21 (Track A Complete):** 10 design-partner Next.js/Node sites sending live bot hits; first 5–10 paying Starter/Pro customers.
- **Day 60:** **$1,000–$2,000 MRR** (15–25 paying accounts + initial `atg_ref` revenue proof).
- **Day 90:** **$2,500–$5,000 MRR baseline** (stretch **$10,000 MRR** if HN 5,000-domain benchmark post + 50-agency manual outbound convert early).
