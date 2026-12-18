import { SitesManager } from "@/components/sites-manager";

export default function SitesPage() {
  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Sites &amp; Ingest Keys</h1>
        <p className="mt-1 text-sm text-[var(--muted)]">
          Manage monitored domains and generate SHA-256-hashed <code>atg_ing_*</code> secrets.
        </p>
      </div>
      <SitesManager />
    </div>
  );
}
