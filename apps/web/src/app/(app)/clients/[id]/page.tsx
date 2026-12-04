import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Avatar } from "@/components/avatar";
import { DueLabel } from "@/components/due-label";
import { ApiRequestError } from "@/lib/api/client";
import { serverApi } from "@/lib/api/server";
import { formatCents, formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "Client statement" };

export default async function ClientStatementPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const statement = await (await serverApi()).clients.statement(id).catch((err: unknown) => {
    if (err instanceof ApiRequestError && (err.status === 404 || err.status === 400)) notFound();
    throw err;
  });
  const { client } = statement;

  return (
    <div className="max-w-4xl">
      <Link href="/clients" className="text-sm text-stone-500 hover:text-stone-900">← Clients</Link>
      <header className="mt-4 mb-8 flex items-center gap-4">
        <Avatar name={client.name} color={client.avatarColor} size="lg" />
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{client.name}</h1>
          <p className="text-sm text-stone-600">
            {client.contactName ? `${client.contactName} · ` : ""}
            {client.email}
          </p>
        </div>
      </header>

      <section aria-label="Statement totals" className="mb-6 grid grid-cols-4 gap-4">
        <Stat label="Outstanding" value={formatCents(statement.outstandingCents)} />
        <Stat label="Overdue" value={formatCents(statement.overdueCents)} tone="text-rose-700" />
        <Stat label="Paid to date" value={formatCents(statement.paidCents)} tone="text-emerald-700" />
        <Stat label="Last payment" value={statement.lastPaymentAt ? formatDate(statement.lastPaymentAt) : "None yet"} />
      </section>

      <section aria-labelledby="open-invoices" className="card overflow-hidden">
        <h2 id="open-invoices" className="border-b border-stone-200 px-4 py-3 font-semibold">
          Open invoices <span className="font-normal text-stone-500">({statement.openInvoices.length} of {statement.invoiceCount})</span>
        </h2>
        {statement.openInvoices.length === 0 ? (
          <p className="p-6 text-sm text-stone-500">Nothing outstanding. Nice.</p>
        ) : (
          <ul className="divide-y divide-stone-100">
            {statement.openInvoices.map((inv) => (
              <li key={inv.id} className="flex items-center justify-between px-4 py-3 text-sm">
                <Link href={`/invoices/${inv.id}`} className="font-mono text-brand-700 hover:underline">{inv.number}</Link>
                <DueLabel status={inv.status} dueDate={inv.dueDate} />
                <span className="font-medium tabular-nums">{formatCents(inv.totalCents, inv.currency)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function Stat({ label, value, tone = "text-stone-900" }: { label: string; value: string; tone?: string }) {
  return (
    <div className="card p-4">
      <p className="text-sm text-stone-500">{label}</p>
      <p className={`mt-1 text-xl font-semibold tabular-nums ${tone}`}>{value}</p>
    </div>
  );
}
