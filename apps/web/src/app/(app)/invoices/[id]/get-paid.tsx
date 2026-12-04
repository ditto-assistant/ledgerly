"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { browserApi } from "@/lib/api/browser";

/**
 * "Get paid": Stripe Checkout in test mode. Without STRIPE_SECRET_KEY the API
 * answers kind=not_configured and this panel says so; a manual payment still
 * works and fires the same "payment received" event and Slack alert.
 */
export function GetPaid({ invoiceId, stripeConfigured }: { invoiceId: string; stripeConfigured: boolean }) {
  const router = useRouter();
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState<"checkout" | "manual" | null>(null);

  async function openCheckout() {
    setPending("checkout");
    setNotice(null);
    try {
      const result = await browserApi.invoices.checkout(invoiceId);
      if (result.kind === "redirect") {
        window.location.assign(result.url);
        return;
      }
      setNotice(result.message);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Could not start checkout");
    }
    setPending(null);
  }

  async function recordManual() {
    setPending("manual");
    try {
      await browserApi.invoices.recordPayment(invoiceId);
      router.refresh();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Could not record the payment");
    }
    setPending(null);
  }

  return (
    <section aria-labelledby="get-paid" className="card space-y-3 p-4">
      <h2 id="get-paid" className="font-semibold">Get paid</h2>
      {!stripeConfigured ? (
        <div role="note" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <p className="font-medium">Stripe not configured</p>
          <p className="mt-1">Add a test-mode STRIPE_SECRET_KEY to collect card payments with Stripe Checkout.</p>
        </div>
      ) : null}
      <button type="button" className="btn-primary w-full" disabled={pending !== null} onClick={openCheckout}>
        {pending === "checkout" ? "Opening Stripe…" : "Pay with Stripe Checkout"}
      </button>
      <button type="button" className="btn-secondary w-full" disabled={pending !== null} onClick={recordManual}>
        {pending === "manual" ? "Recording…" : "Record manual payment"}
      </button>
      {notice ? <p role="alert" className="text-sm text-stone-600">{notice}</p> : null}
    </section>
  );
}
