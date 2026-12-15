import type {
  BulkInvoiceInput,
  BulkInvoiceResult,
  Client,
  ClientStatement,
  CreateInvoiceInput,
  Invoice,
  InvoiceList,
  InvoiceStatusFilter,
  InvoiceSummary,
  LineItemInput,
  Payment,
  RevenueReport,
} from "@ledgerly/contract";
import { and, asc, desc, eq, gte, inArray, lt, ne, sql } from "drizzle-orm";
import type { Db } from "../db/client";
import { clients, emailOutbox, invoiceItems, invoices, payments } from "../db/schema";
import { addDays, isoDate, lastMonths } from "../lib/dates";
import { eventBus } from "../lib/event-bus";
import { formatCents, lineTotal } from "../lib/money";
import { AVATAR_COLORS, invoiceNumber, pick, type Rng } from "../lib/random";
import { notifyPaymentReceived } from "../lib/slack";

export class NotFoundError extends Error {}
export class ConflictError extends Error {}

type ClientRow = typeof clients.$inferSelect;
type InvoiceRow = typeof invoices.$inferSelect;

const iso = (d: Date | null) => (d ? d.toISOString() : null);

export function toClient(row: ClientRow): Client {
  return {
    id: row.id,
    name: row.name,
    contactName: row.contactName,
    email: row.email,
    avatarColor: row.avatarColor,
    createdAt: row.createdAt.toISOString(),
  };
}

export function toSummary(row: InvoiceRow, client: ClientRow): InvoiceSummary {
  return {
    id: row.id,
    number: row.number,
    status: row.status,
    client: { id: client.id, name: client.name, email: client.email, avatarColor: client.avatarColor },
    currency: row.currency,
    issueDate: row.issueDate,
    dueDate: row.dueDate,
    totalCents: row.totalCents,
    sentAt: iso(row.sentAt),
    paidAt: iso(row.paidAt),
    createdAt: row.createdAt.toISOString(),
  };
}

export interface ServiceDeps {
  db: Db;
  rng: Rng;
  now: () => Date;
  slackWebhookUrl?: string;
  senderName?: (ownerId: string) => Promise<string>;
}

