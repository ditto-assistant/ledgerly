import { describe, expect, it, vi } from "vitest";
import { addDays, daysBetween, isoDate, lastMonths } from "../src/lib/dates";
import { EventBus } from "../src/lib/event-bus";
import { formatCents, lineTotal } from "../src/lib/money";

describe("dates", () => {
  it("lists the last N months oldest first, across a year boundary", () => {
    expect(lastMonths(new Date("2027-02-10T00:00:00Z"), 4)).toEqual(["2026-11", "2026-12", "2027-01", "2027-02"]);
  });
  it("adds days and diffs dates", () => {
    expect(isoDate(addDays(new Date("2026-12-30T12:00:00Z"), 3))).toBe("2027-01-02");
    expect(daysBetween("2026-12-01", "2026-12-04")).toBe(3);
  });
});

describe("money", () => {
  it("totals line items in cents", () => {
    expect(lineTotal([{ quantity: 3, unitPriceCents: 1250 }, { quantity: 1, unitPriceCents: 99 }])).toBe(3849);
  });
  it("formats USD", () => expect(formatCents(123456)).toBe("$1,234.56"));
});

describe("event bus", () => {
  it("delivers only to the user's subscribers and unsubscribes", () => {
    const bus = new EventBus();
    const a = vi.fn();
    const b = vi.fn();
    const off = bus.subscribe("u1", a);
    bus.subscribe("u2", b);
    const event = {
      type: "payment.received" as const,
      invoiceId: "00000000-0000-4000-8000-000000000001",
      invoiceNumber: "INV-1",
      clientName: "C",
      amountCents: 1,
      method: "manual" as const,
      receivedAt: "2026-12-04T00:00:00.000Z",
    };
    expect(bus.publish("u1", event)).toBe(1);
    expect(a).toHaveBeenCalledWith(event);
    expect(b).not.toHaveBeenCalled();
    off();
    expect(bus.publish("u1", event)).toBe(0);
  });
});
