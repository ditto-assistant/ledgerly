import { formatCents } from "./money";

export interface PaymentAlert {
  invoiceNumber: string;
  clientName: string;
  amountCents: number;
  currency: string;
}

export type SlackResult = { sent: true } | { sent: false; reason: "not_configured" | "error"; detail?: string };

export function slackMessage(a: PaymentAlert) {
  const amount = formatCents(a.amountCents, a.currency);
  return {
    text: `:moneybag: ${a.clientName} paid ${a.invoiceNumber} (${amount})`,
    blocks: [
      {
        type: "section",
        text: { type: "mrkdwn", text: `:moneybag: *Payment received*\n*${a.clientName}* paid *${a.invoiceNumber}*` },
        fields: [
          { type: "mrkdwn", text: `*Amount*\n${amount}` },
          { type: "mrkdwn", text: `*Invoice*\n${a.invoiceNumber}` },
        ],
      },
    ],
  };
}

/** Posts to a Slack incoming webhook. A no-op when no webhook is configured; never throws. */
export async function notifyPaymentReceived(
  alert: PaymentAlert,
  webhookUrl: string | undefined,
  fetchImpl: typeof fetch = fetch,
): Promise<SlackResult> {
  if (!webhookUrl) return { sent: false, reason: "not_configured" };
  try {
    const res = await fetchImpl(webhookUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(slackMessage(alert)),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return { sent: false, reason: "error", detail: `HTTP ${res.status}` };
    return { sent: true };
  } catch (err) {
    return { sent: false, reason: "error", detail: err instanceof Error ? err.message : String(err) };
  }
}
