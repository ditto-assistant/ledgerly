/**
 * THE API SEAM. Every request from Ledgerly's web app to its backend goes
 * through `createLedgerlyApi` in this file: JSON endpoints (via the
 * OpenAPI-generated `openapi-fetch` client), Better Auth endpoints, the
 * streamed reminder draft, and the live events stream.
 *
 * `server.ts` and `browser.ts` only choose the base URL and headers. Every
 * response is validated with the Zod schemas from @ledgerly/contract; never
 * loosen a schema to make a response pass.
 */
import {
  BulkInvoiceResult,
  CheckoutResult,
  Client,
  ClientList,
  ClientStatement,
  Integrations,
  Invoice,
  InvoiceList,
  Payment,
  Reminder,
  ReminderDraftEvent,
  RevenueReport,
  SERVER_EVENT_TYPES,
  ServerEvent,
  Session,
  type BulkInvoiceInput,
  type CreateClientInput,
  type CreateInvoiceInput,
  type InvoiceStatusFilter,
  type ReminderTone,
  type SendReminderInput,
  type paths,
} from "@ledgerly/contract";
import createClient from "openapi-fetch";
import type { z } from "zod";

export interface Transport {
  /** Origin of the API ("" in the browser: same origin through the /api rewrite). */
  baseUrl: string;
  /** Extra headers per request, e.g. the forwarded session cookie on the server. */
  headers?: () => Promise<Record<string, string>> | Record<string, string>;
  fetch?: typeof fetch;
}

export class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "ApiRequestError";
  }
}

type Result = { data?: unknown; error?: unknown; response: Response };

function unwrap<S extends z.ZodType>(schema: S, result: Result): z.infer<S> {
  if (!result.response.ok || result.error !== undefined) {
    const err = result.error as { error?: { code?: string; message?: string } } | undefined;
    throw new ApiRequestError(
      result.response.status,
      err?.error?.code ?? "http_error",
      err?.error?.message ?? `Request failed (${result.response.status})`,
    );
  }
  return schema.parse(result.data);
}

/** Minimal SSE frame parser for fetch() response bodies. */
export async function* parseSSE(body: ReadableStream<Uint8Array>): AsyncGenerator<{ event: string; data: string }> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n");
    let sep: number;
    while ((sep = buffer.indexOf("\n\n")) >= 0) {
      const frame = buffer.slice(0, sep);
      buffer = buffer.slice(sep + 2);
      let event = "message";
      const data: string[] = [];
      for (const line of frame.split("\n")) {
        if (line.startsWith("event:")) event = line.slice(6).trim();
        else if (line.startsWith("data:")) data.push(line.slice(5).replace(/^ /, ""));
      }
      if (data.length) yield { event, data: data.join("\n") };
    }
  }
}

export function createLedgerlyApi(transport: Transport) {
  const doFetch = transport.fetch ?? ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, init));
  const http = createClient<paths>({ baseUrl: transport.baseUrl, fetch: (req) => doFetch(req) });
  http.use({
    async onRequest({ request }) {
      for (const [k, v] of Object.entries((await transport.headers?.()) ?? {})) request.headers.set(k, v);
      return request;
    },
  });

  async function raw(path: string, init: RequestInit = {}): Promise<Response> {
    const headers = new Headers(init.headers);
    for (const [k, v] of Object.entries((await transport.headers?.()) ?? {})) headers.set(k, v);
    return doFetch(`${transport.baseUrl}${path}`, { ...init, headers, cache: "no-store" });
  }

  async function authPost(path: string, body: unknown): Promise<void> {
    const res = await raw(`/api/auth/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { message?: string; code?: string };
      throw new ApiRequestError(res.status, err.code ?? "auth_error", err.message ?? "Authentication failed");
    }
  }

  return {
    auth: {
      async getSession(): Promise<Session> {
        const res = await raw("/api/auth/get-session");
        if (!res.ok) return null;
        return Session.parse(await res.json());
      },
      signIn: (email: string, password: string) => authPost("sign-in/email", { email, password }),
      signUp: (name: string, email: string, password: string) => authPost("sign-up/email", { name, email, password }),
      signOut: () => authPost("sign-out", {}),
    },

    clients: {
      list: async () => unwrap(ClientList, await http.GET("/api/clients")).clients,
      create: async (body: CreateClientInput) => unwrap(Client, await http.POST("/api/clients", { body })),
      statement: async (id: string) =>
        unwrap(ClientStatement, await http.GET("/api/clients/{id}/statement", { params: { path: { id } } })),
    },

    invoices: {
      list: async (status: InvoiceStatusFilter = "all") =>
        unwrap(InvoiceList, await http.GET("/api/invoices", { params: { query: { status } } })),
      get: async (id: string) => unwrap(Invoice, await http.GET("/api/invoices/{id}", { params: { path: { id } } })),
      create: async (body: CreateInvoiceInput) =>
        unwrap(Invoice, await http.POST("/api/invoices", { body: { send: false, ...body } })),
      bulkCreate: async (body: BulkInvoiceInput) =>
        unwrap(BulkInvoiceResult, await http.POST("/api/invoices/bulk", { body: { send: true, ...body } })),
      send: async (id: string) =>
        unwrap(Invoice, await http.POST("/api/invoices/{id}/send", { params: { path: { id } } })),
      checkout: async (id: string) =>
        unwrap(CheckoutResult, await http.POST("/api/invoices/{id}/checkout", { params: { path: { id } } })),
      recordPayment: async (id: string) =>
        unwrap(
          Payment,
          await http.POST("/api/invoices/{id}/payments", { params: { path: { id } }, body: { method: "manual" } }),
        ),
      sendReminder: async (id: string, body: SendReminderInput) =>
        unwrap(Reminder, await http.POST("/api/invoices/{id}/reminders", { params: { path: { id } }, body })),
      /** Streams the AI-drafted reminder (token events, then done). */
      async *draftReminder(id: string, tone: ReminderTone, signal?: AbortSignal): AsyncGenerator<ReminderDraftEvent> {
        const res = await raw(`/api/invoices/${encodeURIComponent(id)}/reminders/draft`, {
          method: "POST",
          headers: { "content-type": "application/json", accept: "text/event-stream" },
          body: JSON.stringify({ tone }),
          signal,
        });
        if (!res.ok || !res.body) throw new ApiRequestError(res.status, "stream_error", "Could not draft reminder");
        for await (const frame of parseSSE(res.body)) yield ReminderDraftEvent.parse(JSON.parse(frame.data));
      },
    },

    reports: {
      revenue: async (months = 6) =>
        unwrap(RevenueReport, await http.GET("/api/reports/revenue", { params: { query: { months } } })),
    },

    integrations: {
      get: async () => unwrap(Integrations, await http.GET("/api/integrations")),
    },

    events: {
      /** Live server events (browser only). Returns an unsubscribe function. */
      subscribe(onEvent: (event: ServerEvent) => void, onStatus?: (connected: boolean) => void): () => void {
        const source = new EventSource(`${transport.baseUrl}/api/events`, { withCredentials: true });
        source.addEventListener("ready", () => onStatus?.(true));
        source.onerror = () => onStatus?.(false);
        for (const type of SERVER_EVENT_TYPES) {
          source.addEventListener(type, (msg) => {
            const parsed = ServerEvent.safeParse(JSON.parse((msg as MessageEvent<string>).data));
            if (parsed.success) onEvent(parsed.data);
            else console.error("[events] invalid event", parsed.error);
          });
        }
        return () => source.close();
      },
    },
  };
}

export type LedgerlyApi = ReturnType<typeof createLedgerlyApi>;
