"use client";
import type { InvoiceStatus } from "@ledgerly/contract";
import { dueLabel, isOverdue } from "@/lib/dates";
import { StatusBadge } from "./status-badge";
import { useNow } from "./use-now";

const tones = {
  neutral: "text-stone-500",
  soon: "text-amber-700 font-medium",
  overdue: "text-rose-700 font-medium",
  done: "text-emerald-700",
};

export function DueLabel({ status, dueDate }: { status: InvoiceStatus; dueDate: string }) {
  const { label, tone } = dueLabel(status, dueDate, useNow());
  return (
    <span className={`text-sm ${tones[tone]}`} suppressHydrationWarning>
      {label}
    </span>
  );
}

export function LiveStatusBadge({ status, dueDate }: { status: InvoiceStatus; dueDate: string }) {
  return <StatusBadge status={status} overdue={isOverdue(status, dueDate, useNow())} />;
}
