# Step 5: generate handlers

For every operation in `report/surface.json`, write a handler in
`.ditto/simulator/routes/<area>.ts`:

```ts
// mirrors: <server file:function, or openapi.json#/paths/~1x/post>
export const handlers = [route("POST", "/api/things/{id}/send", (req, world) => ...)]
```

Rules:

- Handlers read and write the scenario's in-memory world. State persists for
  the session (a create followed by a list shows the new row) and resets when
  the scenario is loaded again.
- Match the real server: status codes, error bodies, conflict rules (409 on a
  repeated action), validation (400 on bad input, using the app's input
  schemas), ordering, filters, pagination, totals and derived fields.
- Responses go out through the app's own response schemas, so a handler bug
  fails loudly in development.
- Generated values (numbers, IDs, colours) come from the seeded RNG, never
  `Math.random` or the wall clock. Times come from the simulator clock.
- **Streams.** For every SSE, WebSocket or LLM stream, write a scripted
  timeline in `.ditto/simulator/streams/<name>.json`: an ordered list of
  `{ "afterMs": n, "event": "...", "data": {...} }` or token chunks, with the
  seeded cadence. Text that depends on the record (names, amounts, dates) is
  templated from world state, and the wording mirrors the server's real
  output. Server pushes that happen as a result of an action (a payment
  creates a "payment received" event) are emitted by the handler. The control
  API's `emit(event, payload)` pushes the same events on demand and applies
  their side effects to the world. Every server event type the app consumes
  needs an `emit` branch (`event === "<type>"`) that publishes it, or a
  stream file whose top-level `"event"` names it; the `streams` gate checks
  this against the app's EventSource listeners and handler types.
- Third-party redirects (checkout pages, OAuth) stay inside the simulator:
  return a URL to a simulator page that renders a clearly fictional stand-in,
  or allow-list the operation with a reason.
- Unknown routes throw with the method and path. Never fall through.
