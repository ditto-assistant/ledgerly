/**
 * The Ledgerly API contract.
 *
 * The API builds its OpenAPI spec from these schemas, and the web app
 * validates every response against them. Never loosen a schema to make a
 * response (or a fixture) pass; fix the response instead.
 */
import { z } from "zod";

export const IsoDate = z.iso.date().meta({ description: "Calendar date, YYYY-MM-DD" });
export const IsoDateTime = z.iso.datetime({ offset: true });
export const Cents = z.number().int().meta({ description: "Amount in minor units (cents)" });
export const HexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/);

export const ApiError = z
  .object({
    error: z.object({
      code: z.string(),
      message: z.string(),
    }),
  })
  .meta({ id: "ApiError" });
export type ApiError = z.infer<typeof ApiError>;

// --- Clients -----------------------------------------------------------------

export const Client = z
  .object({
    id: z.uuid(),
    name: z.string(),
    contactName: z.string().nullable(),
    email: z.email(),
    avatarColor: HexColor,
    createdAt: IsoDateTime,
  })
  .meta({ id: "Client" });
export type Client = z.infer<typeof Client>;

export const ClientList = z.object({ clients: z.array(Client) }).meta({ id: "ClientList" });
export type ClientList = z.infer<typeof ClientList>;

export const CreateClientInput = z
  .object({
    name: z.string().trim().min(1).max(120),
    contactName: z.string().trim().max(120).optional(),
    email: z.email(),
    avatarColor: HexColor,
  })
  .meta({ id: "CreateClientInput" });
export type CreateClientInput = z.infer<typeof CreateClientInput>;

// --- Invoices ----------------------------------------------------------------

export const InvoiceStatus = z.enum(["draft", "sent", "paid", "void"]).meta({ id: "InvoiceStatus" });
export type InvoiceStatus = z.infer<typeof InvoiceStatus>;

export const InvoiceStatusFilter = z.enum(["all", "draft", "sent", "overdue", "paid"]);
export type InvoiceStatusFilter = z.infer<typeof InvoiceStatusFilter>;

export const LineItem = z
  .object({
    id: z.uuid(),
    description: z.string(),
    quantity: z.number().int().positive(),
    unitPriceCents: Cents,
  })
  .meta({ id: "LineItem" });
export type LineItem = z.infer<typeof LineItem>;

export const ClientRef = Client.pick({ id: true, name: true, email: true, avatarColor: true }).meta({
  id: "ClientRef",
});

export const InvoiceSummary = z
  .object({
    id: z.uuid(),
    number: z.string().meta({ example: "INV-2612-K7Q3" }),
    status: InvoiceStatus,
    client: ClientRef,
    currency: z.string().length(3),
    issueDate: IsoDate,
    dueDate: IsoDate,
    totalCents: Cents,
    sentAt: IsoDateTime.nullable(),
    paidAt: IsoDateTime.nullable(),
    createdAt: IsoDateTime,
  })
  .meta({ id: "InvoiceSummary" });
export type InvoiceSummary = z.infer<typeof InvoiceSummary>;

export const Invoice = InvoiceSummary.extend({
  notes: z.string().nullable(),
  items: z.array(LineItem),
  remindersSent: z.number().int().nonnegative(),
}).meta({ id: "Invoice" });
export type Invoice = z.infer<typeof Invoice>;

export const InvoiceList = z
  .object({
    invoices: z.array(InvoiceSummary),
    totals: z.object({
      outstandingCents: Cents,
      overdueCents: Cents,
      paidLast30DaysCents: Cents,
    }),
  })
  .meta({ id: "InvoiceList" });
export type InvoiceList = z.infer<typeof InvoiceList>;

export const LineItemInput = z.object({
  description: z.string().trim().min(1).max(200),
  quantity: z.number().int().positive().max(10_000),
  unitPriceCents: Cents.nonnegative().max(100_000_000),
});
export type LineItemInput = z.infer<typeof LineItemInput>;

export const CreateInvoiceInput = z
  .object({
    clientId: z.uuid(),
    dueDate: IsoDate,
    notes: z.string().max(2000).optional(),
    items: z.array(LineItemInput).min(1).max(50),
    send: z.boolean().default(false),
  })
  .meta({ id: "CreateInvoiceInput" });
export type CreateInvoiceInput = z.input<typeof CreateInvoiceInput>;

export const ClientStatement = z
  .object({
    client: Client,
    openInvoices: z.array(InvoiceSummary),
    outstandingCents: Cents,
    overdueCents: Cents,
    paidCents: Cents,
    invoiceCount: z.number().int().nonnegative(),
    lastPaymentAt: IsoDateTime.nullable(),
  })
  .meta({ id: "ClientStatement" });
