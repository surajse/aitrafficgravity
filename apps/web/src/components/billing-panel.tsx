"use client";

import { PLAN_LIMITS } from "@aitrafficgravity/shared";
import { Check, ExternalLink, Loader2 } from "lucide-react";
import { useState } from "react";

type PaidPlan = "starter" | "pro" | "agency";

const PLAN_CARDS: Array<{
  tier: PaidPlan;
  tagline: string;
  features: string[];
  highlighted?: boolean;
}> = [
  {
    tier: "starter",
    tagline: "For indie SaaS & Next.js teams shipping live AI telemetry.",
    features: [
      "3 monitored sites",
      "500K edge events / mo ($10/M overage)",
      "1-year rollup retention",
      "atg_ref revenue attribution sync",
      "150 citation probe credits / mo",
    ],
  },
  {
    tier: "pro",
    tagline: "For growing products optimizing Agent Twin & Markdown ROI.",
    highlighted: true,
    features: [
      "10 monitored sites",
      "2M edge events / mo ($10/M overage)",
      "1-year rollup retention",
      "Agent Twin + Anti-Cloaking parity monitor",
      "500 citation probe credits / mo",
    ],
  },
  {
    tier: "agency",
    tagline: "For SEO/GEO agencies managing multi-client white-label reporting.",
    features: [
      "10 client domains (+$25/mo per extra)",
      "5M edge events / mo ($10/M overage)",
      "Custom domain via Cloudflare for SaaS",
      "Pure-JS branded PDF executive reports",
      "Unlimited client view seats",
    ],
  },
];

export function BillingPanel() {
  const [annual, setAnnual] = useState(false);
  const [busyPlan, setBusyPlan] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function startCheckout(plan: PaidPlan) {
    setBusyPlan(plan);
    setError(null);
    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ plan }),
      });
      const data = (await res.json()) as { checkoutUrl?: string; error?: string };
      if (!res.ok || !data.checkoutUrl) {
        setError(data.error ?? "Unable to start Dodo Payments checkout.");
        return;
      }
      window.location.href = data.checkoutUrl;
    } catch {
      setError("Network error while reaching billing API.");
    } finally {
      setBusyPlan(null);
    }
  }

  async function openPortal() {
    setBusyPlan("portal");
    setError(null);
    try {
      const res = await fetch("/api/billing/portal", { method: "POST" });
      const data = (await res.json()) as { link?: string; error?: string };
      if (!res.ok || !data.link) {
        setError(data.error ?? "Unable to open Customer Portal.");
        return;
      }
      window.location.href = data.link;
    } catch {
      setError("Network error while opening Customer Portal.");
    } finally {
      setBusyPlan(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
        <div>
          <p className="text-sm font-semibold">Billing Cycle &amp; Subscription Management</p>
          <p className="mt-1 text-xs text-[var(--muted)]">
            Merchant of Record powered by Dodo Payments · Zero GPL-3.0 UI kits.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex rounded-lg border border-[var(--border)] bg-zinc-950 p-1 text-xs">
            <button
              type="button"
              onClick={() => setAnnual(false)}
              className={`rounded-md px-3 py-1.5 font-medium transition ${
                !annual ? "bg-[var(--accent)] text-zinc-950" : "text-[var(--muted)]"
              }`}
            >
              Monthly
            </button>
            <button
              type="button"
              onClick={() => setAnnual(true)}
              className={`rounded-md px-3 py-1.5 font-medium transition ${
                annual ? "bg-[var(--accent)] text-zinc-950" : "text-[var(--muted)]"
              }`}
            >
              Annual (Save ~17%)
            </button>
          </div>

          <button
            type="button"
            onClick={openPortal}
            disabled={busyPlan !== null}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] px-3.5 py-2 text-xs font-medium transition hover:border-[var(--accent)] disabled:opacity-60"
          >
            Manage Subscription
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {error ? (
        <div
          role="alert"
          className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200"
        >
          {error}
        </div>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-3">
        {PLAN_CARDS.map(({ tier, tagline, features, highlighted }) => {
          const limits = PLAN_LIMITS[tier];
          const displayPrice = annual
            ? (limits.price_annual_monthly_usd ?? limits.price_monthly_usd)
            : limits.price_monthly_usd;

          return (
            <div
              key={tier}
              className={`flex flex-col rounded-xl border p-6 ${
                highlighted
                  ? "border-[var(--accent)] bg-[var(--surface-elevated)]"
                  : "border-[var(--border)] bg-[var(--surface)]"
              }`}
            >
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold">{limits.label}</h2>
                {highlighted ? (
                  <span className="rounded-full bg-[var(--accent)]/15 px-2.5 py-0.5 text-xs font-medium text-[var(--accent)]">
                    Popular
                  </span>
                ) : null}
              </div>
              <p className="mt-1 text-xs text-[var(--muted)]">{tagline}</p>

              <div className="mt-5 flex items-baseline gap-1">
                <span className="text-4xl font-bold tabular-nums">${displayPrice}</span>
                <span className="text-sm text-[var(--muted)]">/ mo</span>
              </div>
              <p className="mt-1 text-xs text-[var(--muted)]">
                {annual ? "Billed annually" : "Billed monthly"} · Edge spend-cap multiplier:{" "}
                {limits.event_spend_cap_multiplier}×
              </p>

              <ul className="mt-6 flex-1 space-y-2.5 text-sm">
                {features.map((feat) => (
                  <li key={feat} className="flex items-start gap-2">
                    <Check
                      className="mt-0.5 h-4 w-4 shrink-0 text-[var(--success)]"
                      aria-hidden="true"
                    />
                    <span className="text-zinc-200">{feat}</span>
                  </li>
                ))}
              </ul>

              <button
                type="button"
                onClick={() => startCheckout(tier)}
                disabled={busyPlan !== null}
                className={`mt-6 inline-flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold transition disabled:opacity-60 ${
                  highlighted
                    ? "bg-[var(--accent)] text-zinc-950 hover:bg-[var(--accent-strong)]"
                    : "border border-[var(--border)] bg-zinc-900 text-[var(--text)] hover:border-[var(--accent)]"
                }`}
              >
                {busyPlan === tier ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : null}
                Upgrade to {limits.label}
              </button>
            </div>
          );
        })}
      </div>

      <p className="text-xs text-[var(--muted)]">
        Community tier remains free (1 site, 50K events/mo, 30-day retention). Enterprise /
        Self-Hosted annual ACH/SEPA licensing ($799–$1,999/mo) includes a commercial AGPL exemption
        and Dodo License Key.
      </p>
    </div>
  );
}
