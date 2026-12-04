import type { LlmProvider, ReminderContext } from "./types";

export function reminderPrompt(ctx: ReminderContext): string {
  return [
    `Write a ${ctx.tone} payment reminder email from ${ctx.senderName} to ${ctx.contactName ?? ctx.clientName} at ${ctx.clientName}.`,
    `Invoice ${ctx.invoiceNumber} for ${ctx.amount} was due on ${ctx.dueDate} and is ${ctx.daysOverdue} days overdue.`,
    `Mention that they can pay online using the link on the invoice. Keep it under 120 words.`,
    `Start with a line "Subject: ..." then a blank line, then the body. Plain text only.`,
  ].join("\n");
}

/** Parses chat-completions SSE lines and yields content deltas. */
export async function* parseChatStream(body: ReadableStream<Uint8Array>): AsyncIterable<string> {
  const decoder = new TextDecoder();
  let buffer = "";
  for await (const chunk of body) {
    buffer += decoder.decode(chunk, { stream: true });
    let newline: number;
    while ((newline = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, newline).trim();
      buffer = buffer.slice(newline + 1);
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (data === "[DONE]") return;
      try {
        const json = JSON.parse(data) as { choices?: { delta?: { content?: string } }[] };
        const text = json.choices?.[0]?.delta?.content;
        if (text) yield text;
      } catch {
        // Ignore keep-alives and partial frames.
      }
    }
  }
}

/** Any OpenAI-compatible /chat/completions endpoint (OpenAI, OpenRouter, vLLM, Ollama...). */
export class OpenAICompatibleProvider implements LlmProvider {
  readonly kind = "openai-compatible" as const;

  constructor(
    private readonly baseUrl: string,
    private readonly apiKey: string,
    readonly model: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async *streamReminder(ctx: ReminderContext, signal?: AbortSignal): AsyncIterable<string> {
    const res = await this.fetchImpl(`${this.baseUrl.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${this.apiKey}` },
      body: JSON.stringify({
        model: this.model,
        stream: true,
        temperature: 0.4,
        messages: [
          { role: "system", content: "You write concise, polite accounts-receivable emails for small businesses." },
          { role: "user", content: reminderPrompt(ctx) },
        ],
      }),
      signal,
    });
    if (!res.ok || !res.body) throw new Error(`LLM request failed: HTTP ${res.status}`);
    yield* parseChatStream(res.body);
  }
}
