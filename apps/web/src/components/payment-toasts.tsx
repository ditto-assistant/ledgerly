"use client";
import type { ServerEvent } from "@ledgerly/contract";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { browserApi } from "@/lib/api/browser";
import { formatCents } from "@/lib/format";

type Toast = ServerEvent & { key: number };

/** Listens to the live events stream: a toast per payment and per sent invoice. */
export function PaymentToasts() {
  const router = useRouter();
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    let key = 0;
    return browserApi.events.subscribe((event) => {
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
            {t.type === "payment.received" ? (
              <>
                <span className="mt-0.5 flex size-8 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">$</span>
                <div className="text-sm">
                  <p className="font-semibold text-stone-900">Payment received</p>
                  <p className="text-stone-600">
                    {t.clientName} paid {t.invoiceNumber} ({formatCents(t.amountCents)})
                  </p>
                </div>
              </>
            ) : (
              <>
                <span className="mt-0.5 flex size-8 items-center justify-center rounded-full bg-sky-100 text-sky-700">✉</span>
                <div className="text-sm">
                  <p className="font-semibold text-stone-900">Invoice sent</p>
                  <p className="text-stone-600">
                    {t.invoiceNumber} to {t.clientName} ({formatCents(t.amountCents)})
                  </p>
                </div>
              </>
            )}
          </div>
        ))}
      </div>
    </>
  );
}
