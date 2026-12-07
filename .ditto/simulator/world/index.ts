/**
 * The simulated Ledgerly world: one fictional studio, its clients, invoices,
 * payments and reminders, built from the fixtures and a scenario, and the
 * operations the API performs on them.
 *
 * Behaviour mirrors apps/api/src/services/invoices.ts (filters, totals,
 * conflict rules, event fan-out). Pure helpers are imported from the API
 * itself so they cannot drift: invoice numbers, money, months.
 */
import type {
  BulkInvoiceInput,
  BulkInvoiceResult,
  Client,
  CreateClientInput,
  CreateInvoiceInput,
  Integrations,
  Invoice,
  InvoiceList,
  InvoiceStatus,
  InvoiceStatusFilter,
  InvoiceSummary,
  LineItem,
  LineItemInput,
  Payment,
  Reminder,
  RevenueReport,
  ServerEvent,
} from "@ledgerly/contract";
import { addDays, isoDate, lastMonths } from "../../../apps/api/src/lib/dates";
import { formatCents, lineTotal } from "../../../apps/api/src/lib/money";
import { AVATAR_COLORS, invoiceNumber, pick, type Rng } from "../../../apps/api/src/lib/random";
import { FLAG_KEYS } from "../../../apps/web/src/lib/flags/registry";
import businessJson from "../fixtures/business.json";
import catalogJson from "../fixtures/catalog.json";
import clientsJson from "../fixtures/clients.json";
import invoicesJson from "../fixtures/invoices.json";
import { type BaseWorld, readConfig } from "../runtime/server";
import { hashString, mulberry32, seededUuid } from "../runtime/core";
import { BusinessFile, CatalogFile, ClientsFile, InvoicesFile, ScenarioFile } from "./schema";
import { SCENARIOS } from "./scenarios";

export class NotFoundError extends Error {}
export class ConflictError extends Error {}

export interface SimUser {
  id: string;
  name: string;
  email: string;
  password: string;
  createdAt: string;
}

interface InvoiceRow {
  id: string;
  key: string;
  number: string;
  status: InvoiceStatus;
  clientId: string;
  currency: string;
  issueDate: string;
  dueDate: string;
  totalCents: number;
  notes: string | null;
  sentAt: string | null;
  paidAt: string | null;
  createdAt: string;
  items: LineItem[];
}

interface StoredReminder extends Reminder {
  body: string;
}

export interface World extends BaseWorld {
  user: SimUser;
  signedIn: boolean;
  sessionId: string;
  integrations: Integrations;
  clients: Client[];
  invoices: InvoiceRow[];
  payments: Payment[];
  reminders: StoredReminder[];
  /** Invoice and reminder emails the API would put in its outbox. */
  outbox: { kind: "invoice" | "reminder"; invoiceId: string; to: string; subject: string; createdAt: string }[];
  /** Seeded stream for values the API would draw at random (numbers, ids, colors). */
  rng: Rng;
  random: () => number;
  listeners: Set<(e: ServerEvent) => void>;
  /** Timers started by scripted streams, cancelled when the world is replaced. */
  timers: Set<ReturnType<typeof setTimeout>>;
}

const business = BusinessFile.parse(businessJson);
const fixtureClients = ClientsFile.parse(clientsJson).clients;
const fixtureInvoices = InvoicesFile.parse(invoicesJson).invoices;
const catalog = CatalogFile.parse(catalogJson);

const iso = (d: Date) => d.toISOString();

/** A stable id for a fixture entity: same seed and key, same UUID. */
function fixtureId(seed: number, key: string): string {
  return seededUuid(mulberry32(seed ^ hashString(key)));
}

function resolveScenario(name: string): ScenarioFile {
  const chain: ScenarioFile[] = [];
  let current: string | undefined = name;
  while (current) {
    const s: ScenarioFile | undefined = SCENARIOS[current];
    if (!s) throw new Error(`[ditto-sim] unknown scenario ${current}`);
    chain.unshift(s);
    current = s.extends;
  }
  return Object.assign({}, ...chain) as ScenarioFile;
}

