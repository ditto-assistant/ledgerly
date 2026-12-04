import { BulkInvoiceRow } from "@ledgerly/contract";
import Papa from "papaparse";
import { addDaysIso, todayIso } from "./dates";
import { parseAmountToCents } from "./format";

export const CSV_COLUMNS = ["client_name", "client_email", "description", "amount", "due_date"] as const;

export interface CsvParseResult {
  rows: BulkInvoiceRow[];
  errors: { line: number; message: string }[];
}

/** due_date accepts YYYY-MM-DD or payment terms like "net 30" (days from today). */
export function resolveDueDate(value: string, now: Date): string | null {
  const v = value.trim().toLowerCase();
  const net = /^net\s*(\d{1,3})$/.exec(v);
  if (net) return addDaysIso(todayIso(now), Number(net[1]));
  return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;
}

/** Parses a bulk-invoice CSV (header row required). Line numbers count the header as line 1. */
export function parseInvoiceCsv(text: string, now: Date = new Date()): CsvParseResult {
  const parsed = Papa.parse<Record<string, string>>(text.trim(), {
    header: true,
    skipEmptyLines: true,
    transformHeader: (h) => h.trim().toLowerCase().replace(/\s+/g, "_"),
  });
  const errors: CsvParseResult["errors"] = [];
  const missing = CSV_COLUMNS.filter((c) => !parsed.meta.fields?.includes(c));
  if (missing.length) return { rows: [], errors: [{ line: 1, message: `Missing column(s): ${missing.join(", ")}` }] };

  const rows: BulkInvoiceRow[] = [];
  parsed.data.forEach((record, i) => {
    const line = i + 2;
    const amountCents = parseAmountToCents(record.amount ?? "");
    if (amountCents === null) {
      errors.push({ line, message: `Invalid amount "${record.amount ?? ""}"` });
      return;
    }
    const dueDate = resolveDueDate(record.due_date ?? "", now);
    if (dueDate === null) {
      errors.push({ line, message: `Invalid due date "${record.due_date ?? ""}" (use YYYY-MM-DD or "net 30")` });
      return;
    }
    const result = BulkInvoiceRow.safeParse({
      clientName: record.client_name,
      clientEmail: record.client_email?.trim(),
      description: record.description,
      amountCents,
      dueDate,
    });
    if (result.success) rows.push(result.data);
    else errors.push({ line, message: result.error.issues.map((iss) => `${iss.path.join(".")}: ${iss.message}`).join("; ") });
  });
  return { rows, errors };
}
