import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseInvoiceCsv, resolveDueDate } from "@/lib/csv";
import { SAMPLE_CSV } from "@/lib/csv-sample";

const now = new Date("2026-12-04T12:00:00Z");

describe("bulk invoice CSV", () => {
  it("parses the 12-client sample", () => {
    const { rows, errors } = parseInvoiceCsv(SAMPLE_CSV, now);
    expect(errors).toEqual([]);
    expect(rows).toHaveLength(12);
    expect(rows[0]).toEqual({
      clientName: "Copperline Bakery",
      clientEmail: "accounts@copperline-bakery.example.org",
      description: "Holiday menu boards",
      amountCents: 85000,
      dueDate: "2027-01-03",
    });
  });

  it("keeps the downloadable sample identical to the built-in one", () => {
    const file = readFileSync(new URL("../public/samples/bulk-invoices.csv", import.meta.url), "utf8");
    expect(file).toBe(SAMPLE_CSV);
  });

  it("reports bad rows by line number", () => {
    const csv = [
      "client_name,client_email,description,amount,due_date",
      "Good Co,good@example.com,Work,100,2027-01-01",
      "Bad Email,not-an-email,Work,100,2027-01-01",
      "Bad Amount,x@example.com,Work,free,2027-01-01",
      "Bad Date,y@example.com,Work,10,someday",
    ].join("\n");
    const { rows, errors } = parseInvoiceCsv(csv, now);
    expect(rows).toHaveLength(1);
    expect(errors.map((e) => e.line)).toEqual([3, 4, 5]);
  });

  it("requires the header columns", () => {
    expect(parseInvoiceCsv("name,email\nA,a@example.com", now).errors[0]?.message).toMatch(/Missing column/);
  });

  it("resolves payment terms against today", () => {
    expect(resolveDueDate("Net 30", now)).toBe("2027-01-03");
    expect(resolveDueDate("2027-02-01", now)).toBe("2027-02-01");
    expect(resolveDueDate("soon", now)).toBeNull();
  });
});
