"use client";
import type { ReminderTone } from "@ledgerly/contract";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { useNow } from "@/components/use-now";
import { browserApi } from "@/lib/api/browser";
import { daysUntil } from "@/lib/dates";

type Phase = "idle" | "streaming" | "ready" | "sending" | "sent";

export function ReminderDrafter({
  invoiceId,
  clientEmail,
  dueDate,
  llmProvider,
}: {
  invoiceId: string;
  clientEmail: string;
  dueDate: string;
  llmProvider: "openai-compatible" | "template";
}) {
  const router = useRouter();
  const overdue = daysUntil(dueDate, useNow()) < 0;
  const [tone, setTone] = useState<ReminderTone>("friendly");
  const [phase, setPhase] = useState<Phase>("idle");
  const [streamed, setStreamed] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);

  async function draft() {
    abort.current?.abort();
    abort.current = new AbortController();
    setPhase("streaming");
    setStreamed("");
    setError(null);
    try {
      for await (const event of browserApi.invoices.draftReminder(invoiceId, tone, abort.current.signal)) {
        if (event.type === "token") setStreamed((s) => s + event.text);
        else if (event.type === "done") {
          setSubject(event.subject);
          setBody(event.body);
          setPhase("ready");
        } else {
          setError(event.message);
          setPhase("idle");
        }
      }
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        setError(err instanceof Error ? err.message : "Draft failed");
        setPhase("idle");
      }
    }
  }

  async function send() {
    setPhase("sending");
    try {
      await browserApi.invoices.sendReminder(invoiceId, { subject, body });
      setPhase("sent");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send");
      setPhase("ready");
    }
  }

  return (
    <section aria-labelledby="reminder" className="card mt-6 p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 id="reminder" className="font-semibold">Payment reminder</h2>
          <p className="mt-1 text-sm text-stone-500">
            {overdue ? "This invoice is overdue." : "Nudge the client before the due date."} Drafted by{" "}
            {llmProvider === "template" ? "the built-in template writer" : "your AI model"}; you review before it is sent.
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <label className="sr-only" htmlFor="tone">Tone</label>
          <select id="tone" className="input w-32" value={tone} onChange={(e) => setTone(e.target.value as ReminderTone)}>
            <option value="friendly">Friendly</option>
            <option value="firm">Firm</option>
          </select>
          <button type="button" className="btn-primary" disabled={phase === "streaming" || phase === "sending"} onClick={draft}>
            {phase === "streaming" ? "Writing…" : phase === "idle" ? "Draft reminder with AI" : "Redraft"}
          </button>
        </div>
      </div>

      {phase === "streaming" ? (
        <pre data-testid="reminder-stream" className="mt-4 whitespace-pre-wrap rounded-lg bg-stone-50 p-4 font-sans text-sm text-stone-800">
          {streamed}
          <span className="ml-0.5 inline-block h-4 w-1.5 animate-pulse bg-brand-600 align-middle" />
        </pre>
      ) : null}

      {phase === "ready" || phase === "sending" || phase === "sent" ? (
        <div className="mt-4 space-y-3">
          <p className="text-sm text-stone-500">To: {clientEmail}</p>
          <div>
            <label className="label" htmlFor="reminder-subject">Subject</label>
            <input id="reminder-subject" className="input" value={subject} onChange={(e) => setSubject(e.target.value)} disabled={phase !== "ready"} />
          </div>
          <div>
            <label className="label" htmlFor="reminder-body">Message</label>
            <textarea id="reminder-body" className="input" rows={9} value={body} onChange={(e) => setBody(e.target.value)} disabled={phase !== "ready"} />
          </div>
          {phase === "sent" ? (
            <p role="status" className="text-sm font-medium text-emerald-700">Reminder sent to {clientEmail}.</p>
          ) : (
            <button type="button" className="btn-primary" disabled={phase !== "ready"} onClick={send}>
              {phase === "sending" ? "Sending…" : "Send reminder"}
            </button>
          )}
        </div>
      ) : null}
      {error ? <p role="alert" className="mt-3 text-sm text-rose-700">{error}</p> : null}
    </section>
  );
}
