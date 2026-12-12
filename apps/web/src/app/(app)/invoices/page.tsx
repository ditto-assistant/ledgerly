import { InvoiceStatusFilter } from "@ledgerly/contract";
import type { Metadata } from "next";
import Link from "next/link";
import { Avatar } from "@/components/avatar";
import { DueLabel, LiveStatusBadge } from "@/components/due-label";
import { PageHeader } from "@/components/page-header";
import { serverApi } from "@/lib/api/server";
import { requireSession } from "@/lib/auth/server";
import { evaluateFlags, flagAttributes } from "@/lib/flags/evaluate";
import { formatCents, formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "Invoices" };

const TABS: { value: InvoiceStatusFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "draft", label: "Drafts" },
  { value: "sent", label: "Sent" },
  { value: "overdue", label: "Overdue" },
  { value: "paid", label: "Paid" },
];

export default async function InvoicesPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const status = InvoiceStatusFilter.catch("all").parse((await searchParams).status);
  const session = await requireSession();
  const [api, flags] = await Promise.all([serverApi(), evaluateFlags(flagAttributes(session.user))]);
  const { invoices, totals } = await api.invoices.list(status);

  return (
    <>
      <PageHeader
        title="Invoices"
        description="Everything you have billed, newest first."
        actions={
          <>
            <a href="/exports/invoices.csv" download className="btn-ghost">Export CSV</a>
            {flags["bulk-invoicing"] ? <Link href="/invoices/bulk" className="btn-secondary">Bulk invoice</Link> : null}
            <Link href="/invoices/new" className="btn-primary">New invoice</Link>
          </>
        }
      />

      <section aria-label="Totals" className="mb-8 grid grid-cols-3 gap-4">
        <Stat label="Outstanding" value={formatCents(totals.outstandingCents)} />
        <Stat label="Overdue" value={formatCents(totals.overdueCents)} tone="text-rose-700" />
        <Stat label="Paid, last 30 days" value={formatCents(totals.paidLast30DaysCents)} tone="text-emerald-700" />
      </section>

      <nav aria-label="Filter invoices" className="mb-4 flex gap-1">
        {TABS.map((t) => (
          <Link
            key={t.value}
            href={t.value === "all" ? "/invoices" : `/invoices?status=${t.value}`}
            aria-current={status === t.value ? "page" : undefined}
            className={`rounded-full px-3 py-1 text-sm ${
              status === t.value ? "bg-stone-900 text-white" : "text-stone-600 hover:bg-stone-200"
            }`}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      <div className="card overflow-hidden">
        {invoices.length === 0 ? (
          <div className="p-12 text-center">
            <p className="font-medium">No invoices here yet</p>
            <p className="mt-1 text-sm text-stone-500">Create one, or bulk-invoice from a CSV.</p>
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead className="border-b border-stone-200 bg-stone-50 text-left text-xs uppercase tracking-wide text-stone-500">
              <tr>
                <th className="px-4 py-3 font-medium">Client</th>
                <th className="px-4 py-3 font-medium">Invoice</th>
                <th className="px-4 py-3 font-medium">Issued</th>
                <th className="px-4 py-3 font-medium">Due</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 text-right font-medium">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {invoices.map((inv) => (
                <tr key={inv.id} className="hover:bg-stone-50">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <Avatar name={inv.client.name} color={inv.client.avatarColor} size="sm" />
                      <span className="font-medium">{inv.client.name}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <Link href={`/invoices/${inv.id}`} className="font-mono text-brand-700 hover:underline">
                      {inv.number}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-stone-600">{formatDate(inv.issueDate)}</td>
                  <td className="px-4 py-3"><DueLabel status={inv.status} dueDate={inv.dueDate} /></td>
                  <td className="px-4 py-3"><LiveStatusBadge status={inv.status} dueDate={inv.dueDate} /></td>
                  <td className="px-4 py-3 text-right font-medium tabular-nums">{formatCents(inv.amountDueCents, inv.currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}

function Stat({ label, value, tone = "text-stone-900" }: { label: string; value: string; tone?: string }) {
  return (
    <div className="card p-5">
      <p className="text-sm text-stone-500">{label}</p>
      <p className={`mt-1 text-2xl font-semibold tabular-nums ${tone}`}>{value}</p>
    </div>
  );
}
