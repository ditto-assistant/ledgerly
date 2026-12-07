# Step 3: plan seams

Inputs: `report/detect.json`, `report/surface.json` and the source.

Choose the smallest set of build-time module replacements that puts the whole
backend behind the simulator, and write `.ditto/simulator/seams.json`:

```json
[{ "find": "<module as the app imports it, or its path>", "replacement": ".ditto/simulator/seams/<file>", "reason": "<one line>" }]
```

How to choose:

1. **API client.** Prefer the transport the client is built on (base URL,
   headers, `fetch`) over the client itself, so the app's own request code and
   response validation still run. Replace the whole client module only when
   it has no injectable transport.
2. **Server-side callers.** For SSR frameworks (Next.js server components,
   server actions, route handlers, loaders), the server builds requests too.
   Route them to the simulator in-process, never over the network.
3. **Auth.** If the app reads the session through the API seam, serve the
   auth endpoints from the simulator and add no auth seam. Otherwise replace
   the auth SDK's provider or hook with a fixture session.
4. **Flags.** Keep the real flag SDK and registry. Add a seam only to apply
   scenario overrides on top of the real evaluation.
5. **Clock and randomness.** Use the app's own clock hook or module when it
   has one. Seed `Math.random` and `crypto.randomUUID` in a script that runs
   before app code.
6. **Side effects in the browser.** Analytics, error reporting, service
   workers, payments SDKs and chat widgets: replace with no-ops that record
   calls.

## Wire the simulator build

`.ditto/config.toml` `[simulator]` names the commands the gates, the recorder
and Ditto Desktop run: `build` and `serve` (`serve` takes `{port}`). Make them
real in this step. Add the package scripts they invoke (for example
`sim:build` and `sim:start` in the web app's `package.json`). Each script
turns on simulator mode, applies `seams.json`, builds into a separate output
directory, and serves that build on the given port. Never change the normal
`build`, `start` or `dev` scripts. If `config.toml` names a command that
doesn't fit the repo, fix `config.toml` in this step too, so the two agree.

Every replacement must keep the replaced module's exports and types, and must
be resolvable only in the simulator build mode. Prefer fewer seams. For each
seam, say in `reason` why a narrower one would not work.
