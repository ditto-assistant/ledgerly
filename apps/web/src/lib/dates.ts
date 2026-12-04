import type { InvoiceStatus } from "@ledgerly/contract";

export type DueTone = "neutral" | "soon" | "overdue" | "done";

export function todayIso(now: Date): string {
  return now.toISOString().slice(0, 10);
}

export function addDaysIso(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Whole days from today to the due date (negative when overdue). */
export function daysUntil(dueDate: string, now: Date): number {
  return Math.round((Date.parse(`${dueDate}T00:00:00Z`) - Date.parse(`${todayIso(now)}T00:00:00Z`)) / 86_400_000);
}

const plural = (n: number) => (n === 1 ? "1 day" : `${n} days`);

/** "Overdue by 3 days", "Due in 3 days", "Due today", "Paid". */
export function dueLabel(status: InvoiceStatus, dueDate: string, now: Date): { label: string; tone: DueTone } {
  if (status === "paid") return { label: "Paid", tone: "done" };
  if (status === "void") return { label: "Void", tone: "neutral" };
  const days = daysUntil(dueDate, now);
  const prefix = status === "draft" ? "Would be due" : "Due";
  if (days < 0) return status === "draft" ? { label: `${prefix} ${plural(-days)} ago`, tone: "neutral" } : { label: `Overdue by ${plural(-days)}`, tone: "overdue" };
  if (days === 0) return { label: `${prefix} today`, tone: status === "draft" ? "neutral" : "soon" };
  return { label: `${prefix} in ${plural(days)}`, tone: status === "sent" && days <= 3 ? "soon" : "neutral" };
}

export function isOverdue(status: InvoiceStatus, dueDate: string, now: Date): boolean {
  return status === "sent" && daysUntil(dueDate, now) < 0;
}