export function createWorld(scenario: string, id: string): World {
  const config = readConfig();
  const seed = config.determinism.seed;
  const s = resolveScenario(scenario);
  const now = new Date();
  const random = mulberry32(seed ^ hashString(`world:${scenario}`));
  const rng: Rng = (max) => Math.floor(random() * max);

  const owner = s.user === undefined || s.user === "owner" ? business.owner : s.user;
  const user: SimUser = {
    id: fixtureId(seed, `user:${owner.email}`),
    name: owner.name,
    email: owner.email,
    password: owner.password,
    createdAt: iso(addDays(now, -owner.createdDaysAgo)),
  };

  const flags: Record<string, boolean> = {};
  for (const [k, v] of Object.entries(s.flags ?? {})) {
    if (!(FLAG_KEYS as readonly string[]).includes(k)) throw new Error(`[ditto-sim] scenario ${scenario}: ${k} is not a registry flag`);
    flags[k] = v;
  }

  const world: World = {
    id,
    scenario,
    overrides: [],
    latencyMs: 0,
    flags,
    user,
    signedIn: s.signedIn ?? true,
    sessionId: fixtureId(seed, `session:${id}`),
    integrations: s.integrations ?? {
      stripe: { configured: false },
      slack: { configured: false },
      llm: { provider: "template", model: null },
    },
    clients: [],
    invoices: [],
    payments: [],
    reminders: [],
    outbox: [],
    rng,
    random,
    listeners: new Set(),
    timers: new Set(),
  };

  if (s.data === "fixtures") loadFixtures(world, seed, now);
  else if (s.data === "generated") generate(world, seed, now, s.generate ?? { clients: 48, invoices: 420, months: 24 });
  return world;
}

function loadFixtures(world: World, seed: number, now: Date): void {
  const byKey = new Map<string, Client>();
  for (const c of fixtureClients) {
    const client: Client = {
      id: fixtureId(seed, `client:${c.key}`),
      name: c.name,
      contactName: c.contactName,
      email: c.email,
      avatarColor: c.avatarColor,
      createdAt: iso(addDays(now, -c.createdDaysAgo)),
    };
    byKey.set(c.key, client);
    world.clients.push(client);
  }
  const numbers = seededRng(seed ^ hashString("invoice-numbers"));
  for (const f of fixtureInvoices) {
    const client = byKey.get(f.client);
    if (!client) throw new Error(`[ditto-sim] invoice ${f.key}: unknown client ${f.client}`);
    const issued = addDays(now, -f.issuedDaysAgo);
    const row = invoiceRow(world, {
      id: fixtureId(seed, `invoice:${f.key}`),
      key: f.key,
      number: invoiceNumber(numbers, issued),
      clientId: client.id,
      issued,
      dueDate: isoDate(addDays(issued, f.termsDays)),
      items: f.items.map((item, i) => ({ id: fixtureId(seed, `item:${f.key}:${i}`), ...item })),
      notes: f.notes ?? null,
    });
    if (f.status !== "draft") markSent(world, row, client, issued);
    if (f.status === "paid") {
      const paidAt = addDays(issued, f.paidAfterDays ?? 0);
      row.status = "paid";
      row.paidAt = iso(paidAt);
      world.payments.push({
        id: fixtureId(seed, `payment:${f.key}`),
        invoiceId: row.id,
        amountCents: row.totalCents,
        method: f.method ?? "manual",
        receivedAt: iso(paidAt),
      });
    }
    for (const [i, daysAgo] of (f.remindersDaysAgo ?? []).entries()) {
      world.reminders.push({
        id: fixtureId(seed, `reminder:${f.key}:${i}`),
        invoiceId: row.id,
        to: client.email,
        subject: `Friendly reminder: invoice ${row.number}`,
        body: `A reminder that invoice ${row.number} is due.`,
        sentAt: iso(addDays(now, -daysAgo)),
      });
    }
  }
}

