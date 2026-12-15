import { OpenAPIHono, createRoute } from "@hono/zod-openapi";
import {
  ApiError,
  BulkInvoiceInput,
  BulkInvoiceResult,
  CheckoutResult,
  Client,
  ClientList,
  ClientStatement,
  CreateClientInput,
  CreateInvoiceInput,
  DraftReminderInput,
  Integrations,
  Invoice,
  InvoiceList,
  InvoiceStatusFilter,
  Payment,
  RecordPaymentInput,
  Reminder,
  ReminderDraftEvent,
  RevenueReport,
  SERVER_EVENT_TYPES,
  SendReminderInput,
  ServerEvent,
} from "@ledgerly/contract";
import { asc, eq } from "drizzle-orm";
import { createMiddleware } from "hono/factory";
import { streamSSE } from "hono/streaming";
import { z } from "zod";
import { auth } from "./auth";
import { db } from "./db/client";
import { clients, emailOutbox } from "./db/schema";
import { env } from "./env";
import { daysBetween, isoDate } from "./lib/dates";
import { eventBus } from "./lib/event-bus";
import { createLlmProvider, splitSubject } from "./lib/llm";
import { formatCents } from "./lib/money";
import { cryptoRng, seededRng } from "./lib/random";
import { STRIPE_NOT_CONFIGURED_MESSAGE, getStripe } from "./lib/stripe";
import { ConflictError, NotFoundError, invoiceService, toClient } from "./services/invoices";

type SessionUser = { id: string; name: string; email: string };
type AppEnv = { Variables: { user: SessionUser } };

const rng = env.LEDGERLY_SEED ? seededRng(env.LEDGERLY_SEED) : cryptoRng;
const llm = createLlmProvider(env);
const invoicesSvc = invoiceService({ db, rng, now: () => new Date(), slackWebhookUrl: env.SLACK_WEBHOOK_URL });

const errorBody = (code: string, message: string): ApiError => ({ error: { code, message } });

/**
 * streamSSE plus headers that keep proxies from buffering the stream:
 * `no-transform` stops gzip in the Next.js rewrite proxy, and
 * X-Accel-Buffering stops nginx.
 */
const sse: typeof streamSSE = (c, cb, onError) => {
  const res = streamSSE(c, cb, onError);
  res.headers.set("Cache-Control", "no-cache, no-transform");
  res.headers.set("X-Accel-Buffering", "no");
  return res;
};

const requireUser = createMiddleware<AppEnv>(async (c, next) => {
  const session = await auth.api.getSession({ headers: c.req.raw.headers });
  if (!session) return c.json(errorBody("unauthorized", "Sign in to continue"), 401);
  c.set("user", { id: session.user.id, name: session.user.name, email: session.user.email });
  await next();
});

const json = <T extends z.ZodType>(schema: T, description: string) => ({
  content: { "application/json": { schema } },
  description,
});
const errors = {
  400: json(ApiError, "Invalid request"),
  401: json(ApiError, "Not signed in"),
  404: json(ApiError, "Not found"),
  409: json(ApiError, "Conflict"),
} as const;
const IdParam = z.object({ id: z.uuid().openapi({ param: { name: "id", in: "path" } }) });
const security = [{ session: [] }];

export const app = new OpenAPIHono<AppEnv>({
  defaultHook: (result, c) => {
    if (!result.success) {
      return c.json(errorBody("invalid_request", z.prettifyError(result.error)), 400);
    }
  },
});

app.openAPIRegistry.registerComponent("securitySchemes", "session", {
  type: "apiKey",
  in: "cookie",
  name: "better-auth.session_token",
  description: "Session cookie set by POST /api/auth/sign-in/email (Better Auth).",
});

app.onError((err, c) => {
  if (err instanceof NotFoundError) return c.json(errorBody("not_found", err.message), 404);
  if (err instanceof ConflictError) return c.json(errorBody("conflict", err.message), 409);
  console.error(err);
  return c.json(errorBody("internal", "Something went wrong"), 500);
});

// --- Unauthenticated ------------------------------------------------------------

app.get("/api/health", (c) => c.json({ ok: true }));
app.on(["GET", "POST"], "/api/auth/*", (c) => auth.handler(c.req.raw));

// Everything else under /api requires a session, except the Stripe webhook.
app.use("/api/*", async (c, next) => {
  if (c.req.path === "/api/webhooks/stripe" || c.req.path === "/api/openapi.json") return next();
  return requireUser(c, next);
});

// --- Clients ----------------------------------------------------------------------

