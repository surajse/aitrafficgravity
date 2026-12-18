import { Activity, BadgeDollarSign, FileCode2, ShieldCheck } from "lucide-react";

import { AuditorForm } from "@/components/auditor-form";
import { InstallTabs } from "@/components/install-tabs";

const LAYERS = [
  {
    icon: Activity,
    title: "1. See Every AI Crawler",
    body: "Distinguish cryptographically/IP-verified bots from self-declared spoofed User-Agents at the edge with zero impact on human latency.",
  },
  {
    icon: BadgeDollarSign,
    title: "2. Attribute Dark-AI Revenue",
    body: "Join first-party non-PII atg_ref checkout tokens into Stripe, Shopify, and Dodo webhooks — keeping observed referrals separate from Dark-AI estimates.",
  },
  {
    icon: FileCode2,
    title: "3. Serve Clean Markdown",
    body: "Negotiate Accept: text/markdown, JSON-LD, and Content-Signal headers while catching empty SPA shells that blind non-JS crawlers.",
  },
  {
    icon: ShieldCheck,
    title: "4. Govern & Monetize",
    body: "Per-route bot policies synced to edge KV, spend-cap shedding before runaway scraper bills, and clean split-license governance.",
  },
];

export default function HomePage() {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-[var(--border)] bg-[var(--bg)]/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--accent)] text-sm font-black text-zinc-950">
              G
            </span>
            <span className="text-sm font-semibold tracking-tight sm:text-base">
              AI Traffic Gravity
            </span>
          </div>
          <nav className="flex items-center gap-4 text-xs font-medium text-[var(--muted)] sm:text-sm">
            <a href="#install" className="transition hover:text-[var(--text)]">
              MIT Collectors
            </a>
            <a href="#layers" className="transition hover:text-[var(--text)]">
              Architecture
            </a>
            <a href="/login" className="transition hover:text-[var(--text)]">
              Sign in
            </a>
            <a
              href="https://github.com/aitrafficgravity/gravity"
              className="rounded-md border border-[var(--border)] px-3 py-1.5 text-[var(--text)] transition hover:border-[var(--accent)]"
            >
              GitHub
            </a>
          </nav>
        </div>
      </header>

      <main className="flex-1">
        <section className="mx-auto max-w-4xl px-4 pb-16 pt-16 text-center sm:px-6 sm:pt-24">
          <p className="inline-flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1 text-xs font-medium text-[var(--accent)]">
            Open-Source · MIT Edge Collectors · Zero Login Required
          </p>
          <h1 className="mt-6 text-4xl font-bold tracking-tight sm:text-6xl">
            See every AI bot hitting your site.
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-base text-[var(--muted)] sm:text-lg">
            Client-side analytics miss GPTBot, ClaudeBot, and PerplexityBot completely. Run an
            instant, SSRF-hardened AI readiness audit — no signup, no spoofed User-Agents.
          </p>

          <div className="mt-10">
            <AuditorForm />
          </div>

          <p className="mx-auto mt-4 max-w-2xl text-xs text-[var(--muted)]">
            Probes honestly with <code className="text-zinc-300">AITrafficGravity-Auditor/1.0</code>{" "}
            and IP-pinned SSRF protection. Note:{" "}
            <code className="text-zinc-300">Google-Extended</code> is a{" "}
            <code className="text-zinc-300">robots.txt</code> directive only and never appears as an
            HTTP User-Agent.
          </p>
        </section>

        <section
          id="install"
          className="mx-auto max-w-4xl border-t border-[var(--border)] px-4 py-16 sm:px-6"
        >
          <div className="mb-6">
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
              Ship MIT telemetry in 2 minutes
            </h2>
            <p className="mt-2 text-sm text-[var(--muted)] sm:text-base">
              Built for Vercel/Next.js and Node.js origins without Cloudflare proxy lock-in. Edge
              collectors fire non-blocking <code className="text-zinc-300">waitUntil()</code>{" "}
              beacons; Node.js servers micro-batch 25 events / 5s.
            </p>
          </div>
          <InstallTabs />
        </section>

        <section
          id="layers"
          className="mx-auto max-w-6xl border-t border-[var(--border)] px-4 py-16 sm:px-6"
        >
          <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
            Four progressive layers of the Agentic Web
          </h2>
          <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {LAYERS.map(({ icon: Icon, title, body }) => (
              <div
                key={title}
                className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5"
              >
                <Icon className="h-5 w-5 text-[var(--accent)]" aria-hidden="true" />
                <h3 className="mt-4 text-base font-semibold">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">{body}</p>
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-[var(--border)] bg-[var(--surface)]">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-8 text-xs text-[var(--muted)] sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>
            AI Traffic Gravity (aitrafficgravity.com) · Split-License Monorepo: MIT collectors &amp;
            skills · AGPL-3.0 control plane · Proprietary /ee.
          </p>
          <p>Zero GPL-3.0 billing kits · Zero visitor IP PII stored.</p>
        </div>
      </footer>
    </div>
  );
}
