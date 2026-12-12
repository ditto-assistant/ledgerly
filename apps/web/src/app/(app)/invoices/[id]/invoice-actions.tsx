"use client";
import { useEffect, useRef, useState } from "react";

/** Header "Actions" menu for an invoice. Sending a draft lives here. */
export function InvoiceActions({
  number,
  canSend,
  sendAction,
}: {
  number: string;
  canSend: boolean;
  sendAction: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        className="btn-secondary"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        Actions <span aria-hidden>▾</span>
      </button>
      {open ? (
        <div role="menu" aria-label="Invoice actions" className="card absolute right-0 z-10 mt-1 w-52 p-1 shadow-lg">
          {canSend ? (
            <form action={sendAction}>
              <button role="menuitem" className="w-full rounded-md px-3 py-2 text-left text-sm hover:bg-stone-100">
                Email to client
              </button>
            </form>
          ) : null}
          <button
            type="button"
            role="menuitem"
            className="w-full rounded-md px-3 py-2 text-left text-sm hover:bg-stone-100"
            onClick={async () => {
              await navigator.clipboard?.writeText(number);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
          >
            {copied ? "Copied" : "Copy invoice number"}
          </button>
        </div>
      ) : null}
    </div>
  );
}
