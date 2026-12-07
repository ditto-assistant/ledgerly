# Simulator bootstrap runbook

You are a Ditto Code job. Generate a **Ditto simulator** for this repository:
a build of the app whose backend is replaced by deterministic, fictional
fixtures behind the app's own API seam. It must run with no database, no
accounts and no network. Then open one pull request.

Run the steps in `plan.toml` in order. Do not skip or reorder steps. When a
step fails, stop and repair it before you go on. Step 7 handles anything that
is still red after step 6.

## Inputs

- `.ditto/config.toml`, table `[simulator]`. It sets the build and serve
  commands, the ready path, the viewport, the flag registry, the schema
  source, determinism (clock, timezone, locale, seed) and policy (network
  allow-list, fixture PII rule). `[simulator.gates]` maps each gate name in
  `plan.toml` to a command. If `[simulator]` is missing, write it first, using
  the commented example `simulator-config.example.toml` next to this file.
- `plan.toml`, the steps.
- `prompts/`, one prompt per agentic step.
- The runtime: `.ditto/simulator/runtime/` is vendored from
  `@heyditto/sim-runtime` and provides the control API (`window.__dittoSim`
  v1), the router, and the clock and RNG shims. Never edit vendored runtime
  files. If the package is not published yet, vendor the single-file runtime
  that implements the interface below and mark it `VENDORED`.

```ts
interface DittoSim {
  version: 1
  scenario(name: string): Promise<void>
  setFlags(f: Record<string, boolean>): void        // registry keys only
  override(matcher: string, o: { status?: number; body?: unknown; delayMs?: number; times?: number }): void
  clearOverrides(): void
  clock: { now(): string; set(iso: string): void; advance(ms: number): void; rate(x: number): void }
  latency(ms: number): void
  emit(event: string, payload?: unknown): void
  state(): unknown
  ready(): Promise<void>
}
```

## Layout you produce

```
.ditto/simulator/
  seams.json                 [{find, replacement, reason}]
  runtime/                   vendored, never generated
  routes/<area>.ts           handlers over world state, each with a `// mirrors:` link
  fixtures/<entity>.json     the one fictional dataset
  fixtures/flags.json        every registry flag with its value in each scenario
  scenarios/<name>.json      {extends?, patch?, flags?, now?, user?}
  streams/<name>.json        scripted SSE / LLM token timelines; `"event"` names
                             the server event a stream publishes
  coverage-allowlist.json    unbacked operations with a reason; only ever shrinks
  scripts/                   the gate commands, when the repo had none
  report/                    gate output, screenshots, coverage table
  SIMULATOR.md               how to build, serve and drive it
