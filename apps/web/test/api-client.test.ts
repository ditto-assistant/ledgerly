import { describe, expect, it } from "vitest";
import { ApiRequestError, createLedgerlyApi, parseSSE } from "@/lib/api/client";

const client = {
  id: "6f1c1b7e-3a0e-4d2b-9f5e-2f6c1b7e3a0e",
  name: "Copperline Bakery",
  contactName: null,
  email: "accounts@copperline-bakery.example.org",
  avatarColor: "#0F766E",
  createdAt: "2026-06-01T00:00:00.000Z",
};

function fakeFetch(handler: (req: Request) => Response) {
  const seen: Request[] = [];
  const f = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = input instanceof Request ? input : new Request(String(input), init);
    seen.push(req);
    return handler(req);
  }) as typeof fetch;
  return { f, seen };
}

describe("API seam", () => {
  it("sends requests to the base URL with transport headers and validates the response", async () => {
    const { f, seen } = fakeFetch(() => Response.json({ clients: [client] }));
    const api = createLedgerlyApi({ baseUrl: "http://api.test", headers: () => ({ cookie: "a=b" }), fetch: f });
    expect(await api.clients.list()).toEqual([client]);
    expect(seen[0]?.url).toBe("http://api.test/api/clients");
    expect(seen[0]?.headers.get("cookie")).toBe("a=b");
  });

  it("rejects a response that does not match the contract", async () => {
    const { f } = fakeFetch(() => Response.json({ clients: [{ ...client, avatarColor: "teal" }] }));
    const api = createLedgerlyApi({ baseUrl: "http://api.test", fetch: f });
    await expect(api.clients.list()).rejects.toThrow();
  });

  it("turns API errors into ApiRequestError", async () => {
    const { f } = fakeFetch(() => Response.json({ error: { code: "not_found", message: "Invoice not found" } }, { status: 404 }));
    const api = createLedgerlyApi({ baseUrl: "http://api.test", fetch: f });
    const err = await api.invoices.get(client.id).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiRequestError);
    expect(err).toMatchObject({ status: 404, code: "not_found" });
  });

  it("streams reminder drafts", async () => {
    const body =
      'event: token\ndata: {"type":"token","text":"Subject: Hi"}\n\n' +
      'event: done\ndata: {"type":"done","subject":"Hi","body":"B","provider":"template"}\n\n';
    const { f } = fakeFetch(() => new Response(body, { headers: { "content-type": "text/event-stream" } }));
    const api = createLedgerlyApi({ baseUrl: "http://api.test", fetch: f });
    const events = [];
    for await (const e of api.invoices.draftReminder(client.id, "friendly")) events.push(e.type);
    expect(events).toEqual(["token", "done"]);
  });
});

describe("parseSSE", () => {
  it("handles frames split across chunks and multi-line data", async () => {
    const chunks = ["event: a\nda", "ta: 1\n\n: comment\n\nevent: b\ndata: x\ndata: y\n\n"];
    const stream = new ReadableStream<Uint8Array>({
      start(c) {
        for (const ch of chunks) c.enqueue(new TextEncoder().encode(ch));
        c.close();
      },
    });
    const frames = [];
    for await (const f of parseSSE(stream)) frames.push(f);
    expect(frames).toEqual([
      { event: "a", data: "1" },
      { event: "b", data: "x\ny" },
    ]);
  });
});
