/**
 * Registers Ledgerly's world, routes and events with the simulator host.
 * Imported by every server-side entry (route handler, proxy, seams), so
 * whichever loads first installs the simulator clock before any page renders.
 */
import { SERVER_EVENT_TYPES } from "@ledgerly/contract";
import { FLAG_KEYS } from "../../../apps/web/src/lib/flags/registry";
import { controlRoutes, routes } from "../routes";
import { host } from "../runtime/server";
import paymentsLiveJson from "../streams/payments-live.json";
import { createWorld, findInvoiceByKeyOrNumber, recordPayment, snapshot, type World } from "../world";
import { PaymentsStreamFile } from "../world/schema";

const STREAMS = { "payments-live": PaymentsStreamFile.parse(paymentsLiveJson) };

function pay(world: World, ref: string, method: "stripe" | "manual") {
  const invoice = findInvoiceByKeyOrNumber(world, ref);
  if (!invoice) throw new Error(`No invoice ${ref} in scenario ${world.scenario}`);
  return recordPayment(world, invoice.id, method);
}

/**
 * window.__dittoSim.emit(event, payload):
 *   "payment.received" {invoice: key | number | id, method?}  pays it now (the live toast follows)
 *   "payments-live"                                           plays streams/payments-live.json
 */
function emit(world: World, event: string, payload: unknown): unknown {
  const p = (payload ?? {}) as { invoice?: string; method?: "stripe" | "manual" };
  if (event === "payment.received") {
    if (!p.invoice) throw new Error('payment.received needs {"invoice": "<key, number or id>"}');
    return pay(world, p.invoice, p.method ?? "stripe");
  }
  if (event in STREAMS) {
    let at = 0;
    for (const f of STREAMS[event as keyof typeof STREAMS].frames) {
      at += f.afterMs;
      const t = setTimeout(() => {
        world.timers.delete(t);
        try {
          pay(world, f.invoice, f.method);
        } catch (err) {
          console.warn(`[ditto-sim] ${event}: ${(err as Error).message}`);
        }
      }, at);
      world.timers.add(t);
    }
    return { scheduled: STREAMS[event as keyof typeof STREAMS].frames.length, durationMs: at };
  }
  const known = [...SERVER_EVENT_TYPES, ...Object.keys(STREAMS)];
  throw new Error(`Unknown event ${event}. Known: ${known.join(", ")}`);
}

export function ledgerlyHost() {
  return host<World>(() => ({
    routes,
    controlRoutes,
    flagKeys: FLAG_KEYS,
    createWorld,
    emit,
    state: snapshot,
  }));
}
