"use client";
import type { PaymentReceivedEvent } from "@ledgerly/contract";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { browserApi } from "@/lib/api/browser";
import { formatCents } from "@/lib/format";

type Toast = PaymentReceivedEvent & { key: number };

/** Listens to the live events stream and shows a toast per payment. */
export function PaymentToasts() {
  const router = useRouter();
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    let key = 0;
    return browserApi.events.subscribe((event) => {
      if (event.type !== "payment.received") return;
      const toast = { ...event, key: ++key };
      setToasts((t) => [...t, toast]);
      setTimeout(() => setToasts((t) => t.filter((x) => x.key !== toast.key)), 8000);
      router.refresh();
    }, setConnected);
  }, [router]);

  return (
    <>
      <span data-testid="events-status" data-connected={connected} className="sr-only">
        {connected ? "Live updates on" : "Live updates off"}
      </span>
      <div aria-live="polite" className="pointer-events-none fixed right-4 bottom-4 z-50 flex w-80 flex-col gap-2">
        {toasts.map((t) => (
          <div key={t.key} role="status" className="pointer-events-auto card flex items-start gap-3 p-4 shadow-lg">
            <span className="mt-0.5 flex size-8 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">$</span>
            <div className="text-sm">
              <p className="font-semibold text-stone-900">Payment received</p>
              <p className="text-stone-600">
                {t.clientName} paid {t.invoiceNumber} ({formatCents(t.amountCents)})
              </p>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
