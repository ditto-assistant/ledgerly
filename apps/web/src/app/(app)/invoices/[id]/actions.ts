"use server";
import { revalidatePath } from "next/cache";
import { serverApi } from "@/lib/api/server";

/** Server Action: sends a draft through the API seam from the Next.js server. */
export async function sendInvoiceAction(id: string): Promise<void> {
  await (await serverApi()).invoices.send(id);
  revalidatePath(`/invoices/${id}`);
  revalidatePath("/invoices");
}
