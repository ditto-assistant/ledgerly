import { describe, expect, it } from "vitest";
import { addDaysIso, daysUntil, dueLabel, isOverdue } from "@/lib/dates";

const now = new Date("2026-12-04T15:30:00Z");

describe("dueLabel", () => {
  it.each([
    ["sent", "2026-12-07", "Due in 3 days", "soon"],
    ["sent", "2026-12-04", "Due today", "soon"],
    ["sent", "2026-12-03", "Overdue by 1 day", "overdue"],
    ["sent", "2026-11-19", "Overdue by 15 days", "overdue"],
    ["sent", "2026-12-20", "Due in 16 days", "neutral"],
    ["draft", "2026-12-20", "Would be due in 16 days", "neutral"],
    ["paid", "2026-11-01", "Paid", "done"],
  ] as const)("%s due %s → %s", (status, due, label, tone) => {
    expect(dueLabel(status, due, now)).toEqual({ label, tone });
  });

  it("only sent invoices can be overdue", () => {
    expect(isOverdue("sent", "2026-12-01", now)).toBe(true);
    expect(isOverdue("paid", "2026-12-01", now)).toBe(false);
    expect(isOverdue("draft", "2026-12-01", now)).toBe(false);
  });

  it("counts whole calendar days", () => {
    expect(daysUntil("2026-12-05", new Date("2026-12-04T23:59:00Z"))).toBe(1);
    expect(addDaysIso("2026-12-30", 3)).toBe("2027-01-02");
  });
});
