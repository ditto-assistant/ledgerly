import type { LlmProvider, ReminderContext } from "./types";

export function renderReminder(ctx: ReminderContext): string {
  const greeting = ctx.contactName ? `Hi ${ctx.contactName.split(" ")[0]},` : `Hello ${ctx.clientName} team,`;
  const days = ctx.daysOverdue === 1 ? "1 day" : `${ctx.daysOverdue} days`;
  if (ctx.tone === "firm") {
    return [
      `Subject: Overdue: invoice ${ctx.invoiceNumber} (${ctx.amount})`,
      "",
      greeting,
      "",
      `Invoice ${ctx.invoiceNumber} for ${ctx.amount} was due on ${ctx.dueDate} and is now ${days} overdue.`,
      "Please arrange payment within the next 7 days, or reply to let me know when we can expect it.",
      "",
      "You can pay online using the link on the invoice.",
      "",
      "Regards,",
      ctx.senderName,
    ].join("\n");
  }
  return [
    `Subject: Friendly reminder: invoice ${ctx.invoiceNumber}`,
    "",
    greeting,
    "",
    `I hope things are going well. This is a quick reminder that invoice ${ctx.invoiceNumber} for ${ctx.amount} was due on ${ctx.dueDate} (${days} ago).`,
    "If it has already been paid, thank you, and please ignore this note. If not, you can pay online using the link on the invoice.",
    "",
    "Thanks so much,",
    ctx.senderName,
  ].join("\n");
}

/**
 * Deterministic, key-free reminder writer. Streams a fixed template word by
 * word so the UI behaves exactly as it does with a real model.
 */
export class TemplateProvider implements LlmProvider {
  readonly kind = "template" as const;
  readonly model = null;

  constructor(private readonly delayMs = 25) {}

  async *streamReminder(ctx: ReminderContext, signal?: AbortSignal): AsyncIterable<string> {
    const text = renderReminder(ctx);
    for (const chunk of text.match(/\S+\s*/g) ?? []) {
      if (signal?.aborted) return;
      if (this.delayMs > 0) await new Promise((r) => setTimeout(r, this.delayMs));
      yield chunk;
    }
  }
}
