import type { InvoiceStatus } from "@ledgerly/contract";

const styles: Record<InvoiceStatus | "overdue", string> = {
  draft: "bg-stone-100 text-stone-700 ring-stone-200",
  sent: "bg-sky-50 text-sky-800 ring-sky-200",
  overdue: "bg-rose-50 text-rose-800 ring-rose-200",
  paid: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  void: "bg-stone-100 text-stone-500 ring-stone-200",
};

const labels: Record<InvoiceStatus | "overdue", string> = {
  draft: "Draft",
  sent: "Sent",
  overdue: "Overdue",
  paid: "Paid",
  void: "Void",
};

export function StatusBadge({ status, overdue = false }: { status: InvoiceStatus; overdue?: boolean }) {
  const key = overdue && status === "sent" ? "overdue" : status;
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${styles[key]}`}>
      {labels[key]}
    </span>
  );
}

export function BetaBadge() {
  return (
    <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-800">
      Beta
    </span>
  );
}
