# The `"continue"` Autonomous Prompt-Chaining Engine v6.0 (C-Suite 600-QA Edition) (Google Antigravity 2)

This workflow lets you build **AI Traffic Gravity** step-by-step, prompt-by-prompt, feature-by-feature, and version-by-version—starting with the **12-Step Validation-First Fast Track** (`v0.1 → v1.5-revenue`) before expanding into Track B (`v6.0 (C-Suite 600-QA Edition) → v6.0 (C-Suite 600-QA Edition)`).

---

## 1. How the `"continue"` State Machine Works

```text
[Paste Master Boot Prompt ONCE]
              │
              ▼
   Antigravity 2 Reads:
   1. AGENTS.md (v6.0 (C-Suite 600-QA Edition) Hardened Constitution + 6 Production Guardrails)
   2. BUILD_STATE.json (Track A / Track B, Version, Step)
   3. NEXT_PROMPT.md (Exact Queued Atomic Task)
              │
              ▼
   Executes Step X.Y Completely
              │
              ▼
   Runs Mandatory Verification Gate:
   pnpm typecheck && pnpm lint && pnpm test && pnpm build && pnpm run check:licenses (+ Playwright if UI)
              │
        ┌─────┴─────┐
        │   FAIL?   │──► Self-Healing Loop (Max 5 Cycles):
        └─────┬─────┘    Read stderr → Isolate root cause → Add test → Fix → Re-run
              │ PASS (Exit Code 0)
              ▼
   Persists State to Disk:
   - Updates BUILD_STATE.json
   - Appends verified summary to PROGRESS_LOG.md
   - Overwrites NEXT_PROMPT.md with the next atomic prompt adapted to exact file paths
              │
              ▼
   Pauses & Displays:
   ✅ Completed Summary + Verification Logs
   🐛 Bugs Caught & Fixed
   📋 NEXT TASK PROMPT (verbatim block)
   👉 Type "continue" to execute Step X.(Y+1)
```

---

## 2. One-Time Master Boot Prompt (Copy-Paste Into Google Antigravity 2 ONCE)

```markdown
You are my Principal Systems Architect and Autonomous Full-Stack Builder in Google Antigravity 2.
We are building **AI Traffic Gravity (`aitrafficgravity.com`)** — an Open-Source Agentic Web Telemetry, Dark-AI Attribution, and Monetization Control Plane (Hardened Blueprint v6.0 (C-Suite 600-QA Edition)).

### Mandatory Startup Protocol
1. Read these workspace files completely before writing any code:
   - `AGENTS.md` (your non-negotiable v6.0 (C-Suite 600-QA Edition) engineering constitution — pay strict attention to D1 JSON blob-batching, stateless Edge `waitUntil()` vs Node micro-batching, Undici IP-pinned SSRF protection, `atg_ref` checkout metadata revenue join, MIT-clean billing UI with zero GPL-3.0 in `apps/web`, $5/mo Workers Paid Cron, and Cloudflare for SaaS + pure-JS PDF)
   - `docs/blueprint/02_PRD_AI_TRAFFIC_GRAVITY.md`
   - `docs/blueprint/03_TRD_FULL_TECH_STACK_ARCHITECTURE.md`
   - `docs/blueprint/04_MVP_90_DAY_EXECUTION_SPEC.md`
   - `docs/blueprint/07_STEP_BY_STEP_PROMPTS_v0_to_v4.md`
   - `BUILD_STATE.json`
   - `NEXT_PROMPT.md`
2. Verify which MCP servers are connected (`context7`, `github`, `cloudflare`, `neon`, `playwright`, `sequential-thinking`). Never hallucinate any SDK method, API payload, or CLI flag — verify via `context7` MCP or `node_modules/*.d.ts`.
3. Obey the **Zero-Bug Verification Gate**: never mark any step complete until `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`, and `pnpm run check:licenses` (plus Playwright MCP checks for UI steps) all pass with exit code `0`. Fix every bug automatically before pausing.

### The `"continue"` Contract
- On THIS turn: Confirm you have ingested all v6.0 (C-Suite 600-QA Edition) blueprint files, list the active MCP servers you detect, confirm `BUILD_STATE.json` is at `Step 0.1` on `track: "validation-first-12"`, and display `NEXT_PROMPT.md` verbatim — then pause and wait for me to type `continue`.
- On EVERY subsequent turn when I type **`continue`** (or `next` / `go`):
  1. Immediately execute the exact task in `NEXT_PROMPT.md`.
  2. Fix all TypeScript, lint, runtime, security, license, and test bugs during execution until the Verification Gate passes with exit code `0`.
  3. Update `BUILD_STATE.json`, append to `PROGRESS_LOG.md`, and overwrite `NEXT_PROMPT.md` with the next atomic prompt from `docs/blueprint/07_STEP_BY_STEP_PROMPTS_v0_to_v4.md` (updated with exact file paths/types created so far).
  4. Pause cleanly with: (a) Completed Summary, (b) Verification Command Results, (c) Bugs Caught & Fixed, (d) the verbatim **Next Task Prompt**, and (e) `Type "continue" to execute Step X.Y — <Title>.`

Acknowledge the protocol and show Step 0.1 ready to execute.
```

---

## 3. Control Commands You Can Type Anytime

| Command | Action |
| :--- | :--- |
| `continue` | Executes `NEXT_PROMPT.md`, fixes all bugs, verifies build, queues next step. |
| `audit-bugs` | Runs full security + IDOR + Undici SSRF + license boundary + typecheck + Playwright sweep and fixes issues before advancing. |
| `status` | Prints current Track, Version, Phase, completed steps, remaining steps, and total bugs fixed from `BUILD_STATE.json`. |
| `deploy-check` | Verifies Hostinger Business compatibility (no banned deps/Puppeteer, cron <255 chars, zero `%`, env validation) and Cloudflare Paid `wrangler.toml` bindings. |
| `unlock-track-b` | Switches `BUILD_STATE.json` from Track A (12-Step MVP) into Track B (Phases 3–5 Scale Roadmap) after validating first paying customers. |
| `resume` | In a brand-new chat: *"Read `AGENTS.md`, `BUILD_STATE.json`, `PROGRESS_LOG.md`, and `NEXT_PROMPT.md`, then execute `NEXT_PROMPT.md`."* |
