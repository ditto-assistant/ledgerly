import { daysUntil } from "./dates";

/** 1.5% of the amount per started 30-day period overdue. */
export const LATE_FEE_RATE = 0.015;

export function lateFee(amountCents: number, dueDate: string, now: Date): { periods: number; feeCents: number } {
  const overdueDays = -daysUntil(dueDate, now);
  if (overdueDays <= 0) return { periods: 0, feeCents: 0 };
  const periods = Math.ceil(overdueDays / 30);
  return { periods, feeCents: Math.round(amountCents * LATE_FEE_RATE * periods) };
}
