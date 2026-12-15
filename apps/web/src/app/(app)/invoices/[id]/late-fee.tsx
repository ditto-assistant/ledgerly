"use client";
import { BetaBadge } from "@/components/status-badge";
import { useNow } from "@/components/use-now";
import { formatCents } from "@/lib/format";
import { LATE_FEE_RATE, lateFee } from "@/lib/late-fee";

/** Flag `late-fees` (beta): suggests a late fee for an overdue invoice. */
export function LateFee({ amountCents, currency, dueDate }: { amountCents: number; currency: string; dueDate: string }) {
  const { periods, feeCents } = lateFee(amountCents, dueDate, useNow());
  if (periods === 0) return null;
  return (
    <section aria-labelledby="late-fee" className="card space-y-1 p-4 text-sm">
      <h2 id="late-fee" className="flex items-center gap-2 font-semibold">
        Late fee <BetaBadge />
      </h2>
      <p className="text-stone-600">
        {LATE_FEE_RATE * 100}% per month overdue × {periods} {periods === 1 ? "month" : "months"}
      </p>
      <p className="text-lg font-semibold tabular-nums text-rose-700">{formatCents(feeCents, currency)}</p>
      <p className="text-xs text-stone-500">New total if added: {formatCents(amountCents + feeCents, currency)}</p>
    </section>
  );
}
