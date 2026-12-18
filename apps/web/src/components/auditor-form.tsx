"use client";

import type { AuditReport } from "@aitrafficgravity/shared";
import { GRAVITY_RUBRIC_MAX } from "@aitrafficgravity/shared";
import { ArrowRight, CheckCircle2, Loader2, ShieldAlert } from "lucide-react";
import Link from "next/link";
import type { FormEvent } from "react";
import { useState } from "react";

interface AuditApiSuccess {
  id: string;
  cached: boolean;
  report: AuditReport;
}

const DIMENSIONS: Array<{ key: keyof AuditReport["score_breakdown"]; label: string }> = [
  { key: "bot_policy_clarity", label: "Bot Policy Clarity" },
  { key: "non_js_crawlability", label: "Non-JS Crawlability" },
  { key: "token_efficiency", label: "Token Efficiency" },
  { key: "structured_semantic_markup", label: "Structured Markup" },
  { key: "agent_actionability", label: "Agent Actionability" },
];

export function AuditorForm() {
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AuditApiSuccess | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = url.trim();
    if (!trimmed) {
      setError("Enter a public URL (for example: https://example.com).");
      return;
    }

    setLoading(true);
    setError(null);
    setResult(null);

    try {
      const response = await fetch("/api/audit", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url: trimmed }),
      });
      const data = (await response.json()) as Partial<AuditApiSuccess> & { error?: string };
      if (!response.ok || !data.report || !data.id) {
        setError(data.error ?? "Audit could not be completed. Please try again.");
        return;
      }
      setResult({ id: data.id, cached: Boolean(data.cached), report: data.report });
    } catch {
      setError("Network error while reaching the auditor API.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="w-full">
      <form
        onSubmit={handleSubmit}
        className="flex flex-col gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2 sm:flex-row"
      >
        <label htmlFor="audit-url-input" className="sr-only">
          Website URL to audit
        </label>
        <input
          id="audit-url-input"
          type="text"
          inputMode="url"
          autoComplete="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://your-site.com"
          className="flex-1 rounded-lg bg-transparent px-4 py-3 text-base text-[var(--text)] placeholder:text-[var(--muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
        />
        <button
          type="submit"
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-6 py-3 text-sm font-semibold text-zinc-950 transition hover:bg-[var(--accent-strong)] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              Auditing...
            </>
          ) : (
            <>
              Run Free Audit
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </>
          )}
        </button>
      </form>

      {error ? (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200"
        >
          <ShieldAlert
            className="mt-0.5 h-4 w-4 shrink-0 text-[var(--danger)]"
            aria-hidden="true"
          />
          <span>{error}</span>
        </div>
      ) : null}

      {result ? (
        <div className="mt-6 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 text-left">
          <div className="flex flex-col gap-4 border-b border-[var(--border)] pb-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-[var(--accent)]">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                {result.cached ? "Cached Report (10m TTL)" : "Live Audit Complete"}
              </div>
              <p className="mt-1 break-all text-sm text-[var(--muted)]">{result.report.url}</p>
            </div>
            <div className="flex items-baseline gap-1">
              <span className="text-4xl font-bold tabular-nums text-[var(--text)]">
                {result.report.score}
              </span>
              <span className="text-sm text-[var(--muted)]">/ 100</span>
            </div>
          </div>

          <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {DIMENSIONS.map(({ key, label }) => {
              const value = result.report.score_breakdown[key];
              const max = GRAVITY_RUBRIC_MAX[key];
              const pct = Math.round((value / max) * 100);
              return (
                <div
                  key={key}
                  className="rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] p-3"
                >
                  <div className="text-xs text-[var(--muted)]">{label}</div>
                  <div className="mt-1 text-lg font-semibold tabular-nums">
                    {value}
                    <span className="text-xs font-normal text-[var(--muted)]">/{max}</span>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                    <div
                      className="h-full rounded-full bg-[var(--accent)]"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-[var(--muted)]">
              Probed honestly with {result.report.auditor_user_agent}.
            </span>
            <Link
              href={`/audit/${result.id}`}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--accent)] hover:underline"
            >
              Open shareable report
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      ) : null}
    </div>
  );
}
