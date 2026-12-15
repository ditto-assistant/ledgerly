import { describe, expect, it } from "vitest";
import { lateFee } from "@/lib/late-fee";

const now = new Date("2026-12-04T12:00:00Z");

describe("lateFee", () => {
  it("is zero until the invoice is overdue", () => {
    expect(lateFee(100_000, "2026-12-04", now)).toEqual({ periods: 0, feeCents: 0 });
    expect(lateFee(100_000, "2026-12-20", now)).toEqual({ periods: 0, feeCents: 0 });
  });

  it("charges 1.5% per started 30-day period", () => {
    expect(lateFee(100_000, "2026-12-03", now)).toEqual({ periods: 1, feeCents: 1500 });
    expect(lateFee(100_000, "2026-11-04", now)).toEqual({ periods: 1, feeCents: 1500 });
    expect(lateFee(100_000, "2026-11-03", now)).toEqual({ periods: 2, feeCents: 3000 });
  });
});
