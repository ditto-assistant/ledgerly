"use client";
import type { BulkInvoiceResult } from "@ledgerly/contract";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { browserApi } from "@/lib/api/browser";
import { CSV_COLUMNS, parseInvoiceCsv, type CsvParseResult } from "@/lib/csv";
import { SAMPLE_CSV } from "@/lib/csv-sample";
import { formatCents, formatDate } from "@/lib/format";

export function BulkImport() {
  const router = useRouter();
  const [parsed, setParsed] = useState<CsvParseResult | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [send, setSend] = useState(true);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<BulkInvoiceResult | null>(null);

  const load = (text: string, name: string) => {
    setParsed(parseInvoiceCsv(text));
    setFileName(name);
    setResult(null);
    setError(null);
  };

  async function create() {
    if (!parsed?.rows.length) return;
    setPending(true);
    setError(null);
    try {
      setResult(await browserApi.invoices.bulkCreate({ rows: parsed.rows, send }));
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Bulk invoicing failed");
    } finally {
      setPending(false);
    }
  }

  if (result) {
    return (
      <div className="card max-w-2xl p-8" role="status">
        <p className="text-lg font-semibold">
          Created {result.invoicesCreated} invoices
          {result.clientsCreated ? ` and ${result.clientsCreated} new clients` : ""}
        </p>
        <p className="mt-1 text-sm text-stone-500">{send ? "Each client has been emailed their invoice." : "They are saved as drafts."}</p>
        <div className="mt-6 flex gap-2">
          <Link href="/invoices" className="btn-primary">View invoices</Link>
          <button type="button" className="btn-secondary" onClick={() => { setResult(null); setParsed(null); setFileName(null); }}>
            Import another file
          </button>
        </div>
      </div>
    );
  }

  const total = parsed?.rows.reduce((s, r) => s + r.amountCents, 0) ?? 0;

  return (
    <div className="space-y-6">
      <div className="card flex items-center gap-4 p-6">
        <label className="btn-secondary cursor-pointer">
          Choose CSV file
          <input
            type="file"
            accept=".csv,text/csv"
            className="sr-only"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (file) load(await file.text(), file.name);
            }}
          />
        </label>
        <button type="button" className="btn-ghost" onClick={() => load(SAMPLE_CSV, "sample (12 clients)")}>
          Use sample data
        </button>
        <p className="text-sm text-stone-500">
          {fileName ? <>Loaded <span className="font-medium text-stone-800">{fileName}</span></> : <>Columns: <span className="font-mono text-xs">{CSV_COLUMNS.join(", ")}</span></>}
        </p>
      </div>

      {parsed?.errors.length ? (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          <p className="font-medium">Fix these rows and upload again:</p>
          <ul className="mt-2 list-disc pl-5">
            {parsed.errors.map((e) => (
              <li key={e.line}>Line {e.line}: {e.message}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {parsed?.rows.length ? (
        <div className="card overflow-hidden">
          <table className="w-full text-sm">
            <caption className="sr-only">Invoices to create</caption>
            <thead className="border-b border-stone-200 bg-stone-50 text-left text-xs uppercase tracking-wide text-stone-500">
              <tr>
                <th className="px-4 py-2 font-medium">Client</th>
                <th className="px-4 py-2 font-medium">Description</th>
                <th className="px-4 py-2 font-medium">Due</th>
                <th className="px-4 py-2 text-right font-medium">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {parsed.rows.map((r, i) => (
                <tr key={i}>
                  <td className="px-4 py-2">
                    <p className="font-medium">{r.clientName}</p>
                    <p className="text-xs text-stone-500">{r.clientEmail}</p>
                  </td>
                  <td className="px-4 py-2 text-stone-700">{r.description}</td>
                  <td className="px-4 py-2 text-stone-700">{formatDate(r.dueDate)}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{formatCents(r.amountCents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex items-center justify-between border-t border-stone-200 bg-stone-50 px-4 py-3">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={send} onChange={(e) => setSend(e.target.checked)} />
              Email each client now
            </label>
            <div className="flex items-center gap-4">
              <p className="text-sm text-stone-500">
                {parsed.rows.length} invoices · <span className="font-semibold text-stone-900">{formatCents(total)}</span>
              </p>
              <button type="button" className="btn-primary" disabled={pending || parsed.errors.length > 0} onClick={create}>
                {pending ? "Creating…" : `Create ${parsed.rows.length} invoices`}
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {error ? <p role="alert" className="text-sm text-rose-700">{error}</p> : null}
    </div>
  );
}