export type ClientStatement = z.infer<typeof ClientStatement>;

// --- Bulk invoicing ------------------------------------------------------------

export const BulkInvoiceRow = z.object({
  clientName: z.string().trim().min(1).max(120),
  clientEmail: z.email(),
  description: z.string().trim().min(1).max(200),
  amountCents: Cents.positive(),
  dueDate: IsoDate,
});
export type BulkInvoiceRow = z.infer<typeof BulkInvoiceRow>;

export const BulkInvoiceInput = z
  .object({
    rows: z.array(BulkInvoiceRow).min(1).max(200),
    send: z.boolean().default(true),
  })
  .meta({ id: "BulkInvoiceInput" });
export type BulkInvoiceInput = z.input<typeof BulkInvoiceInput>;

export const BulkInvoiceResult = z
  .object({
    invoicesCreated: z.number().int(),
    clientsCreated: z.number().int(),
    invoices: z.array(z.object({ row: z.number().int(), id: z.uuid(), number: z.string() })),
  })
  .meta({ id: "BulkInvoiceResult" });
export type BulkInvoiceResult = z.infer<typeof BulkInvoiceResult>;

// --- Payments ------------------------------------------------------------------

export const CheckoutResult = z
  .discriminatedUnion("kind", [
    z.object({ kind: z.literal("redirect"), url: z.url(), sessionId: z.string() }),
    z.object({ kind: z.literal("not_configured"), message: z.string() }),
  ])
  .meta({ id: "CheckoutResult" });
export type CheckoutResult = z.infer<typeof CheckoutResult>;

export const PaymentMethod = z.enum(["stripe", "manual"]);

export const Payment = z
  .object({
    id: z.uuid(),
    invoiceId: z.uuid(),
    amountCents: Cents,
    method: PaymentMethod,
    receivedAt: IsoDateTime,
  })
  .meta({ id: "Payment" });
export type Payment = z.infer<typeof Payment>;

export const RecordPaymentInput = z
  .object({ method: z.literal("manual"), note: z.string().max(200).optional() })
  .meta({ id: "RecordPaymentInput" });
export type RecordPaymentInput = z.infer<typeof RecordPaymentInput>;

// --- Reminders -----------------------------------------------------------------

export const ReminderTone = z.enum(["friendly", "firm"]);
export type ReminderTone = z.infer<typeof ReminderTone>;

export const DraftReminderInput = z
  .object({ tone: ReminderTone.default("friendly") })
  .meta({ id: "DraftReminderInput" });
export type DraftReminderInput = z.input<typeof DraftReminderInput>;

export const SendReminderInput = z
  .object({ subject: z.string().trim().min(1).max(200), body: z.string().trim().min(1).max(5000) })
  .meta({ id: "SendReminderInput" });
export type SendReminderInput = z.infer<typeof SendReminderInput>;

export const Reminder = z
  .object({
    id: z.uuid(),
    invoiceId: z.uuid(),
    to: z.email(),
    subject: z.string(),
    sentAt: IsoDateTime,
  })
  .meta({ id: "Reminder" });
export type Reminder = z.infer<typeof Reminder>;

// --- Reports -------------------------------------------------------------------

export const RevenueMonth = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/),
  invoicedCents: Cents,
  paidCents: Cents,
});
export type RevenueMonth = z.infer<typeof RevenueMonth>;

export const RevenueReport = z
  .object({ currency: z.string().length(3), months: z.array(RevenueMonth) })
  .meta({ id: "RevenueReport" });
export type RevenueReport = z.infer<typeof RevenueReport>;

// --- Integrations --------------------------------------------------------------

export const Integrations = z
  .object({
    stripe: z.object({ configured: z.boolean() }),
    slack: z.object({ configured: z.boolean() }),
    llm: z.object({ provider: z.enum(["openai-compatible", "template"]), model: z.string().nullable() }),
  })
  .meta({ id: "Integrations" });
export type Integrations = z.infer<typeof Integrations>;

// --- Auth (served by Better Auth, not part of the OpenAPI spec) -------------------

export const SessionUser = z.object({
  id: z.string(),
  name: z.string(),
  email: z.email(),
});
export type SessionUser = z.infer<typeof SessionUser>;

export const Session = z
  .object({
    user: SessionUser,
    session: z.object({ id: z.string(), expiresAt: z.coerce.date() }),
  })
  .nullable();
export type Session = z.infer<typeof Session>;
