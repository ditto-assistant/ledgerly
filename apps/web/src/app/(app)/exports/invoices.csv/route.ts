import { ApiRequestError } from "@/lib/api/client";
import { serverApi } from "@/lib/api/server";

const csvCell = (v: string | number | null) => {
  const s = v === null ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Route Handler: CSV export of every invoice, fetched server-side through the API seam. */
export async function GET() {
  try {
    const { invoices } = await (await serverApi()).invoices.list("all");
    const header = ["number", "client", "client_email", "status", "issue_date", "due_date", "amount_due", "paid_at"];
    const lines = invoices.map((i) =>
      [i.number, i.client.name, i.client.email, i.status, i.issueDate, i.dueDate, (i.amountDueCents / 100).toFixed(2), i.paidAt]
        .map(csvCell)
        .join(","),
    );
    return new Response([header.join(","), ...lines].join("\n") + "\n", {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": 'attachment; filename="ledgerly-invoices.csv"',
      },
    });
  } catch (err) {
    if (err instanceof ApiRequestError && err.status === 401) return new Response("Sign in to export", { status: 401 });
    throw err;
  }
}