/** The large-account world: built from the seed, never committed. */
function generate(world: World, seed: number, now: Date, g: { clients: number; invoices: number; months: number }): void {
  const r = mulberry32(seed ^ hashString("large-account"));
  const ri = (max: number) => Math.floor(r() * max);
  const used = new Set<string>();
  for (let i = 0; i < g.clients; i++) {
    let name = "";
    for (let tries = 0; tries < 50 && (!name || used.has(name)); tries++) {
      name = `${pick(ri, catalog.prefixes)} ${pick(ri, catalog.suffixes)}`;
    }
    if (used.has(name)) name = `${name} ${i + 1}`;
    used.add(name);
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
    world.clients.push({
      id: fixtureId(seed, `gen-client:${i}`),
      name,
      contactName: ri(5) === 0 ? null : pick(ri, catalog.contacts),
      email: `billing@${slug}.example.com`,
      avatarColor: pick(ri, AVATAR_COLORS),
      createdAt: iso(addDays(now, -(g.months * 31 + 30 - i))),
    });
  }
  const numbers = seededRng(seed ^ hashString("large-account-numbers"));
  const span = g.months * 30;
  for (let i = 0; i < g.invoices; i++) {
    const client = world.clients[ri(world.clients.length)]!;
    const daysAgo = Math.floor(((g.invoices - i) / g.invoices) * span);
    const issued = addDays(now, -daysAgo);
    const work = pick(ri, catalog.work);
    const items: LineItem[] = [{ id: fixtureId(seed, `gen-item:${i}`), description: work[0], quantity: work[1], unitPriceCents: work[2] }];
    const terms = ri(4) === 0 ? 14 : 30;
    const row = invoiceRow(world, {
      id: fixtureId(seed, `gen-invoice:${i}`),
      key: `gen-${i}`,
      number: invoiceNumber(numbers, issued),
      clientId: client.id,
      issued,
      dueDate: isoDate(addDays(issued, terms)),
      items,
      notes: null,
    });
    if (daysAgo <= 3 && ri(2) === 0) continue; // a few fresh drafts
    markSent(world, row, client, issued);
    // Long-past invoices are paid; recent ones are a realistic mix of open,
    // overdue and paid.
    const paid =
      daysAgo > terms + 45 ? ri(80) !== 0 : daysAgo > terms ? ri(4) !== 0 : daysAgo > 10 ? ri(2) === 0 : ri(6) === 0;
    if (paid) {
      const paidAt = addDays(issued, Math.min(daysAgo, 5 + ri(terms + 10)));
      row.status = "paid";
      row.paidAt = iso(paidAt);
      world.payments.push({
        id: fixtureId(seed, `gen-payment:${i}`),
        invoiceId: row.id,
        amountCents: row.totalCents,
        method: ri(3) === 0 ? "manual" : "stripe",
        receivedAt: iso(paidAt),
      });
    }
  }
}

/** The API's seeded RNG contract: an integer in [0, max). */
function seededRng(seed: number): Rng {
  const r = mulberry32(seed);
  return (max) => Math.floor(r() * max);
}

function invoiceRow(
  world: World,
  f: { id: string; key: string; number: string; clientId: string; issued: Date; dueDate: string; items: LineItem[]; notes: string | null },
): InvoiceRow {
  const row: InvoiceRow = {
    id: f.id,
    key: f.key,
    number: f.number,
    status: "draft",
    clientId: f.clientId,
    currency: "USD",
    issueDate: isoDate(f.issued),
    dueDate: f.dueDate,
    totalCents: lineTotal(f.items),
    notes: f.notes,
    sentAt: null,
    paidAt: null,
    createdAt: iso(f.issued),
    items: f.items,
  };
  world.invoices.push(row);
  return row;
}

// --- Reads ---------------------------------------------------------------------------------

function clientOf(world: World, row: InvoiceRow): Client {
  const c = world.clients.find((x) => x.id === row.clientId);
  if (!c) throw new Error(`[ditto-sim] invoice ${row.number} has no client`);
  return c;
}

export function summary(world: World, row: InvoiceRow): InvoiceSummary {
  const c = clientOf(world, row);
  return {
    id: row.id,
    number: row.number,
    status: row.status,
    client: { id: c.id, name: c.name, email: c.email, avatarColor: c.avatarColor },
    currency: row.currency,
    issueDate: row.issueDate,
    dueDate: row.dueDate,
    totalCents: row.totalCents,
    sentAt: row.sentAt,
    paidAt: row.paidAt,
    createdAt: row.createdAt,
  };
}

function findInvoice(world: World, id: string): InvoiceRow {
  const row = world.invoices.find((i) => i.id === id);
  if (!row) throw new NotFoundError("Invoice not found");
  return row;
}

export function findInvoiceByKeyOrNumber(world: World, ref: string): InvoiceRow | undefined {
  return world.invoices.find((i) => i.key === ref || i.number === ref || i.id === ref);
}

/** mirrors: apps/api/src/services/invoices.ts list() */
export function listInvoices(world: World, filter: InvoiceStatusFilter): InvoiceList {
  const today = isoDate(new Date());
  const rows = world.invoices.filter((i) => {
    if (filter === "overdue") return i.status === "sent" && i.dueDate < today;
    if (filter === "all") return i.status !== "void";
    return i.status === filter;
  });
  rows.sort((a, b) => b.issueDate.localeCompare(a.issueDate) || b.createdAt.localeCompare(a.createdAt));
  const since = iso(addDays(new Date(), -30));
  const sent = world.invoices.filter((i) => i.status === "sent");
  return {
    invoices: rows.map((r) => summary(world, r)),
    totals: {
      outstandingCents: sent.reduce((s, i) => s + i.totalCents, 0),
      overdueCents: sent.filter((i) => i.dueDate < today).reduce((s, i) => s + i.totalCents, 0),
      paidLast30DaysCents: world.payments.filter((p) => p.receivedAt >= since).reduce((s, p) => s + p.amountCents, 0),
    },
  };
}

