import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { serverApi } from "@/lib/api/server";
import { NewInvoiceForm } from "./new-invoice-form";

export const metadata: Metadata = { title: "New invoice" };

export default async function NewInvoicePage() {
  const clients = await (await serverApi()).clients.list();
  return (
    <>
      <PageHeader title="New invoice" description="Bill a client in under a minute." />
      {clients.length === 0 ? (
        <div className="card p-8 text-center text-sm">
          <p>You need a client before you can invoice.</p>
          <Link href="/clients" className="btn-primary mt-4">Add a client</Link>
        </div>
      ) : (
        <NewInvoiceForm clients={clients} />
      )}
    </>
  );
}
