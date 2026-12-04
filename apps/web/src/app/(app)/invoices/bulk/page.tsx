import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { requireSession } from "@/lib/auth/server";
import { evaluateFlags, flagAttributes } from "@/lib/flags/evaluate";
import { BulkImport } from "./bulk-import";

export const metadata: Metadata = { title: "Bulk invoice" };

export default async function BulkPage() {
  const session = await requireSession();
  if (!(await evaluateFlags(flagAttributes(session.user)))["bulk-invoicing"]) notFound();
  return (
    <>
      <PageHeader
        title="Bulk invoice"
        description="Upload a CSV with one row per invoice. New clients are created by email."
        actions={<a className="btn-ghost" href="/samples/bulk-invoices.csv" download>Download sample CSV</a>}
      />
      <BulkImport />
    </>
  );
}
