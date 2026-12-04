import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { RevenueChart } from "@/components/revenue-chart";
import { BetaBadge } from "@/components/status-badge";
import { serverApi } from "@/lib/api/server";
import { requireSession } from "@/lib/auth/server";
import { evaluateFlags, flagAttributes } from "@/lib/flags/evaluate";
import { formatCents, formatMonth } from "@/lib/format";

export const metadata: Metadata = { title: "Revenue" };

export default async function RevenuePage() {
  const session = await requireSession();
  const flags = await evaluateFlags(flagAttributes(session.user));
  if (!flags["revenue-dashboard"]) {
    return (
      <div className="card max-w-xl p-8">
        <div className="flex items-center gap-2">
          <h1 className="text-lg font-semibold">Revenue dashboard</h1>
          <BetaBadge />
        </div>
        <p className="mt-2 text-sm text-stone-600">This dashboard is in a private beta and is not enabled for your account yet.</p>
      </div>
    );
  }

  const report = await (await serverApi()).reports.revenue(6);
  const invoiced = report.months.reduce((s, m) => s + m.invoicedCents, 0);
  const paid = report.months.reduce((s, m) => s + m.paidCents, 0);
  const current = report.months.at(-1);

  return (
    <>
      <PageHeader
        title={<span className="flex items-center gap-2">Revenue <BetaBadge /></span>}
        description="Invoiced and collected, by month, for the last six months."
      />
      <section aria-label="Summary" className="mb-6 grid grid-cols-3 gap-4">
        <div className="card p-5">
          <p className="text-sm text-stone-500">Invoiced, 6 months</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">{formatCents(invoiced)}</p>
        </div>
        <div className="card p-5">
          <p className="text-sm text-stone-500">Collected, 6 months</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-emerald-700">{formatCents(paid)}</p>
        </div>
        <div className="card p-5">
          <p className="text-sm text-stone-500">Collected in {current ? formatMonth(current.month) : "this month"}</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">{formatCents(current?.paidCents ?? 0)}</p>
        </div>
      </section>
      <div className="card p-6">
        <RevenueChart months={report.months} />
      </div>
    </>
  );
}