export function invoiceService(deps: ServiceDeps) {
  const { db, rng, now } = deps;

  async function list(ownerId: string, filter: InvoiceStatusFilter): Promise<InvoiceList> {
    const today = isoDate(now());
    const where = [eq(invoices.ownerId, ownerId)];
    if (filter === "overdue") where.push(eq(invoices.status, "sent"), lt(invoices.dueDate, today));
    else if (filter !== "all") where.push(eq(invoices.status, filter));
    else where.push(ne(invoices.status, "void"));

    const rows = await db
      .select({ invoice: invoices, client: clients })
      .from(invoices)
      .innerJoin(clients, eq(clients.id, invoices.clientId))
      .where(and(...where))
      .orderBy(desc(invoices.issueDate), desc(invoices.createdAt));

    const [totals] = await db
      .select({
        outstanding: sql<number>`coalesce(sum(${invoices.totalCents}) filter (where ${invoices.status} = 'sent'), 0)::int`,
        overdue: sql<number>`coalesce(sum(${invoices.totalCents}) filter (where ${invoices.status} = 'sent' and ${invoices.dueDate} < ${today}), 0)::int`,
      })
      .from(invoices)
      .where(eq(invoices.ownerId, ownerId));

    const [paid] = await db
      .select({ total: sql<number>`coalesce(sum(${payments.amountCents}), 0)::int` })
      .from(payments)
      .innerJoin(invoices, eq(invoices.id, payments.invoiceId))
      .where(and(eq(invoices.ownerId, ownerId), gte(payments.receivedAt, addDays(now(), -30))));

    return {
      invoices: rows.map((r) => toSummary(r.invoice, r.client)),
      totals: {
        outstandingCents: totals?.outstanding ?? 0,
        overdueCents: totals?.overdue ?? 0,
        paidLast30DaysCents: paid?.total ?? 0,
      },
    };
  }

  async function get(ownerId: string, id: string): Promise<Invoice> {
    const row = await db.query.invoices.findFirst({
      where: and(eq(invoices.id, id), eq(invoices.ownerId, ownerId)),
      with: { client: true, items: { orderBy: asc(invoiceItems.position) } },
    });
    if (!row) throw new NotFoundError("Invoice not found");
    const [reminders] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(emailOutbox)
      .where(and(eq(emailOutbox.invoiceId, id), eq(emailOutbox.kind, "reminder")));
    return {
      ...toSummary(row, row.client),
      notes: row.notes,
      items: row.items.map((i) => ({
        id: i.id,
        description: i.description,
        quantity: i.quantity,
        unitPriceCents: i.unitPriceCents,
      })),
      remindersSent: reminders?.n ?? 0,
    };
  }

  async function insertInvoice(
    tx: Db,
    ownerId: string,
    clientId: string,
    input: { dueDate: string; notes?: string; items: LineItemInput[]; issueDate?: string },
  ): Promise<InvoiceRow> {
    const issued = now();
    for (let attempt = 0; attempt < 8; attempt++) {
      const number = invoiceNumber(rng, issued);
      const [row] = await tx
        .insert(invoices)
        .values({
          ownerId,
          clientId,
          number,
          issueDate: input.issueDate ?? isoDate(issued),
          dueDate: input.dueDate,
          totalCents: lineTotal(input.items),
          notes: input.notes ?? null,
        })
        .onConflictDoNothing({ target: invoices.number })
        .returning();
      if (!row) continue;
      await tx.insert(invoiceItems).values(input.items.map((item, position) => ({ ...item, invoiceId: row.id, position })));
      return row;
    }
    throw new ConflictError("Could not allocate a unique invoice number");
  }

  async function markSent(tx: Db, ownerId: string, row: InvoiceRow, client: ClientRow): Promise<void> {
    await tx.update(invoices).set({ status: "sent", sentAt: now() }).where(eq(invoices.id, row.id));
    await tx.insert(emailOutbox).values({
      ownerId,
      invoiceId: row.id,
      kind: "invoice",
      to: client.email,
      subject: `Invoice ${row.number} (${formatCents(row.totalCents, row.currency)})`,
      body: `Invoice ${row.number} for ${formatCents(row.totalCents, row.currency)} is due on ${row.dueDate}.`,
    });
  }

  async function ownedClient(tx: Db, ownerId: string, clientId: string): Promise<ClientRow> {
    const client = await tx.query.clients.findFirst({
      where: and(eq(clients.id, clientId), eq(clients.ownerId, ownerId)),
    });
    if (!client) throw new NotFoundError("Client not found");
    return client;
  }

  async function create(ownerId: string, input: CreateInvoiceInput): Promise<Invoice> {
    const id = await db.transaction(async (tx) => {
      const client = await ownedClient(tx as unknown as Db, ownerId, input.clientId);
      const row = await insertInvoice(tx as unknown as Db, ownerId, client.id, input);
      if (input.send) await markSent(tx as unknown as Db, ownerId, row, client);
      return row.id;
    });
    return get(ownerId, id);
  }

  async function send(ownerId: string, id: string): Promise<Invoice> {
    await db.transaction(async (tx) => {
      const row = await tx.query.invoices.findFirst({
        where: and(eq(invoices.id, id), eq(invoices.ownerId, ownerId)),
        with: { client: true },
      });
      if (!row) throw new NotFoundError("Invoice not found");
      if (row.status !== "draft") throw new ConflictError(`Invoice is already ${row.status}`);
      await markSent(tx as unknown as Db, ownerId, row, row.client);
    });
    return get(ownerId, id);
  }

  async function bulkCreate(ownerId: string, input: BulkInvoiceInput): Promise<BulkInvoiceResult> {
    return db.transaction(async (txRaw) => {
      const tx = txRaw as unknown as Db;
      const emails = [...new Set(input.rows.map((r) => r.clientEmail.toLowerCase()))];
      const existing = await tx
        .select()
        .from(clients)
        .where(and(eq(clients.ownerId, ownerId), inArray(sql`lower(${clients.email})`, emails)));
      const byEmail = new Map(existing.map((c) => [c.email.toLowerCase(), c]));
      let clientsCreated = 0;
      const created: BulkInvoiceResult["invoices"] = [];

      for (const [index, row] of input.rows.entries()) {
        const key = row.clientEmail.toLowerCase();
        let client = byEmail.get(key);
        if (!client) {
          [client] = await tx
            .insert(clients)
            .values({ ownerId, name: row.clientName, email: row.clientEmail, avatarColor: pick(rng, AVATAR_COLORS) })
            .returning();
          if (!client) throw new Error("client insert failed");
          byEmail.set(key, client);
          clientsCreated++;
        }
        const invoice = await insertInvoice(tx, ownerId, client.id, {
          dueDate: row.dueDate,
          items: [{ description: row.description, quantity: 1, unitPriceCents: row.amountCents }],
        });
        if (input.send ?? true) await markSent(tx, ownerId, invoice, client);
        created.push({ row: index + 1, id: invoice.id, number: invoice.number });
      }
      return { invoicesCreated: created.length, clientsCreated, invoices: created };
    });
  }

  /** Records a payment, then fans out the "payment received" event and Slack alert. */
  async function recordPayment(
    ownerId: string,
    id: string,
    opts: { method: "stripe" | "manual"; stripeSessionId?: string },
  ): Promise<Payment> {
    const { payment, invoice, client } = await db.transaction(async (tx) => {
      const row = await tx.query.invoices.findFirst({
        where: and(eq(invoices.id, id), eq(invoices.ownerId, ownerId)),
        with: { client: true },
      });
      if (!row) throw new NotFoundError("Invoice not found");
      if (row.status === "paid") throw new ConflictError("Invoice is already paid");
      if (row.status === "void") throw new ConflictError("Invoice is void");
      const receivedAt = now();
      const [payment] = await tx
        .insert(payments)
        .values({
          invoiceId: row.id,
          amountCents: row.totalCents,
          method: opts.method,
          stripeSessionId: opts.stripeSessionId,
          receivedAt,
        })
        .returning();
      await tx
        .update(invoices)
        .set({ status: "paid", paidAt: receivedAt, sentAt: row.sentAt ?? receivedAt })
        .where(eq(invoices.id, row.id));
      return { payment: payment!, invoice: row, client: row.client };
    });

    eventBus.publish(ownerId, {
      type: "payment.received",
      invoiceId: invoice.id,
      invoiceNumber: invoice.number,
      clientName: client.name,
      amountCents: payment.amountCents,
      method: payment.method,
      receivedAt: payment.receivedAt.toISOString(),
    });
    void notifyPaymentReceived(
      { invoiceNumber: invoice.number, clientName: client.name, amountCents: payment.amountCents, currency: invoice.currency },
      deps.slackWebhookUrl,
    ).then((r) => {
      if (!r.sent && r.reason === "error") console.warn(`[slack] alert failed: ${r.detail}`);
    });

    return {
      id: payment.id,
      invoiceId: payment.invoiceId,
      amountCents: payment.amountCents,
      method: payment.method,
      receivedAt: payment.receivedAt.toISOString(),
    };
  }

  async function revenue(ownerId: string, monthCount: number): Promise<RevenueReport> {
    const months = lastMonths(now(), monthCount);
    const first = `${months[0]}-01`;
    const invoiced = await db
      .select({
        month: sql<string>`to_char(${invoices.issueDate}, 'YYYY-MM')`,
        total: sql<number>`sum(${invoices.totalCents})::int`,
      })
      .from(invoices)
      .where(and(eq(invoices.ownerId, ownerId), inArray(invoices.status, ["sent", "paid"]), gte(invoices.issueDate, first)))
      .groupBy(sql`1`);
    const paid = await db
      .select({
        month: sql<string>`to_char(${payments.receivedAt} at time zone 'UTC', 'YYYY-MM')`,
        total: sql<number>`sum(${payments.amountCents})::int`,
      })
      .from(payments)
      .innerJoin(invoices, eq(invoices.id, payments.invoiceId))
      .where(and(eq(invoices.ownerId, ownerId), gte(payments.receivedAt, new Date(`${first}T00:00:00Z`))))
      .groupBy(sql`1`);
    const inv = new Map(invoiced.map((r) => [r.month, r.total]));
    const pd = new Map(paid.map((r) => [r.month, r.total]));
    return {
      currency: "USD",
      months: months.map((month) => ({ month, invoicedCents: inv.get(month) ?? 0, paidCents: pd.get(month) ?? 0 })),
    };
  }

  async function statement(ownerId: string, clientId: string): Promise<ClientStatement> {
    const client = await ownedClient(db, ownerId, clientId);
    const today = isoDate(now());
    const rows = await db
      .select()
      .from(invoices)
      .where(and(eq(invoices.ownerId, ownerId), eq(invoices.clientId, clientId), ne(invoices.status, "void")))
      .orderBy(asc(invoices.dueDate));
    const [last] = await db
      .select({ at: sql<Date | null>`max(${payments.receivedAt})` })
      .from(payments)
      .innerJoin(invoices, eq(invoices.id, payments.invoiceId))
      .where(eq(invoices.clientId, clientId));
    const open = rows.filter((r) => r.status === "sent");
    const sum = (rs: InvoiceRow[]) => rs.reduce((s, r) => s + r.totalCents, 0);
    return {
      client: toClient(client),
      openInvoices: open.map((r) => toSummary(r, client)),
      outstandingCents: sum(open),
      overdueCents: sum(open.filter((r) => r.dueDate < today)),
      paidCents: sum(rows.filter((r) => r.status === "paid")),
      invoiceCount: rows.length,
      lastPaymentAt: last?.at ? new Date(last.at).toISOString() : null,
    };
  }

  return { list, get, create, send, bulkCreate, recordPayment, revenue, statement };
}

export type InvoiceService = ReturnType<typeof invoiceService>;
