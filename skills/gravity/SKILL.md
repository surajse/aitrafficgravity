---
name: gravity
description: Audit websites for AI crawler readiness, install MIT edge/server bot telemetry collectors (`@aitrafficgravity/collector-next` or `@aitrafficgravity/collector-node`), verify `robots.txt` policies (including `Google-Extended` as policy-only), and enforce strict SSRF, PII, and split-license hygiene.
---

# AI Traffic Gravity — Agent Skill (`npx skills add aitrafficgravity/gravity`)

Use this MIT-licensed skill whenever a developer wants to audit AI bot visibility, instrument a Next.js or Node.js app with AI Traffic Gravity telemetry, or fix crawlability/token-efficiency issues.

## 1. Non-Negotiable Architecture & Safety Rules

1. **Stateless Edge vs. Long-Lived Node.js Split:**
   - **Next.js Edge Middleware / Cloudflare Workers:** Always use `@aitrafficgravity/collector-next` (fires a single non-blocking `event.waitUntil()` beacon per bot request, `1500ms` timeout, strict fail-open). **NEVER** add 5-second `setInterval` batch timers inside stateless edge isolates.
   - **Express / Fastify / Hono on Node.js:** Use `@aitrafficgravity/collector-node` (25-event / 5-second micro-batching with `timer.unref()` and graceful `SIGTERM` flush).
2. **Crawler Reality (`Google-Extended`):**
   - `Google-Extended` is a `robots.txt` directive **only** — it never appears as an HTTP `User-Agent`. Always separate search/RAG indexers (`OAI-SearchBot`, `PerplexityBot`, `Googlebot`) from training crawlers (`GPTBot`, `ClaudeBot`, `Google-Extended`).
3. **Secret & PII Hygiene:**
   - Store `ATG_INGEST_KEY` (`atg_ing_*`) exclusively in server-side environment variables — never commit keys or expose them to browser bundles (`NEXT_PUBLIC_*`).
   - Never persist raw visitor IP addresses in telemetry payloads.
4. **Split-License & Zero GPL-3.0 Contamination:**
   - Keep `/packages/*` and `/skills/*` MIT-clean (never import from `apps/*` or `ee/*`).
   - Never install GPL-3.0 billing kits (e.g., `@billingsdk/*`) inside commercial/dual-licensed apps.
5. **SSRF Protection:**
   - Any outbound URL audit probe MUST use IP-pinned `undici` lookup validation (`@aitrafficgravity/auditor-core`), blocking private/loopback/link-local/metadata CIDRs and using the honest `AITrafficGravity-Auditor/1.0` User-Agent.

## 2. Standard Integration Workflow

1. **Audit the site** using the `audit_domain` MCP tool (or the free ungated auditor at `https://aitrafficgravity.com`).
2. **Inspect the Gravity Readiness Score (0–100):**
   - Bot Policy Clarity (25 pts) · Non-JS Crawlability (25 pts) · Token Efficiency (20 pts) · Structured Semantic Markup (20 pts) · Agent Actionability (10 pts).
3. **Fix SPA Blindness first** if the page renders an empty `<div id="root"></div>` with `< 150` visible text chars.
4. **Generate & install collector middleware** using `generate_collector_middleware` (`next`, `node`, or `hono`).
5. **Verify `robots.txt`** using `check_robots_policy` to ensure search/RAG bots are not accidentally blanket-blocked alongside training crawlers.
6. **Estimate Markdown savings** using `estimate_markdown_savings` before adding `Accept: text/markdown` negotiation.
