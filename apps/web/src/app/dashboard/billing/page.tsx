import { BillingPanel } from "@/components/billing-panel";

export default function BillingPage() {
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Plans &amp; Usage Billing</h1>
        <p className="mt-1 text-sm text-[var(--muted)]">
          Upgrade your workspace or manage metered edge event overages via Dodo Payments.
        </p>
      </div>
      <BillingPanel />
    </div>
  );
}