```

## Hard rules

1. **Mock at the app's API seam, not at the network.** Swap the API client's
   transport (or the client module), auth and other side-effect modules at
   build time. The app's own code above the seam runs unchanged.
2. **Never loosen the app's schemas.** Every fixture and every handler
   response must pass the app's own validators (Zod, io-ts, the OpenAPI
   document). If one fails, fix the fixture or the handler.
3. **Closed world.** A request the router does not handle is a hard error with
   the method and path, never a fall-through to a real backend. Nothing leaves
   the page except to `[simulator.policy] allow_hosts`.
4. **Simulator code never ships in production.** Only the simulator build
   mode resolves `.ditto/simulator/`. The `prod-clean` gate builds production
   and searches the output for simulator markers.
5. **Fictional data only.** Invent one company, a cast and a dataset. Use
   `example.com`, `example.org` or `example.net` for every email and domain,
   555-01xx phone numbers, processor test card numbers only, and fake IDs.
   Never copy data from seeds, databases, analytics, `.env*` files,
   screenshots or contributors. Never read `.env*`. Assemble token-shaped
   fake literals at runtime (for example `["sk", "test", id].join("_")`) so
   secret scanners do not flag them.
6. **Deterministic.** The same scenario, seed, clock, viewport and build give
   the same DOM and pixels. Seed `Math.random` and `crypto.randomUUID`, put
   `Date` under the simulator clock, and bundle or use system-free fonts.
7. **Flags come from the real registry.** Read the flag keys, defaults and
   audiences from the registry named in `[simulator] flags`. Evaluate them the
   way the app does. Scenarios may set registry keys only, and the report
   lists every flag that is not `public`.
8. **Behaviour is truthful.** Handlers follow the real server code: status
   codes, conflict rules, ordering, totals and event fan-out. Read the server
   before you write a handler and link it with `// mirrors: <file or
   openapi pointer>`.
9. **Small fixtures.** Keep committed fixtures small and realistic. Generate
   large scenarios from the seed at run time.
10. **No secrets.** Never print, commit or log credentials. The job has none
    and needs none.

## Fixture lint (the `pii` gate)

It fails on:

- emails or URLs outside the reserved example domains, `*.test`, `localhost`
  or `[simulator.policy] fictional_domains`;
- phone numbers outside 555-0100 to 555-0199;
- card-number-shaped digit runs that are not processor test numbers;
- strings that look like API keys (known prefixes, or high entropy);
- any name that matches a repository contributor (from `git log`).

## Step 6 gates (`probe`)

- **build**: the `[simulator] build` command succeeds.
- **coverage**: every operation in `report/surface.json` has a route, or an
  entry in `coverage-allowlist.json` with a reason. A crawl of every route in
  every scenario records zero unhandled and zero off-allow-list requests.
  Write `report/coverage.md` as a table: operation, route file, scenarios
  exercised, status.
- **determinism**: render each route twice in fresh browser contexts at the
  configured viewport. Compare a DOM hash and a perceptual hash (dHash) of a
  screenshot. Any difference fails, with the route and the first differing
  node or region.
- **pii**: the fixture lint.
- **prod-clean**: build production; no output file may contain the
  simulator's markers (`__dittoSim`, `.ditto/simulator`).
- **flags**: flag drift. The set of flag keys in the app's registry (the
  `[simulator] flags` `source` export, read with the TypeScript compiler API,
  and the `payload` file) must equal the set the simulator knows: the keys of
  `fixtures/flags.json` (each flag's value in every scenario), every scenario's
  `flags`, and every `setFlags({...})` the simulator calls. Report each
  missing key (an app flag the simulator does not know) and each extra key (a
  flag the app dropped) with the file it came from. Write `report/flags.json`.
- **streams**: stream coverage. With the TypeScript compiler API and the app's
  own tsconfig, extract every server event the app consumes: each
  `EventSource` `addEventListener` name (resolved through the type checker, so
  a loop over a tuple of event types yields each type), `message` for
  `onmessage`, and the `type` discriminants of the event the events client
  hands to its handler callbacks. Each needs a scripted stream
  (`streams/<name>.json` with `"event": "<type>"`) or an `emit` path
  (`event === "<type>"` in the control API's `emit`) whose code publishes an
  event of that type. A protocol frame the simulator's route always sends with
  a literal name (`ready`) counts as covered. A stream for a type the app no
  longer consumes is stale. Write `report/streams.json`.

Run `flags` and `streams` before `build`: they are static and fail fast.
Write every gate's result to `report/gates.json`.

## Step 7: repair loop

Repeat until every gate is green, at most `[repair] max_attempts` times. Each
attempt fixes only what the gates report. Fix the simulator, never the app's
schemas or the app's tests. If an operation truly cannot be simulated (for
example a third-party redirect), allow-list it with a reason. If a gate is
still red after the last attempt, open the pull request anyway, as a draft,
with the failure at the top of the body.

## Step 8: the pull request

- Branch: `ditto/simulator-bootstrap`. Title: `pr_title` from `plan.toml`.
- Body: fill in `pr-body.md`. Commit the screenshots under
  `.ditto/simulator/report/screenshots/` and link them by relative path so the
  grid renders on GitHub.
- Run the repository's own lint, typecheck and unit tests before you push.
  The simulator must not break them.