app.openapi(
  createRoute({
    method: "get",
    path: "/api/clients",
    operationId: "listClients",
    tags: ["clients"],
    security,
    responses: { 200: json(ClientList, "Clients, alphabetical"), 401: errors[401] },
  }),
  async (c) => {
    const rows = await db.query.clients.findMany({
      where: eq(clients.ownerId, c.var.user.id),
      orderBy: asc(clients.name),
    });
    return c.json({ clients: rows.map(toClient) }, 200);
  },
);

app.openapi(
  createRoute({
    method: "post",
    path: "/api/clients",
    operationId: "createClient",
    tags: ["clients"],
    security,
    request: { body: { content: { "application/json": { schema: CreateClientInput } }, required: true } },
    responses: { 201: json(Client, "Created"), 400: errors[400], 401: errors[401] },
  }),
  async (c) => {
    const input = c.req.valid("json");
    const [row] = await db
      .insert(clients)
      .values({ ...input, contactName: input.contactName || null, ownerId: c.var.user.id })
      .returning();
    return c.json(toClient(row!), 201);
  },
);

app.openapi(
  createRoute({
    method: "get",
    path: "/api/clients/{id}/statement",
    operationId: "getClientStatement",
    tags: ["clients"],
    security,
    description: "Account statement for one client: open invoices, outstanding and paid totals, last payment.",
    request: { params: IdParam },
    responses: { 200: json(ClientStatement, "The statement"), 401: errors[401], 404: errors[404] },
  }),
  async (c) => c.json(await invoicesSvc.statement(c.var.user.id, c.req.valid("param").id), 200),
);

// --- Invoices --------------------------------------------------------------------

app.openapi(
  createRoute({
    method: "get",
    path: "/api/invoices",
    operationId: "listInvoices",
    tags: ["invoices"],
    security,
    request: { query: z.object({ status: InvoiceStatusFilter.default("all") }) },
    responses: { 200: json(InvoiceList, "Invoices, newest first, with totals"), 400: errors[400], 401: errors[401] },
  }),
  async (c) => c.json(await invoicesSvc.list(c.var.user.id, c.req.valid("query").status), 200),
);

app.openapi(
  createRoute({
    method: "post",
    path: "/api/invoices",
    operationId: "createInvoice",
    tags: ["invoices"],
    security,
    request: { body: { content: { "application/json": { schema: CreateInvoiceInput } }, required: true } },
    responses: { 201: json(Invoice, "Created"), 400: errors[400], 401: errors[401], 404: errors[404] },
  }),
  async (c) => c.json(await invoicesSvc.create(c.var.user.id, c.req.valid("json")), 201),
);

app.openapi(
  createRoute({
    method: "post",
    path: "/api/invoices/bulk",
    operationId: "bulkCreateInvoices",
    tags: ["invoices"],
    security,
    description: "Create one invoice per row, creating clients by email as needed. All rows succeed or none do.",
    request: { body: { content: { "application/json": { schema: BulkInvoiceInput } }, required: true } },
    responses: { 201: json(BulkInvoiceResult, "Created"), 400: errors[400], 401: errors[401] },
  }),
  async (c) => c.json(await invoicesSvc.bulkCreate(c.var.user.id, c.req.valid("json")), 201),
);

app.openapi(
  createRoute({
    method: "get",
    path: "/api/invoices/{id}",
    operationId: "getInvoice",
    tags: ["invoices"],
    security,
    request: { params: IdParam },
    responses: { 200: json(Invoice, "The invoice"), 401: errors[401], 404: errors[404] },
  }),
  async (c) => c.json(await invoicesSvc.get(c.var.user.id, c.req.valid("param").id), 200),
);

app.openapi(
  createRoute({
    method: "post",
    path: "/api/invoices/{id}/send",
    operationId: "sendInvoice",
    tags: ["invoices"],
    security,
    description: "Mark a draft as sent and queue the invoice email (recorded in the outbox; no mail leaves the app).",
    request: { params: IdParam },
    responses: { 200: json(Invoice, "Sent"), 401: errors[401], 404: errors[404], 409: errors[409] },
  }),
  async (c) => c.json(await invoicesSvc.send(c.var.user.id, c.req.valid("param").id), 200),
);

// --- Payments --------------------------------------------------------------------