/** mirrors: apps/api/src/services/invoices.ts get() */
export function getInvoice(world: World, id: string): Invoice {
  const row = findInvoice(world, id);
  return {
    ...summary(world, row),
    notes: row.notes,
    items: row.items,
    remindersSent: world.reminders.filter((r) => r.invoiceId === row.id).length,
  };
}

/** mirrors: GET /api/clients (alphabetical) */
export function listClients(world: World): Client[] {
  return [...world.clients].sort((a, b) => a.name.localeCompare(b.name));
}

// --- Writes --------------------------------------------------------------------------------

/** mirrors: POST /api/clients */
export function createClient(world: World, input: CreateClientInput): Client {
  const client: Client = {
    id: seededUuid(world.random),
    name: input.name,
    contactName: input.contactName || null,
    email: input.email,
    avatarColor: input.avatarColor,
    createdAt: iso(new Date()),
  };
  world.clients.push(client);
  return client;
}

function markSent(world: World, row: InvoiceRow, client: Client, at: Date): void {
  row.status = "sent";
  row.sentAt = iso(at);
  world.outbox.push({
    kind: "invoice",
    invoiceId: row.id,
    to: client.email,
    subject: `Invoice ${row.number} (${formatCents(row.totalCents, row.currency)})`,
    createdAt: iso(at),
  });
}

function insertInvoice(world: World, clientId: string, input: { dueDate: string; notes?: string; items: LineItemInput[] }) {
  const issued = new Date();
  let number = invoiceNumber(world.rng, issued);
  for (let attempt = 0; attempt < 8 && world.invoices.some((i) => i.number === number); attempt++) {
    number = invoiceNumber(world.rng, issued);
  }
  if (world.invoices.some((i) => i.number === number)) throw new ConflictError("Could not allocate a unique invoice number");
  return invoiceRow(world, {
    id: seededUuid(world.random),
    key: number,
    number,
    clientId,
    issued,
    dueDate: input.dueDate,
    items: input.items.map((item) => ({ id: seededUuid(world.random), ...item })),
    notes: input.notes ?? null,
  });
}

/** mirrors: apps/api/src/services/invoices.ts create() */
export function createInvoice(world: World, input: CreateInvoiceInput): Invoice {
  const client = world.clients.find((c) => c.id === input.clientId);
  if (!client) throw new NotFoundError("Client not found");
  const row = insertInvoice(world, client.id, input);
  if (input.send) markSent(world, row, client, new Date());
  return getInvoice(world, row.id);
}

/** mirrors: apps/api/src/services/invoices.ts send() */
export function sendInvoice(world: World, id: string): Invoice {
  const row = findInvoice(world, id);
  if (row.status !== "draft") throw new ConflictError(`Invoice is already ${row.status}`);
  markSent(world, row, clientOf(world, row), new Date());
  return getInvoice(world, id);
}

/** mirrors: apps/api/src/services/invoices.ts bulkCreate() */
export function bulkCreate(world: World, input: BulkInvoiceInput): BulkInvoiceResult {
  let clientsCreated = 0;
  const created: BulkInvoiceResult["invoices"] = [];
  for (const [index, r] of input.rows.entries()) {
    let client = world.clients.find((c) => c.email.toLowerCase() === r.clientEmail.toLowerCase());
    if (!client) {
      client = {
        id: seededUuid(world.random),
        name: r.clientName,
        contactName: null,
        email: r.clientEmail,
        avatarColor: pick(world.rng, AVATAR_COLORS),
        createdAt: iso(new Date()),
      };
      world.clients.push(client);
      clientsCreated++;
    }
    const row = insertInvoice(world, client.id, {
      dueDate: r.dueDate,
      items: [{ description: r.description, quantity: 1, unitPriceCents: r.amountCents }],
    });
    if (input.send ?? true) markSent(world, row, client, new Date());
    created.push({ row: index + 1, id: row.id, number: row.number });
  }
  return { invoicesCreated: created.length, clientsCreated, invoices: created };
}

