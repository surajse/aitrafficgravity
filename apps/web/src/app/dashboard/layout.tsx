import { Activity, CreditCard, Globe } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

const NAV_ITEMS = [
  { href: "/dashboard", label: "Overview", icon: Activity },
  { href: "/dashboard/sites", label: "Sites & Keys", icon: Globe },
  { href: "/dashboard/billing", label: "Billing", icon: CreditCard },
];

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <aside className="w-full border-b border-[var(--border)] bg-[var(--surface)] md:w-60 md:border-b-0 md:border-r">
        <div className="flex items-center justify-between px-4 py-4 md:block">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-[var(--accent)] text-xs font-black text-zinc-950">
              G
            </span>
            <span className="text-sm font-semibold">AI Traffic Gravity</span>
          </Link>
        </div>
        <nav
          aria-label="Dashboard navigation"
          className="flex gap-1 overflow-x-auto px-3 pb-3 md:flex-col md:px-3 md:pt-2"
        >
          {NAV_ITEMS.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className="flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-[var(--muted)] transition hover:bg-[var(--surface-elevated)] hover:text-[var(--text)]"
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              {label}
            </Link>
          ))}
        </nav>
      </aside>
      <main className="min-w-0 flex-1 px-4 py-6 sm:px-8 sm:py-8">{children}</main>
    </div>
  );
}