app.openapi(
  createRoute({
    method: "post",
    path: "/api/invoices/{id}/checkout",
    operationId: "createCheckout",
    tags: ["payments"],
    security,
    description:
      "Create a Stripe Checkout session (test mode). Returns kind=not_configured when STRIPE_SECRET_KEY is unset.",
    request: { params: IdParam },
    responses: { 200: json(CheckoutResult, "Checkout redirect or not-configured"), 401: errors[401], 404: errors[404], 409: errors[409] },
  }),
  async (c) => {
    const invoice = await invoicesSvc.get(c.var.user.id, c.req.valid("param").id);
    if (invoice.status === "paid") throw new ConflictError("Invoice is already paid");
    const stripe = getStripe();
    if (!stripe) return c.json({ kind: "not_configured" as const, message: STRIPE_NOT_CONFIGURED_MESSAGE }, 200);
    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      customer_email: invoice.client.email,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: invoice.currency.toLowerCase(),
            unit_amount: invoice.totalCents,
            product_data: { name: `Invoice ${invoice.number}` },
          },
        },
      ],
      metadata: { invoiceId: invoice.id, ownerId: c.var.user.id },
      success_url: `${env.WEB_ORIGIN}/invoices/${invoice.id}?checkout=success`,
      cancel_url: `${env.WEB_ORIGIN}/invoices/${invoice.id}?checkout=cancelled`,
    });
    return c.json({ kind: "redirect" as const, url: session.url!, sessionId: session.id }, 200);
  },
);

app.openapi(
  createRoute({
    method: "post",
    path: "/api/invoices/{id}/payments",
    operationId: "recordPayment",
    tags: ["payments"],
    security,
    description: "Record a manual (offline) payment for the full amount.",
    request: {
      params: IdParam,
      body: { content: { "application/json": { schema: RecordPaymentInput } }, required: true },
    },
    responses: { 201: json(Payment, "Recorded"), 401: errors[401], 404: errors[404], 409: errors[409] },
  }),
  async (c) => c.json(await invoicesSvc.recordPayment(c.var.user.id, c.req.valid("param").id, { method: "manual" }), 201),
);

app.post("/api/webhooks/stripe", async (c) => {
  const stripe = getStripe();
  if (!stripe || !env.STRIPE_WEBHOOK_SECRET) return c.json(errorBody("not_configured", STRIPE_NOT_CONFIGURED_MESSAGE), 503);
  const signature = c.req.header("stripe-signature") ?? "";
  let event;
  try {
    event = await stripe.webhooks.constructEventAsync(await c.req.text(), signature, env.STRIPE_WEBHOOK_SECRET);
  } catch {
    return c.json(errorBody("bad_signature", "Invalid Stripe signature"), 400);
  }
  if (event.type === "checkout.session.completed") {
    const s = event.data.object;
    const invoiceId = s.metadata?.invoiceId;
    const ownerId = s.metadata?.ownerId;
    if (invoiceId && ownerId && s.payment_status === "paid") {
      try {
        await invoicesSvc.recordPayment(ownerId, invoiceId, { method: "stripe", stripeSessionId: s.id });
      } catch (err) {
        if (!(err instanceof ConflictError)) throw err;
      }
    }
  }
  return c.json({ received: true });
});
app.openAPIRegistry.registerPath({
  method: "post",
  path: "/api/webhooks/stripe",
  operationId: "stripeWebhook",
  tags: ["payments"],
  description: "Stripe webhook (checkout.session.completed). Verified with STRIPE_WEBHOOK_SECRET.",
  responses: { 200: { description: "Received" }, 400: errors[400], 503: json(ApiError, "Stripe not configured") },
});

// --- Reminders --------------------------------------------------------------------

app.post("/api/invoices/:id/reminders/draft", async (c) => {
  const id = IdParam.shape.id.safeParse(c.req.param("id"));
  const body = DraftReminderInput.safeParse(await c.req.json().catch(() => ({})));
  if (!id.success || !body.success) return c.json(errorBody("invalid_request", "Invalid request"), 400);
  const invoice = await invoicesSvc.get(c.var.user.id, id.data);
  const today = isoDate(new Date());
  const ctx = {
    senderName: c.var.user.name,
    clientName: invoice.client.name,
    contactName: (await db.query.clients.findFirst({ where: eq(clients.id, invoice.client.id) }))?.contactName ?? null,
    invoiceNumber: invoice.number,
    amount: formatCents(invoice.totalCents, invoice.currency),
    dueDate: invoice.dueDate,
    daysOverdue: Math.max(0, daysBetween(invoice.dueDate, today)),
    tone: body.data.tone,
  };
  return sse(c, async (stream) => {
    const write = (e: ReminderDraftEvent) => stream.writeSSE({ event: e.type, data: JSON.stringify(e) });
    const abort = new AbortController();
    stream.onAbort(() => abort.abort());
    let text = "";
    try {
      for await (const chunk of llm.streamReminder(ctx, abort.signal)) {
        text += chunk;
        await write({ type: "token", text: chunk });
      }
      await write({ type: "done", ...splitSubject(text), provider: llm.kind });
    } catch (err) {
      await write({ type: "error", message: err instanceof Error ? err.message : "Reminder draft failed" });
    }
  });
});
app.openAPIRegistry.registerPath({
  method: "post",
  path: "/api/invoices/{id}/reminders/draft",
  operationId: "draftReminder",
  tags: ["reminders"],
  security,
  description:
    "Stream an AI-drafted reminder email as server-sent events. Each message is `event: <type>` with JSON `data` matching ReminderDraftEvent: token* then done (or error).",
  request: { params: IdParam, body: { content: { "application/json": { schema: DraftReminderInput } } } },
  responses: {
    200: { description: "SSE stream of ReminderDraftEvent", content: { "text/event-stream": { schema: ReminderDraftEvent } } },
    401: errors[401],
    404: errors[404],
  },
});