/** mirrors: apps/api/src/services/invoices.ts recordPayment(), including the event fan-out */
export function recordPayment(world: World, id: string, method: "stripe" | "manual"): Payment {
  const row = findInvoice(world, id);
  if (row.status === "paid") throw new ConflictError("Invoice is already paid");
  if (row.status === "void") throw new ConflictError("Invoice is void");
  const receivedAt = iso(new Date());
  const payment: Payment = { id: seededUuid(world.random), invoiceId: row.id, amountCents: row.totalCents, method, receivedAt };
  world.payments.push(payment);
  row.status = "paid";
  row.paidAt = receivedAt;
  row.sentAt = row.sentAt ?? receivedAt;
  publish(world, {
    type: "payment.received",
    invoiceId: row.id,
    invoiceNumber: row.number,
    clientName: clientOf(world, row).name,
    amountCents: payment.amountCents,
    method,
    receivedAt,
  });
  return payment;
}

/** mirrors: POST /api/invoices/{id}/reminders */
export function sendReminder(world: World, id: string, input: { subject: string; body: string }): Reminder {
  const row = findInvoice(world, id);
  if (row.status !== "sent") throw new ConflictError("Only sent, unpaid invoices can be reminded");
  const to = clientOf(world, row).email;
  const reminder: StoredReminder = { id: seededUuid(world.random), invoiceId: row.id, to, subject: input.subject, body: input.body, sentAt: iso(new Date()) };
  world.reminders.push(reminder);
  world.outbox.push({ kind: "reminder", invoiceId: row.id, to, subject: input.subject, createdAt: reminder.sentAt });
  return { id: reminder.id, invoiceId: reminder.invoiceId, to: reminder.to, subject: reminder.subject, sentAt: reminder.sentAt };
}

/** mirrors: apps/api/src/services/invoices.ts revenue() */
export function revenue(world: World, monthCount: number): RevenueReport {
  const months = lastMonths(new Date(), monthCount);
  const invoiced = new Map<string, number>();
  const paid = new Map<string, number>();
  for (const i of world.invoices) {
    if (i.status !== "sent" && i.status !== "paid") continue;
    const m = i.issueDate.slice(0, 7);
    invoiced.set(m, (invoiced.get(m) ?? 0) + i.totalCents);
  }
  for (const p of world.payments) {
    const m = p.receivedAt.slice(0, 7);
    paid.set(m, (paid.get(m) ?? 0) + p.amountCents);
  }
  return {
    currency: "USD",
    months: months.map((month) => ({ month, invoicedCents: invoiced.get(month) ?? 0, paidCents: paid.get(month) ?? 0 })),
  };
}

/** Context for the reminder draft, exactly as the API builds it. */
export function reminderContext(world: World, id: string) {
  const invoice = getInvoice(world, id);
  const client = world.clients.find((c) => c.id === invoice.client.id)!;
  const today = isoDate(new Date());
  const days = Math.round((Date.parse(today) - Date.parse(invoice.dueDate)) / 86_400_000);
  return {
    senderName: world.user.name,
    clientName: invoice.client.name,
    contactName: client.contactName,
    invoiceNumber: invoice.number,
    amount: formatCents(invoice.totalCents, invoice.currency),
    dueDate: invoice.dueDate,
    daysOverdue: Math.max(0, days),
  };
}

// --- Events --------------------------------------------------------------------------------

export function subscribe(world: World, listener: (e: ServerEvent) => void): () => void {
  world.listeners.add(listener);
  return () => world.listeners.delete(listener);
}

export function publish(world: World, event: ServerEvent): void {
  for (const l of world.listeners) l(event);
}

/** A JSON snapshot for assertions (window.__dittoSim.state()). */
export function snapshot(world: World) {
  return {
    scenario: world.scenario,
    user: { id: world.user.id, name: world.user.name, email: world.user.email },
    signedIn: world.signedIn,
    flags: world.flags,
    integrations: world.integrations,
    clients: world.clients.length,
    invoices: Object.fromEntries(
      (["draft", "sent", "paid", "void"] as const).map((s) => [s, world.invoices.filter((i) => i.status === s).length]),
    ),
    payments: world.payments.length,
    reminders: world.reminders.length,
    outbox: world.outbox.length,
    // Newest first, so a generated world's open invoices are listed too.
    invoiceRefs: [...world.invoices]
      .reverse()
      .slice(0, 60)
      .map((i) => ({ key: i.key, id: i.id, number: i.number, status: i.status, dueDate: i.dueDate })),
  };
}
