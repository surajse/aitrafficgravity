import type { AuditReport } from "@aitrafficgravity/shared";
import { GRAVITY_RUBRIC_MAX } from "@aitrafficgravity/shared";
import { AlertTriangle, ArrowLeft, CheckCircle2, XCircle } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { getAuditById } from "@/lib/audit-service";

export const dynamic = "force-dynamic";

const DIMENSIONS: Array<{ key: keyof AuditReport["score_breakdown"]; label: string }> = [
  { key: "bot_policy_clarity", label: "Bot Policy Clarity" },
  { key: "non_js_crawlability", label: "Non-JS Crawlability" },
  { key: "token_efficiency", label: "Token Efficiency" },
  { key: "structured_semantic_markup", label: "Structured Semantic Markup" },
  { key: "agent_actionability", label: "Agent Actionability" },
];

export default async function AuditReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  let record: Awaited<ReturnType<typeof getAuditById>> = null;
  try {
    record = await getAuditById(id);
  } catch {
    notFound();
  }

  if (!record) {
    notFound();
  }

  const { report } = record;
  const savingsPct = Math.round(report.tokens.savings_ratio * 100);

  return (
    <div className="mx-auto min-h-screen max-w-5xl px-4 py-12 sm:px-6">
      <Link
        href="/"
        className="inline-flex items-center gap-1.5 text-sm text-[var(--muted)] transition hover:text-[var(--text)]"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Run another audit
      </Link>

      <div className="mt-6 flex flex-col gap-6 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-[var(--accent)]">
            Gravity Readiness Report
          </p>
          <h1 className="mt-1 break-all text-xl font-bold sm:text-2xl">{report.url}</h1>
          <p className="mt-1 text-xs text-[var(--muted)]">
            Audited {new Date(report.audited_at).toUTCString()} · UA: {report.auditor_user_agent}
          </p>
        </div>
        <div className="flex items-baseline gap-1">
          <span className="text-5xl font-bold tabular-nums">{report.score}</span>
          <span className="text-sm text-[var(--muted)]">/ 100</span>
        </div>
      </div>

      {report.crawlability.is_spa_shell ? (
        <div className="mt-6 flex items-start gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-100">
          <AlertTriangle
            className="mt-0.5 h-5 w-5 shrink-0 text-[var(--warning)]"
            aria-hidden="true"
          />
          <div>
            <p className="font-semibold">SPA Blindness Detected</p>
            <p className="mt-1 text-amber-200/90">
              Non-JS AI crawlers only see {report.crawlability.visible_text_chars} visible text
              characters before JavaScript executes. Enable SSR or static prerendering.
            </p>
          </div>
        </div>
      ) : null}

      <section className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {DIMENSIONS.map(({ key, label }) => {
          const value = report.score_breakdown[key];
          const max = GRAVITY_RUBRIC_MAX[key];
          const pct = Math.round((value / max) * 100);
          return (
            <div
              key={key}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4"
            >
              <div className="text-xs text-[var(--muted)]">{label}</div>
              <div className="mt-1 text-2xl font-bold tabular-nums">
                {value}
                <span className="text-xs font-normal text-[var(--muted)]">/{max}</span>
              </div>
              <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-zinc-800">
                <div
                  className="h-full rounded-full bg-[var(--accent)]"
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          );
        })}
      </section>

      <section className="mt-8 grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6">
          <h2 className="text-base font-semibold">robots.txt AI Bot Matrix</h2>
          <p className="mt-1 text-xs text-[var(--muted)]">{report.robots.google_extended_note}</p>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--border)] text-xs text-[var(--muted)]">
                  <th className="py-2 pr-4">Bot / Directive</th>
                  <th className="py-2 pr-4">Policy</th>
                  <th className="py-2">Type</th>
                </tr>
              </thead>
              <tbody>
                {report.robots.bots.map((bot) => (
                  <tr key={bot.bot} className="border-b border-[var(--border)]/60">
                    <td className="py-2.5 pr-4 font-mono text-xs">{bot.bot}</td>
                    <td className="py-2.5 pr-4">
                      {bot.allowed ? (
                        <span className="inline-flex items-center gap-1 text-xs text-[var(--success)]">
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Allowed
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs text-[var(--danger)]">
                          <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                          Disallowed
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 text-xs text-[var(--muted)]">
                      {bot.policy_only ? "robots.txt only" : "Crawler UA"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6">
          <h2 className="text-base font-semibold">Markdown &amp; Semantic Signals</h2>
          <dl className="mt-4 grid grid-cols-2 gap-4 text-sm">
            <div className="rounded-lg bg-[var(--surface-elevated)] p-3">
              <dt className="text-xs text-[var(--muted)]">Est. HTML Tokens</dt>
              <dd className="mt-1 text-lg font-semibold tabular-nums">
                {report.tokens.estimated_html_tokens.toLocaleString()}
              </dd>
            </div>
            <div className="rounded-lg bg-[var(--surface-elevated)] p-3">
              <dt className="text-xs text-[var(--muted)]">Est. Markdown Tokens</dt>
              <dd className="mt-1 text-lg font-semibold tabular-nums">
                {report.tokens.estimated_markdown_tokens.toLocaleString()}
              </dd>
            </div>
            <div className="rounded-lg bg-[var(--surface-elevated)] p-3">
              <dt className="text-xs text-[var(--muted)]">Token Savings</dt>
              <dd className="mt-1 text-lg font-semibold tabular-nums text-[var(--accent)]">
                {savingsPct}%
              </dd>
            </div>
            <div className="rounded-lg bg-[var(--surface-elevated)] p-3">
              <dt className="text-xs text-[var(--muted)]">Accept: text/markdown</dt>
              <dd className="mt-1 text-lg font-semibold">
                {report.tokens.supports_markdown_negotiation ? "Supported" : "Missing"}
              </dd>
            </div>
          </dl>

          <div className="mt-4 grid grid-cols-2 gap-2 text-xs">
            {[
              ["JSON-LD Schema", report.semantic_markup.has_json_ld],
              ["Canonical URL", report.semantic_markup.has_canonical],
              ["OpenGraph Meta", report.semantic_markup.has_open_graph],
              ["llms.txt", report.semantic_markup.has_llms_txt],
              ["/.well-known/mcp", report.agent_actionability.has_mcp_manifest],
              ["WebMCP Markers", report.agent_actionability.has_webmcp_markers],
            ].map(([label, ok]) => (
              <div
                key={String(label)}
                className="flex items-center justify-between rounded-md border border-[var(--border)] px-3 py-2"
              >
                <span className="text-[var(--muted)]">{label}</span>
                {ok ? (
                  <CheckCircle2 className="h-4 w-4 text-[var(--success)]" aria-hidden="true" />
                ) : (
                  <XCircle className="h-4 w-4 text-zinc-600" aria-hidden="true" />
                )}
              </div>
            ))}
          </div>
        </div>
      </section>

      {report.recommendations.length > 0 ? (
        <section className="mt-8 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6">
          <h2 className="text-base font-semibold">Recommended Actions</h2>
          <ul className="mt-4 space-y-2 text-sm text-zinc-200">
            {report.recommendations.map((rec) => (
              <li key={rec} className="flex items-start gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]" />
                <span>{rec}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
