import { TelemetryDashboard } from "@/components/telemetry-dashboard";

export default function DashboardPage() {
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Bot Telemetry Overview</h1>
        <p className="mt-1 text-sm text-[var(--muted)]">
          Verified vs. self-declared AI crawler traffic aggregated from 15-minute rollups.
        </p>
      </div>
      <TelemetryDashboard />
    </div>
  );
}
