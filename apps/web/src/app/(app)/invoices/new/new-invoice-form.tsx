"use client";
import type { Client } from "@ledgerly/contract";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useNow } from "@/components/use-now";
import { browserApi } from "@/lib/api/browser";
import { addDaysIso, todayIso } from "@/lib/dates";
import { formatCents, parseAmountToCents } from "@/lib/format";

type Line = { key: number; description: string; quantity: string; unitPrice: string };

const TERMS = [
  { days: 7, label: "Net 7" },
  { days: 14, label: "Net 14" },
  { days: 30, label: "Net 30" },
  { days: 45, label: "Net 45" },
];

let nextKey = 1;
const blankLine = (): Line => ({ key: nextKey++, description: "", quantity: "1", unitPrice: "" });

export function NewInvoiceForm({ clients }: { clients: Client[] }) {
  const router = useRouter();
  const today = todayIso(useNow());
  const [clientId, setClientId] = useState(clients[0]?.id ?? "");
  const [terms, setTerms] = useState(30);
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<Line[]>(() => [blankLine()]);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<"draft" | "send" | null>(null);

  const dueDate = addDaysIso(today, terms);
  const parsed = lines.map((l) => ({
    description: l.description.trim(),
    quantity: Number.parseInt(l.quantity, 10),
    unitPriceCents: parseAmountToCents(l.unitPrice),
  }));
  const valid = parsed.every((p) => p.description && p.quantity > 0 && p.unitPriceCents !== null);
  const total = parsed.reduce((s, p) => s + (p.quantity > 0 ? p.quantity : 0) * (p.unitPriceCents ?? 0), 0);

  const update = (key: number, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  async function submit(send: boolean) {
    if (!valid) {
      setError("Each line needs a description, a quantity and a price.");
      return;
    }
    setPending(send ? "send" : "draft");
    setError(null);
    try {
      const invoice = await browserApi.invoices.create({
        clientId,
        dueDate,
        notes: notes.trim() || undefined,
        send,
        items: parsed.map((p) => ({ description: p.description, quantity: p.quantity, unitPriceCents: p.unitPriceCents ?? 0 })),
      });
      router.push(`/invoices/${invoice.id}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create the invoice");
      setPending(null);
    }
  }

  return (
    <form className="card max-w-3xl space-y-6 p-6" onSubmit={(e) => e.preventDefault()}>
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="label" htmlFor="client">Client</label>
          <select id="client" className="input" value={clientId} onChange={(e) => setClientId(e.target.value)}>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="terms">Payment terms</label>
          <select id="terms" className="input" value={terms} onChange={(e) => setTerms(Number(e.target.value))}>
            {TERMS.map((t) => (
              <option key={t.days} value={t.days}>{t.label}</option>
            ))}
          </select>
          <p className="mt-1 text-xs text-stone-500" suppressHydrationWarning>Due {dueDate}</p>
        </div>
      </div>

      <fieldset>
        <legend className="label">Line items</legend>
        <div className="space-y-2">
          {lines.map((line, i) => (
            <div key={line.key} className="grid grid-cols-[1fr_5rem_8rem_2rem] gap-2">
              <input
                aria-label={`Description ${i + 1}`}
                className="input"
                placeholder="What did you do?"
                value={line.description}
                onChange={(e) => update(line.key, { description: e.target.value })}
              />
              <input
                aria-label={`Quantity ${i + 1}`}
                className="input"
                inputMode="numeric"
                value={line.quantity}
                onChange={(e) => update(line.key, { quantity: e.target.value })}
              />
              <input
                aria-label={`Unit price ${i + 1}`}
                className="input"
                inputMode="decimal"
                placeholder="0.00"
                value={line.unitPrice}
                onChange={(e) => update(line.key, { unitPrice: e.target.value })}
              />
              <button
                type="button"
                aria-label={`Remove line ${i + 1}`}
                className="btn-ghost px-0"
                disabled={lines.length === 1}
                onClick={() => setLines((ls) => ls.filter((l) => l.key !== line.key))}
              >
                ×
              </button>
            </div>
          ))}
        </div>
        <button type="button" className="btn-ghost mt-2" onClick={() => setLines((ls) => [...ls, blankLine()])}>
          + Add line
        </button>
      </fieldset>

      <div>
        <label className="label" htmlFor="notes">Notes (optional)</label>
        <textarea id="notes" className="input" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </div>

      <div className="flex items-center justify-between border-t border-stone-200 pt-4">
        <p className="text-sm text-stone-500">
          Total <span data-testid="invoice-total" className="ml-2 text-xl font-semibold text-stone-900 tabular-nums">{formatCents(total)}</span>
        </p>
        <div className="flex gap-2">
          <button type="button" className="btn-secondary" disabled={pending !== null} onClick={() => submit(false)}>
            Save draft
          </button>
          <button type="button" className="btn-primary" disabled={pending !== null} onClick={() => submit(true)}>
            {pending === "send" ? "Sending…" : "Create and send"}
          </button>
        </div>
      </div>
      {error ? <p role="alert" className="text-sm text-rose-700">{error}</p> : null}
    </form>
  );
}
