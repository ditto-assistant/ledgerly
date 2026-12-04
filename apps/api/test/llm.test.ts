import { describe, expect, it } from "vitest";
import { createLlmProvider, splitSubject, type ReminderContext } from "../src/lib/llm";
import { OpenAICompatibleProvider, parseChatStream } from "../src/lib/llm/openai-compatible";
import { TemplateProvider, renderReminder } from "../src/lib/llm/template";
import type { Env } from "../src/env";

const ctx: ReminderContext = {
  senderName: "Ines Calloway",
  clientName: "Copperline Bakery",
  contactName: "Dana Whitlock",
  invoiceNumber: "INV-2611-ABCD",
  amount: "$1,200.00",
  dueDate: "2026-11-20",
  daysOverdue: 14,
  tone: "friendly",
};

async function collect(it: AsyncIterable<string>) {
  let s = "";
  for await (const chunk of it) s += chunk;
  return s;
}

function streamOf(text: string): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(c) {
      c.enqueue(new TextEncoder().encode(text));
      c.close();
    },
  });
}

describe("template provider", () => {
  it("streams exactly the rendered template, deterministically", async () => {
    const p = new TemplateProvider(0);
    const a = await collect(p.streamReminder(ctx));
    expect(a).toBe(renderReminder(ctx));
    expect(await collect(p.streamReminder(ctx))).toBe(a);
  });

  it("writes a firm variant with the overdue count", () => {
    const text = renderReminder({ ...ctx, tone: "firm" });
    expect(splitSubject(text).subject).toBe("Overdue: invoice INV-2611-ABCD ($1,200.00)");
    expect(text).toContain("14 days overdue");
    expect(text).toContain("Hi Dana,");
  });
});

describe("splitSubject", () => {
  it("splits the subject line from the body", () => {
    expect(splitSubject("Subject: Hello\n\nBody text")).toEqual({ subject: "Hello", body: "Body text" });
  });
  it("falls back when there is no subject line", () => {
    expect(splitSubject("Just a body")).toEqual({ subject: "Payment reminder", body: "Just a body" });
  });
});

describe("OpenAI-compatible provider", () => {
  it("parses chat-completion SSE deltas", async () => {
    const sse =
      'data: {"choices":[{"delta":{"content":"Subject: Hi"}}]}\n\n' +
      'data: {"choices":[{"delta":{"content":"\\n\\nBody"}}]}\n\n' +
      ": keep-alive\n\ndata: [DONE]\n\n";
    expect(await collect(parseChatStream(streamOf(sse)))).toBe("Subject: Hi\n\nBody");
  });

  it("posts to {base}/chat/completions with a bearer key", async () => {
    let seen: { url: string; auth: string | null } | null = null;
    const fakeFetch = (async (url: string, init: RequestInit) => {
      seen = { url, auth: new Headers(init.headers).get("authorization") };
      return new Response(streamOf('data: {"choices":[{"delta":{"content":"ok"}}]}\n\ndata: [DONE]\n\n'));
    }) as unknown as typeof fetch;
    const p = new OpenAICompatibleProvider("https://llm.example.com/v1/", "test-key", "m", fakeFetch);
    expect(await collect(p.streamReminder(ctx))).toBe("ok");
    expect(seen).toEqual({ url: "https://llm.example.com/v1/chat/completions", auth: "Bearer test-key" });
  });
});

describe("createLlmProvider", () => {
  const base = { LLM_BASE_URL: "https://llm.example.com/v1", LLM_MODEL: "m", LLM_TEMPLATE_DELAY_MS: 0 } as Env;
  it("uses the template without a key", () => expect(createLlmProvider(base).kind).toBe("template"));
  it("uses the endpoint with a key", () =>
    expect(createLlmProvider({ ...base, LLM_API_KEY: "k" }).kind).toBe("openai-compatible"));
});
