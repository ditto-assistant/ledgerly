import { describe, expect, it } from "vitest";
import { AVATAR_COLORS, cryptoRng, invoiceNumber, pick, seededRng } from "../src/lib/random";

describe("seeded randomness", () => {
  it("repeats the same sequence for the same seed", () => {
    const a = seededRng(118);
    const b = seededRng(118);
    expect(Array.from({ length: 20 }, () => a(1000))).toEqual(Array.from({ length: 20 }, () => b(1000)));
  });

  it("accepts string seeds", () => {
    expect(seededRng("ledgerly")(1_000_000)).toBe(seededRng("ledgerly")(1_000_000));
  });

  it("formats invoice numbers as INV-YYMM-XXXX", () => {
    const n = invoiceNumber(seededRng(1), new Date("2026-12-04T10:00:00Z"));
    expect(n).toMatch(/^INV-2612-[0-9A-HJKMNP-TV-Z]{4}$/);
    expect(invoiceNumber(seededRng(1), new Date("2026-12-04T10:00:00Z"))).toBe(n);
  });

  it("keeps crypto randomness in range", () => {
    for (let i = 0; i < 100; i++) expect(cryptoRng(5)).toBeLessThan(5);
  });

  it("picks avatar colors from the palette", () => {
    expect(AVATAR_COLORS).toContain(pick(seededRng(3), AVATAR_COLORS));
  });
});
