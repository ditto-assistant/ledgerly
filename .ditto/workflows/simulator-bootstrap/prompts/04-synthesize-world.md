# Step 4: synthesize the world

Write one fictional, internally consistent dataset in
`.ditto/simulator/fixtures/`, then the scenarios in
`.ditto/simulator/scenarios/`.

## The world

- One invented business that fits the product, its owner (the signed-in
  user) and a cast of 6 to 10 customers or collaborators with a mix of
  company and person names. Names are invented: check that none matches a
  repository contributor or a well-known real company.
- Emails and domains under `example.com`, `example.org` or `example.net`.
  Phones 555-0100 to 555-0199. IDs are fake but valid for the schema (for
  example UUIDs derived from the seed).
- Enough variety to show every state the UI has: every status, empty and long
  text, a value near each threshold the UI labels ("due in 3 days", "overdue
  by 15 days"), and history across the months any chart shows.
- Express dates relative to the configured simulator clock so labels stay
  right when the clock changes. Store offsets (`dueInDays: -15`) or compute
  them in the fixture loader, not absolute dates that age.

## Scenarios

At least these four, each a JSON file `{extends?, patch?, flags?, now?, user?}`:

- `default`: the full world, the account a demo starts in.
- `empty`: the same user with no data, to show empty states.
- `new-user`: a brand-new account outside any beta audience, with no data;
  flags evaluate exactly as they would for that user.
- `large-account`: generated from the seed at run time (hundreds of rows),
  never committed as large JSON.

Scenarios set flags only for keys in the real registry.

Write `fixtures/flags.json`: `{"flags": {"<key>": {"<scenario>": true|false}}}`
with every registry flag and the value each scenario renders it at (the real
evaluation for that scenario's user, plus the scenario's own `flags`). The
`flags` gate fails when its keys and the registry's differ, so a flag the app
adds later must be added here too.

## Validate

Run the `fixtures` gate. It parses every fixture and every scenario through
the app's own schemas (`[simulator] fixtures_schema`). Fix the data, never the
schema. Then run the `pii` gate.
