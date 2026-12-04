import { describe, expect, it } from "vitest";
import { Invoice, ReminderDraftEvent, SERVER_EVENT_TYPES, ServerEvent } from "../src";

describe("server events", () => {
  it("lists every ServerEvent type in SERVER_EVENT_TYPES", () => {
    const types = ServerEvent.options.map((o) => o.shape.type.value).sort();
    expect([...SERVER_EVENT_TYPES].sort()).toEqual(types);
  });

  it("rejects unknown event types", () => {
    expect(ServerEvent.safeParse({ type: "invoice.deleted" }).success).toBe(false);
  });

  it("parses reminder draft frames", () => {
    expect(ReminderDraftEvent.parse({ type: "token", text: "Hi" })).toEqual({ type: "token", text: "Hi" });
  });
});

describe("invoice schema", () => {
  it("does not accept a response missing a field", () => {
    expect(Invoice.safeParse({ id: "x" }).success).toBe(false);
  });
});