app.openapi(
  createRoute({
    method: "post",
    path: "/api/invoices/{id}/reminders",
    operationId: "sendReminder",
    tags: ["reminders"],
    security,
    description: "Send a reminder email (recorded in the outbox; no mail leaves the app).",
    request: { params: IdParam, body: { content: { "application/json": { schema: SendReminderInput } }, required: true } },
    responses: { 201: json(Reminder, "Queued"), 401: errors[401], 404: errors[404], 409: errors[409] },
  }),
  async (c) => {
    const invoice = await invoicesSvc.get(c.var.user.id, c.req.valid("param").id);
    if (invoice.status !== "sent") throw new ConflictError("Only sent, unpaid invoices can be reminded");
    const input = c.req.valid("json");
    const [row] = await db
      .insert(emailOutbox)
      .values({ ownerId: c.var.user.id, invoiceId: invoice.id, kind: "reminder", to: invoice.client.email, ...input })
      .returning();
    return c.json(
      { id: row!.id, invoiceId: invoice.id, to: row!.to, subject: row!.subject, sentAt: row!.createdAt.toISOString() },
      201,
    );
  },
);

// --- Reports, integrations ------------------------------------------------------------

app.openapi(
  createRoute({
    method: "get",
    path: "/api/reports/revenue",
    operationId: "getRevenueReport",
    tags: ["reports"],
    security,
    request: { query: z.object({ months: z.coerce.number().int().min(1).max(24).default(6) }) },
    responses: { 200: json(RevenueReport, "Invoiced and paid totals per month, oldest first"), 401: errors[401] },
  }),
  async (c) => c.json(await invoicesSvc.revenue(c.var.user.id, c.req.valid("query").months), 200),
);

app.openapi(
  createRoute({
    method: "get",
    path: "/api/integrations",
    operationId: "getIntegrations",
    tags: ["settings"],
    security,
    responses: { 200: json(Integrations, "Which optional integrations are configured"), 401: errors[401] },
  }),
  (c) =>
    c.json(
      {
        stripe: { configured: getStripe() !== null },
        slack: { configured: Boolean(env.SLACK_WEBHOOK_URL) },
        llm: { provider: llm.kind, model: llm.model },
      },
      200,
    ),
);

// --- Live events -------------------------------------------------------------------------

app.get("/api/events", (c) => {
  const userId = c.var.user.id;
  return sse(c, async (stream) => {
    const queue: ServerEvent[] = [];
    let wake: (() => void) | null = null;
    const unsubscribe = eventBus.subscribe(userId, (e) => {
      queue.push(e);
      wake?.();
    });
    stream.onAbort(() => {
      unsubscribe();
      wake?.();
    });
    await stream.writeSSE({ event: "ready", data: JSON.stringify({ types: SERVER_EVENT_TYPES }) });
    while (!stream.aborted) {
      const event = queue.shift();
      if (event) {
        await stream.writeSSE({ event: event.type, data: JSON.stringify(event) });
        continue;
      }
      await Promise.race([
        new Promise<void>((r) => (wake = r)),
        new Promise<void>((r) => setTimeout(r, 15_000)),
      ]);
      wake = null;
      if (queue.length === 0 && !stream.aborted) await stream.write(": keep-alive\n\n");
    }
    unsubscribe();
  });
});
app.openAPIRegistry.registerPath({
  method: "get",
  path: "/api/events",
  operationId: "streamEvents",
  tags: ["events"],
  security,
  description:
    "Live server-sent events for the signed-in user. First `event: ready`, then one message per ServerEvent with `event: <type>` and JSON `data`.",
  responses: {
    200: { description: "SSE stream of ServerEvent", content: { "text/event-stream": { schema: ServerEvent } } },
    401: errors[401],
  },
});

// --- Spec ----------------------------------------------------------------------------------

export const openApiConfig = {
  openapi: "3.1.0",
  info: {
    title: "Ledgerly API",
    version: "1.0.0",
    description:
      "Fictional invoicing API used to demo and test Ditto's simulator generation. Auth routes under /api/auth/* are served by Better Auth and are not listed here.",
  },
} as const;

app.doc31("/api/openapi.json", openApiConfig);

export function openApiDocument() {
  return app.getOpenAPI31Document(openApiConfig);
}

