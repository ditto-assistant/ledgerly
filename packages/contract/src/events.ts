/**
 * Server-sent events.
 *
 * GET /api/events streams `ServerEvent`s to the signed-in user. Each SSE
 * message has `event: <type>` and `data: <JSON of the event>`.
 *
 * POST /api/invoices/{id}/reminders/draft streams `ReminderDraftEvent`s.
 */
import { z } from "zod";
import { Cents, IsoDateTime } from "./schemas";

export const PaymentReceivedEvent = z.object({
  type: z.literal("payment.received"),
  invoiceId: z.uuid(),
  invoiceNumber: z.string(),
  clientName: z.string(),
  amountCents: Cents,
  method: z.enum(["stripe", "manual"]),
  receivedAt: IsoDateTime,
});
export type PaymentReceivedEvent = z.infer<typeof PaymentReceivedEvent>;

export const InvoiceSentEvent = z.object({
  type: z.literal("invoice.sent"),
  invoiceId: z.uuid(),
  invoiceNumber: z.string(),
  clientName: z.string(),
  amountCents: Cents,
  sentAt: IsoDateTime,
});
export type InvoiceSentEvent = z.infer<typeof InvoiceSentEvent>;

export const ServerEvent = z.discriminatedUnion("type", [PaymentReceivedEvent, InvoiceSentEvent]);
export type ServerEvent = z.infer<typeof ServerEvent>;
export type ServerEventType = ServerEvent["type"];

/** Every event type the events stream can emit. Keep in sync with ServerEvent. */
export const SERVER_EVENT_TYPES = ["payment.received", "invoice.sent"] as const satisfies readonly ServerEventType[];

export const ReminderDraftEvent = z.discriminatedUnion("type", [
  z.object({ type: z.literal("token"), text: z.string() }),
  z.object({ type: z.literal("done"), subject: z.string(), body: z.string(), provider: z.string() }),
  z.object({ type: z.literal("error"), message: z.string() }),
]);
export type ReminderDraftEvent = z.infer<typeof ReminderDraftEvent>;
