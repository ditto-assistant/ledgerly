import type { ReminderTone } from "@ledgerly/contract";

export interface ReminderContext {
  senderName: string;
  clientName: string;
  contactName: string | null;
  invoiceNumber: string;
  amount: string;
  dueDate: string;
  daysOverdue: number;
  tone: ReminderTone;
}

export interface LlmProvider {
  readonly kind: "openai-compatible" | "template";
  readonly model: string | null;
  /** Streams the reminder as text chunks. The first line is "Subject: ...". */
  streamReminder(ctx: ReminderContext, signal?: AbortSignal): AsyncIterable<string>;
}

/** Splits "Subject: X\n\nbody" into its parts. */
export function splitSubject(text: string): { subject: string; body: string } {
  const match = /^\s*Subject:\s*(.+?)\s*\n+([\s\S]*)$/i.exec(text);
  if (!match) return { subject: "Payment reminder", body: text.trim() };
  return { subject: match[1]!.trim(), body: match[2]!.trim() };
}
