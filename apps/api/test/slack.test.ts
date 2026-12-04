import { describe, expect, it } from "vitest";
import { notifyPaymentReceived, slackMessage } from "../src/lib/slack";

const alert = { invoiceNumber: "INV-2612-AAAA", clientName: "Quillfeather Books", amountCents: 62000, currency: "USD" };

describe("Slack payment alerts", () => {
  it("is a no-op without a webhook URL", async () => {
    let called = false;
    const r = await notifyPaymentReceived(alert, undefined, (async () => {
      called = true;
      return new Response();
    }) as unknown as typeof fetch);
    expect(r).toEqual({ sent: false, reason: "not_configured" });
    expect(called).toBe(false);
  });

  it("posts a message to the webhook", async () => {
    let body = "";
    const r = await notifyPaymentReceived(alert, "https://hooks.example.com/x", (async (_u: string, init: RequestInit) => {
      body = String(init.body);
      return new Response("ok");
    }) as unknown as typeof fetch);
    expect(r).toEqual({ sent: true });
    expect(JSON.parse(body).text).toContain("Quillfeather Books paid INV-2612-AAAA ($620.00)");
  });

  it("never throws on failure", async () => {
    const r = await notifyPaymentReceived(alert, "https://hooks.example.com/x", (async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch);
    expect(r).toEqual({ sent: false, reason: "error", detail: "offline" });
  });

  it("formats blocks", () => {
    expect(slackMessage(alert).blocks[0]?.fields?.[0]?.text).toBe("*Amount*\n$620.00");
  });
});
