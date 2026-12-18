"use client";

import { Check, Copy, Plus, Trash2 } from "lucide-react";
import type { FormEvent } from "react";
import { useState } from "react";
import useSWR from "swr";

import type { PublicSiteView } from "@/lib/sites-handlers";

const fetcher = async <T,>(url: string): Promise<T> => {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Request failed (${res.status})`);
  }
  return (await res.json()) as T;
};

export function SitesManager() {
  const { data, error, mutate } = useSWR<{ sites: PublicSiteView[] }>("/api/sites", fetcher);
  const [domain, setDomain] = useState("");
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [newSecret, setNewSecret] = useState<{ domain: string; secret: string } | null>(null);
  const [copied, setCopied] = useState(false);

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreating(true);
    setFormError(null);
    setNewSecret(null);

    try {
      const res = await fetch("/api/sites", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ domain }),
      });
      const json = (await res.json()) as {
        site?: PublicSiteView;
        ingest_secret_once?: string;
        error?: string;
      };
      if (!res.ok || !json.site || !json.ingest_secret_once) {
        setFormError(json.error ?? "Could not add site.");
        return;
      }
      setNewSecret({ domain: json.site.domain, secret: json.ingest_secret_once });
      setDomain("");
      await mutate();
    } catch {
      setFormError("Network error while creating site.");
    } finally {
      setCreating(false);
    }
  }

  async function handleDelete(siteId: string) {
    await fetch(`/api/sites/${encodeURIComponent(siteId)}`, { method: "DELETE" });
    await mutate();
  }

  async function copySecret() {
    if (!newSecret) return;
    await navigator.clipboard.writeText(newSecret.secret);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleCreate}
        className="flex flex-col gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:flex-row"
      >
        <label htmlFor="new-site-domain" className="sr-only">
          Domain name
        </label>
        <input
          id="new-site-domain"
          type="text"
          value={domain}
          onChange={(e) => setDomain(e.target.value)}
          placeholder="example.com"
          required
          className="flex-1 rounded-lg border border-[var(--border)] bg-zinc-950 px-3 py-2 text-sm focus:border-[var(--accent)] focus:outline-none"
        />
        <button
          type="submit"
          disabled={creating}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-[var(--accent-strong)] disabled:opacity-60"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add Site
        </button>
      </form>

      {formError ? (
        <div
          role="alert"
          className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-200"
        >
          {formError}
        </div>
      ) : null}

      {newSecret ? (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-5">
          <p className="text-sm font-semibold text-amber-100">
            Save your ingest secret for {newSecret.domain} now
          </p>
          <p className="mt-1 text-xs text-amber-200/90">
            Only its SHA-256 hash is stored. This plaintext <code>atg_ing_*</code> key will not be
            shown again.
          </p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
            <code className="flex-1 overflow-x-auto rounded-lg bg-zinc-950 px-3 py-2 text-xs text-zinc-100">
              {newSecret.secret}
            </code>
            <button
              type="button"
              onClick={copySecret}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] px-3 py-2 text-xs font-medium"
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-[var(--success)]" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copied ? "Copied" : "Copy key"}
            </button>
          </div>
        </div>
      ) : null}

      {error ? (
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 text-sm text-[var(--muted)]">
          Sign in to manage sites and ingest keys.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--surface)]">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--border)] text-xs text-[var(--muted)]">
                <th className="px-4 py-3">Domain</th>
                <th className="px-4 py-3">Public Token</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {(data?.sites ?? []).length === 0 ? (
                <tr>
                  <td colSpan={3} className="px-4 py-6 text-center text-sm text-[var(--muted)]">
                    No sites added yet.
                  </td>
                </tr>
              ) : (
                (data?.sites ?? []).map((site) => (
                  <tr key={site.id} className="border-b border-[var(--border)]/60">
                    <td className="px-4 py-3 font-medium">{site.domain}</td>
                    <td className="px-4 py-3 font-mono text-xs text-[var(--muted)]">
                      {site.publicToken}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleDelete(site.id)}
                        className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] px-2.5 py-1 text-xs text-[var(--danger)] hover:bg-red-500/10"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Delete
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
