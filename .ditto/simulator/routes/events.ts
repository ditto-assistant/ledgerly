/**
 * Live server events (GET /api/events): `event: ready`, then one frame per
 * ServerEvent, with a keep-alive comment every 15 s, exactly like the API.
 * Events come from the world: a payment recorded by any route, a scripted
 * stream, or window.__dittoSim.emit().
 */
import { SERVER_EVENT_TYPES, ServerEvent } from "@ledgerly/contract";
import { SSE_HEADERS, sseFrame } from "../runtime/core";
import { subscribe } from "../world";
import { route } from "./http";

export const eventRoutes = [
  route("GET", "/api/events", "packages/contract/openapi.json#/paths/~1api~1events/get (streamEvents)", (req, _p, world) => {
    const encoder = new TextEncoder();
    let cleanup = () => {};
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const send = (s: string) => {
          try {
            controller.enqueue(encoder.encode(s));
          } catch {
            cleanup();
          }
        };
        send(sseFrame("ready", { types: SERVER_EVENT_TYPES }));
        const unsubscribe = subscribe(world, (e) => send(sseFrame(e.type, ServerEvent.parse(e))));
        const keepAlive = setInterval(() => send(": keep-alive\n\n"), 15_000);
        cleanup = () => {
          unsubscribe();
          clearInterval(keepAlive);
        };
        req.signal.addEventListener("abort", () => {
          cleanup();
          try {
            controller.close();
          } catch {
            // already closed
          }
        });
      },
      cancel() {
        cleanup();
      },
    });
    return new Response(body, { headers: SSE_HEADERS });
  }),
];
