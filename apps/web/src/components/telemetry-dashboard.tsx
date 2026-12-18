"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import useSWR from "swr";

import type { PublicSiteView } from "@/lib/sites-handlers";
import type { TelemetrySummary } from "@/lib/telemetry-handlers";

const fetcher = async <T,>(url: string): Promise<T> => {
  const res = await fetch(url);
  if (!res.ok) {
    const err = new Error(`Request failed (${res.status})`) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return (await res.json()) as T;
};

const CATEGORY_LABELS: Record<string, string> = {
  training_crawler: "Training Crawlers",
  search_rag_indexer: "Search / RAG Indexers",
  user_action_fetcher: "User-Action Fetchers",
  undeclared_scraper: "Undeclared Scrapers",
};

export function TelemetryDashboard() {
  const [range, setRange] = useState<"24h" | "7d">("24h");
  const [selectedSiteId, setSelectedSiteId] = useState<string>("");

  const { data: sitesData, error: sitesError } = useSWR<{ sites: PublicSiteView[] }>(
    "/api/sites",
    fetcher,
  );

  useEffect(() => {
    if (!selectedSiteId && sitesData?.sites[0]?.id) {
      setSelectedSiteId(sitesData.sites[0].id);
    }
  }, [selectedSiteId, sitesData]);

  // 10s SWR polling (NO WebSockets / Socket.IO on Hostinger Business).
  const { data: telemetry, isLoading } = useSWR<TelemetrySummary>(
    selectedSiteId
      ? `/api/telemetry?siteId=${encodeURIComponent(selectedSiteId)}&range=${range}`
      : null,
    fetcher,
    { refreshInterval: 10_000 },
  );

  if (sitesError) {
    const status = (sitesError as { status?: number }).status;
    return (
      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-8 text-center">
        <h2 className="text-lg font-semibold">
          {status === 401 ? "Sign in to view telemetry" : "Workspace data unavailable"}
        </h2>
        <p className="mt-2 text-sm text-[var(--muted)]">
          {status === 401
            ? "Authenticate with Better Auth to access your tenant-scoped bot rollups."
            : "Ensure Neon Postgres and Better Auth environment variables are configured."}
        </p>
        <Link
          href="/login"
          className="mt-5 inline-flex rounded-lg bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-zinc-950"
        >
          Go to Sign In
        </Link>
      </div>
    );
  }

  const sitesList = sitesData?.sites ?? [];

  if (sitesData && sitesList.length === 0) {
    return (
      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-8">
        <h2 className="text-lg font-semibold">No sites connected yet</h2>
        <p className="mt-2 text-sm text-[var(--muted)]">
          Create your first site to generate a one-time <code>atg_ing_*</code> ingest key and wire
          the MIT Next.js or Node.js collector.
        </p>
        <Link
          href="/dashboard/sites"
          className="mt-5 inline-flex rounded-lg bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-zinc-950"
        >
          Add Your First Site
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <label htmlFor="site-select" className="text-xs font-medium text-[var(--muted)]">
            Site
          </label>
          <select
            id="site-select"
            value={selectedSiteId}
            onChange={(e) => setSelectedSiteId(e.target.value)}
            className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-sm focus:border-[var(--accent)] focus:outline-none"
          >
            {sitesList.map((site) => (
              <option key={site.id} value={site.id}>
                {site.domain}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          {(["24h", "7d"] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRange(r)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                range === r
                  ? "bg-[var(--accent)] text-zinc-950"
                  : "border border-[var(--border)] text-[var(--muted)] hover:text-[var(--text)]"
              }`}
            >
              {r}
            </button>
          ))}
          <span className="ml-2 text-xs text-[var(--muted)]">Polling 10s</span>
        </div>
      </div>

      {isLoading || !telemetry ? (
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-8 text-sm text-[var(--muted)]">
          Loading live bot rollups...
        </div>
      ) : telemetry.totalRequests === 0 ? (
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6">
          <h3 className="text-base font-semibold">Waiting for first verified bot hit</h3>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Install <code>@aitrafficgravity/collector-next</code> or{" "}
            <code>@aitrafficgravity/collector-node</code>. Rollups appear here within 5 minutes of
            ingestion.
          </p>
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
              <div className="text-xs text-[var(--muted)]">Total Bot Requests</div>
              <div className="mt-1 text-3xl font-bold tabular-nums">
                {telemetry.totalRequests.toLocaleString()}
              </div>
            </div>
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
              <div className="text-xs text-[var(--muted)]">Verified (Crypto + IP)</div>
              <div className="mt-1 text-3xl font-bold tabular-nums text-[var(--success)]">
                {telemetry.verifiedRequests.toLocaleString()}
              </div>
              <div className="mt-1 text-xs text-[var(--muted)]">
                {telemetry.verifiedCryptoRequests} crypto · {telemetry.verifiedIpRequests} IP
              </div>
            </div>
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
              <div className="text-xs text-[var(--muted)]">Self-Declared Unverified</div>
              <div className="mt-1 text-3xl font-bold tabular-nums text-[var(--warning)]">
                {telemetry.unverifiedRequests.toLocaleString()}
              </div>
            </div>
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
              <div className="text-xs text-[var(--muted)]">robots.txt Violations</div>
              <div className="mt-1 text-3xl font-bold tabular-nums text-[var(--danger)]">
                {telemetry.robotsViolations.toLocaleString()}
              </div>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6">
              <h3 className="text-sm font-semibold">Bot Category Breakdown</h3>
              <div className="mt-4 space-y-3">
                {Object.entries(telemetry.categoryBreakdown).map(([cat, count]) => {
                  const pct =
                    telemetry.totalRequests > 0
                      ? Math.round((count / telemetry.totalRequests) * 100)
                      : 0;
                  return (
                    <div key={cat}>
                      <div className="flex justify-between text-xs">
                        <span className="text-[var(--muted)]">{CATEGORY_LABELS[cat] ?? cat}</span>
                        <span className="tabular-nums">
                          {count.toLocaleString()} ({pct}%)
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                        <div
                          className="h-full rounded-full bg-[var(--accent)]"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6">
              <h3 className="text-sm font-semibold">Top Crawled Path Groups</h3>
              <ul className="mt-4 divide-y divide-[var(--border)] text-sm">
                {telemetry.topPathGroups.map((entry) => (
                  <li key={entry.pathGroup} className="flex justify-between py-2">
                    <code className="text-xs text-zinc-200">{entry.pathGroup}</code>
                    <span className="tabular-nums text-[var(--muted)]">
                      {entry.requests.toLocaleString()}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
