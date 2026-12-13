import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Avatar } from "@/components/avatar";
import { DueLabel, LiveStatusBadge } from "@/components/due-label";
import { ApiRequestError } from "@/lib/api/client";
import { serverApi } from "@/lib/api/server";
import { requireSession } from "@/lib/auth/server";
import { evaluateFlags, flagAttributes } from "@/lib/flags/evaluate";
import { formatCents, formatDate } from "@/lib/format";
import { sendInvoiceAction } from "./actions";
import { GetPaid } from "./get-paid";
import { InvoiceActions } from "./invoice-actions";
import { ReminderDrafter } from "./reminder-drafter";

export const metadata: Metadata = { title: "Invoice" };

export default async function InvoicePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ checkout?: string }>;
}) {
  const [{ id }, { checkout }, session] = await Promise.all([params, searchParams, requireSession()]);
  const api = await serverApi();
  const invoice = await api.invoices.get(id).catch((err: unknown) => {
    if (err instanceof ApiRequestError && (err.status === 404 || err.status === 400)) notFound();
    throw err;
  });
  const [integrations, flags] = await Promise.all([api.integrations.get(), evaluateFlags(flagAttributes(session.user))]);

  return (
    <div className="max-w-4xl">
      <Link href="/invoices" className="text-sm text-stone-500 hover:text-stone-900">← Invoices</Link>

      {checkout === "success" ? (
        <p role="status" className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          Checkout complete. The invoice is marked paid as soon as Stripe confirms the payment.
        </p>
      ) : null}

      <header className="mt-4 mb-8 flex items-start justify-between gap-6">
        <div className="flex items-center gap-4">
          <Avatar name={invoice.client.name} color={invoice.client.avatarColor} size="lg" />
          <div>
            <div className="flex items-center gap-3">
              <h1 className="font-mono text-2xl font-semibold tracking-tight">{invoice.number}</h1>
              <LiveStatusBadge status={invoice.status} dueDate={invoice.dueDate} />
            </div>
            <p className="mt-1 text-sm text-stone-600">
              {invoice.client.name} · {invoice.client.email}
            </p>
          </div>
        </div>
        <div className="flex items-start gap-6">
          <div className="text-right">
            <p className="text-3xl font-semibold tabular-nums">{formatCents(invoice.totalCents, invoice.currency)}</p>
            <DueLabel status={invoice.status} dueDate={invoice.dueDate} />
          </div>
          <InvoiceActions
            number={invoice.number}
            canSend={invoice.status === "draft"}
            sendAction={sendInvoiceAction.bind(null, invoice.id)}
          />
        </div>
      </header>

      <div className="grid grid-cols-[1fr_20rem] gap-6">
        <section className="card self-start overflow-hidden">
          <table className="w-full text-sm">
            <thead className="border-b border-stone-200 bg-stone-50 text-left text-xs uppercase tracking-wide text-stone-500">
              <tr>
                <th className="px-4 py-2 font-medium">Description</th>
                <th className="px-4 py-2 text-right font-medium">Qty</th>
                <th className="px-4 py-2 text-right font-medium">Price</th>
                <th className="px-4 py-2 text-right font-medium">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {invoice.items.map((item) => (
                <tr key={item.id}>
                  <td className="px-4 py-3">{item.description}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{item.quantity}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatCents(item.unitPriceCents, invoice.currency)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {formatCents(item.quantity * item.unitPriceCents, invoice.currency)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-stone-200">
                <td colSpan={3} className="px-4 py-3 text-right font-medium">Total</td>
                <td className="px-4 py-3 text-right font-semibold tabular-nums">{formatCents(invoice.totalCents, invoice.currency)}</td>
              </tr>
            </tfoot>
          </table>
          {invoice.notes ? <p className="border-t border-stone-200 px-4 py-3 text-sm text-stone-600">{invoice.notes}</p> : null}
        </section>

        <aside className="space-y-4">
          <dl className="card space-y-3 p-4 text-sm">
            <Row label="Issued" value={formatDate(invoice.issueDate)} />
            <Row label="Due" value={formatDate(invoice.dueDate)} />
            {invoice.sentAt ? <Row label="Sent" value={formatDate(invoice.sentAt)} /> : null}
            {invoice.paidAt ? <Row label="Paid" value={formatDate(invoice.paidAt)} /> : null}
            <Row label="Reminders sent" value={String(invoice.remindersSent)} />
          </dl>

          {invoice.status === "draft" ? (
            <p className="card p-4 text-sm text-stone-600">
              This invoice is a draft. Open <span className="font-medium">Actions → Email to client</span> to send it to{" "}
              {invoice.client.email}.
            </p>
          ) : null}

          {invoice.status === "sent" ? <GetPaid invoiceId={invoice.id} stripeConfigured={integrations.stripe.configured} /> : null}
        </aside>
      </div>

      {invoice.status === "sent" && flags["ai-reminders"] ? (
        <ReminderDrafter invoiceId={invoice.id} clientEmail={invoice.client.email} dueDate={invoice.dueDate} llmProvider={integrations.llm.provider} />
      ) : null}
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-stone-500">{label}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}
