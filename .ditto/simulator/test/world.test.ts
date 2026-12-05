import { Invoice, InvoiceList } from "@ledgerly/contract";
import { beforeAll, describe, expect, it } from "vitest";
import { matchRoute } from "../runtime/core";
import { setSimEnv } from "../scripts/lib";

let world: typeof import("../world");
let routes: typeof import("../routes");

beforeAll(async () => {
  setSimEnv(); // frozen clock 2026-03-10T14:30Z
  world = await import("../world");
  routes = await import("../routes");
});

describe("default world", () => {
  it("labels overdue invoices from the simulator clock, as the API does", () => {
    const w = world.createWorld("default", "t");
    const overdue = world.listInvoices(w, "overdue");
    expect(InvoiceList.parse(overdue).invoices.map((i) => i.dueDate)).toEqual(["2026-03-07", "2026-02-28", "2026-02-23"]);
    expect(overdue.totals.overdueCents).toBe(160000 + 204000 + 315000);
  });

  it("is the same world every time", () => {
    expect(world.listInvoices(world.createWorld("default", "a"), "all")).toEqual(world.listInvoices(world.createWorld("default", "b"), "all"));
  });

  it("mirrors the API's conflict rules", () => {
    const w = world.createWorld("default", "t");
    const paid = w.invoices.find((i) => i.key === "i10")!;
    const draft = w.invoices.find((i) => i.key === "i20")!;
    expect(() => world.recordPayment(w, paid.id, "manual")).toThrow("Invoice is already paid");
    expect(() => world.sendReminder(w, draft.id, { subject: "s", body: "b" })).toThrow("Only sent, unpaid invoices can be reminded");
    expect(Invoice.parse(world.sendInvoice(w, draft.id)).status).toBe("sent");
    expect(() => world.sendInvoice(w, draft.id)).toThrow("Invoice is already sent");
  });

  it("fans a payment out to live event subscribers", () => {
    const w = world.createWorld("default", "t");
    const events: string[] = [];
    world.subscribe(w, (e) => events.push(`${e.type} ${e.invoiceNumber}`));
    const inv = w.invoices.find((i) => i.key === "i16")!;
    world.recordPayment(w, inv.id, "stripe");
    expect(events).toEqual([`payment.received ${inv.number}`]);
    expect(world.getInvoice(w, inv.id).status).toBe("paid");
  });
});

describe("scenarios", () => {
  it("new-user starts empty with nothing configured", () => {
    const w = world.createWorld("new-user", "t");
    expect(w.invoices).toHaveLength(0);
    expect(w.integrations.stripe.configured).toBe(false);
  });

  it("large-account is generated, not committed", () => {
    const w = world.createWorld("large-account", "t");
    expect(w.invoices).toHaveLength(420);
    expect(w.clients).toHaveLength(48);
  });
});

describe("router", () => {
  it("matches OpenAPI-style paths and keeps the closed world", () => {
    const m = matchRoute(routes.routes, "POST", "/api/invoices/5b0e8f6a-2a7b-4c1e-9d3f-0a1b2c3d4e5f/send");
    expect(m?.route.path).toBe("/api/invoices/{id}/send");
    expect(m?.params.id).toBe("5b0e8f6a-2a7b-4c1e-9d3f-0a1b2c3d4e5f");
    expect(matchRoute(routes.routes, "POST", "/api/invoices/bulk")?.route.path).toBe("/api/invoices/bulk");
    expect(matchRoute(routes.routes, "DELETE", "/api/invoices/x")).toBeNull();
  });
});
