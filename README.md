# AI Traffic Gravity (`aitrafficgravity.com`) — Master Build Blueprint v6.0 (C-Suite 600-QA Edition) (Hardened & Due-Diligence Verified)

> **Category:** Open-Source Agentic Web Telemetry, Dark-AI Attribution & Monetization Control Plane  
> **Tagline:** *"The PostHog + Cloudflare of the Agentic Web"*  
> **License Architecture:** Split-License Monorepo (`MIT` Edge Collectors & Agent Skills | `AGPL-3.0` Core Control Plane | Proprietary `/ee` Enterprise & White-Label)  
> **Payment Rail:** Dodo Payments (Merchant of Record — Subscriptions, Usage Meters, Auto Top-Up Credits, License Keys)  
> **Target IDE / Agent:** Google Antigravity 2 (also compatible with Claude Code & Cursor)  
> **Execution Mode:** Validation-First 12-Step Fast Track (Days 1–21 → First $1K MRR) + Full 36-Step Scale Roadmap (`v0.1 → v6.0 (C-Suite 600-QA Edition)`)

---

## 🛡️ What Was Hardened in Blueprint v6.0 (C-Suite 600-QA Edition)

This v6.0 (C-Suite 600-QA Edition) kit patches six production-breaking engineering and licensing flaws caught during technical due diligence:
1. **D1 4× Write Amplification Fixed:** Replaced 1-row-per-event + secondary index (`25K events/day` cap) with **1 JSON blob row per 25-event batch** (`raw_event_batches`, zero secondary index) — scaling D1 capacity by **50×**.
2. **Stateless Edge vs. Node.js Collectors Split:** Next.js Edge Middleware and Cloudflare Workers flush per bot hit via `waitUntil()` (no lost events from frozen isolate timers); 25-event / 5s in-memory micro-batching is restricted strictly to long-lived Node.js servers (`collector-node`).
3. **Working Revenue Attribution Bridge (`atg_ref`):** Added an explicit non-PII first-party attribution token (`atg_ref`) passed into Stripe `checkout.session.metadata`, Shopify cart attributes, and Dodo checkout metadata so 7-day checkout attribution actually matches webhooks.
4. **Clean Commercial Dual-Licensing:** Removed GPL-3.0 `@billingsdk/cli` from Enterprise-licensed `apps/web` builds (use MIT Tailwind/Radix billing UI so you retain 100% copyright for AGPL exemptions) and locked Drizzle schema inside `apps/web/src/db` (never MIT `packages/db`).
5. **Undici IP-Pinned SSRF Shield & Workers Paid Cron ($5/mo):** Closed DNS-rebinding TOCTOU via a custom `undici` `Agent` `lookup` hook and budgeted `$5/mo` Cloudflare Workers Paid so 5-minute rollups never hit the 10ms Free Cron CPU cap.
6. **Hostinger White-Label SSL & Pure-JS PDF:** Routed agency custom domains (`ai.agency.com`) through **Cloudflare for SaaS** (100 free custom hostnames) and mandated pure-JS PDFs (`@react-pdf/renderer` / `pdf-lib`, zero Puppeteer/Chromium on Hostinger Business).

---

## 📦 What Is Inside This Blueprint `.zip`

| File | Purpose |
| :--- | :--- |
| `AGENTS.md` & `docs/blueprint/00_ANTIGRAVITY_MASTER_RULES.md` | Non-negotiable engineering constitution for Google Antigravity 2: Anti-Hallucination rules, all 6 v6.0 (C-Suite 600-QA Edition) production guardrails, Zero-Bug Self-Healing Loop, Anti-Slop Diff Guard, and the `"continue"` protocol. |
| `docs/blueprint/01_600_CSUITE_ATRANGI_PSYCHOLOGICAL_LOGICAL_DEBATE.md` | All **500** contrarian, psychological, logical, systems-engineering, monetization, and *atrangi* founder Q&As — updated with v6.0 (C-Suite 600-QA Edition) verified architectural verdicts. |
| `docs/blueprint/02_PRD_AI_TRAFFIC_GRAVITY.md` | Hardened PRD: 4-Layer product design, non-Cloudflare ICP focus, `atg_ref` revenue bridge, 6 Dodo Payments MRR engines, realistic unit economics, edge spend caps, and India Tax/GST/LUT guardrails. |
| `docs/blueprint/03_TRD_FULL_TECH_STACK_ARCHITECTURE.md` | Hardened TRD: Hybrid Hostinger Business + Cloudflare Workers Paid/D1 Blob-Batch/R2/KV + Neon Postgres + Upstash Redis + Undici SSRF pin + Cloudflare for SaaS + pure-JS PDF + Ed25519 + x402. |
| `docs/blueprint/04_MVP_90_DAY_EXECUTION_SPEC.md` | Validation-First **12-Step Fast Track** (Days 1–21 → First $1K MRR), deterministic 0–100 Gravity Score rubric, strict cut-list, and Definition of Done. |
| `docs/blueprint/05_MCP_PROVIDERS_AND_TOOLING_GUIDE.md` | Exact Tier-1/2/3 MCP servers for Google Antigravity 2, anti-hallucination workflow, and least-privilege token rules. |
| `docs/blueprint/06_CONTINUE_AUTONOMOUS_ENGINE.md` | How the `"continue"` state machine works across context windows, plus the **one-time Master Boot Prompt**. |
| `docs/blueprint/07_STEP_BY_STEP_PROMPTS_v0_to_v4.md` | Complete build sequence: **Track A (12-Step Validation Fast Track)** + **Track B (Phases 3–5 Scale Roadmap, v6.0 (C-Suite 600-QA Edition) → v6.0 (C-Suite 600-QA Edition))** with exact files, verification commands, and bug-fix gates. |
| `BUILD_STATE.json` | Machine-readable progress tracker initialized at `v0.1 / Step 0.1` (`track: "validation-first-12"`). |
| `NEXT_PROMPT.md` | Always holds the single next prompt to execute when you type `continue`. |
| `mcp_config.template.json` | Ready-to-edit MCP configuration template for Google Antigravity 2. |

---

## 🚀 3-Minute Quickstart in Google Antigravity 2

1. **Extract this `.zip`** into your project workspace root (`aitrafficgravity/`) so `AGENTS.md`, `BUILD_STATE.json`, `NEXT_PROMPT.md`, and `docs/blueprint/` sit in place.
2. **Connect Tier-1 MCP Servers** using `mcp_config.template.json` (`context7`, `github`, `cloudflare`, `neon`, `playwright`, `sequential-thinking`). Never commit real API keys to Git.
3. **Paste the Master Boot Prompt** from `docs/blueprint/06_CONTINUE_AUTONOMOUS_ENGINE.md` into Google Antigravity 2 **once**.
4. **Type `continue`** whenever the agent pauses. Each turn executes one atomic step, runs `typecheck + lint + test + build`, fixes every bug automatically, updates `BUILD_STATE.json` + `NEXT_PROMPT.md`, and prints the next prompt.
