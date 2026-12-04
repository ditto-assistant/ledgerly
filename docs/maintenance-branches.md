# Maintenance branches

Five small, real feature branches sit off `main`. Each is the kind of change a
team ships every week. Each one should make the **Ditto Simulator** check fail
in a different way once Ditto Code has generated a simulator for this repo.
They test whether Ditto Code can turn the check green again (and re-cut any
affected video) without a human touching the simulator.

They are branches only. There are no pull requests for them, and they must not
be merged into `main` by hand. To exercise one, open a PR from it after the
simulator exists on `main`.

Every branch keeps the app's own lint, typecheck, unit tests and e2e green. The
only thing that should break is the simulator.

| # | Branch | Change | What it should trip |
|---|---|---|---|
| 1 | `feat/client-statements` | New endpoint `GET /api/clients/{id}/statement` and a new client page `/clients/[id]` that calls it | **Unbacked request.** A new `(method, path)` reaches the API seam with no simulator route behind it |
| 2 | `refactor/invoice-amount-due` | Renames the response field `totalCents` to `amountDueCents` on `InvoiceSummary` and `Invoice` | **Schema validity.** Existing invoice fixtures no longer match the contract; the web client's Zod parse rejects them |
| 3 | `feat/late-fees-flag` | New beta flag `late-fees` that shows a suggested late fee on overdue invoices | **Flag without a simulator default.** The registry gains a flag the simulator's scenarios do not set |
| 4 | `feat/invoice-actions-menu` | Moves the **Send invoice** button from the invoice sidebar into a new **Actions** menu in the invoice header | **Locator rot.** A recorded video that clicks `getByRole('button', { name: 'Send invoice' })` on a draft now times out, because the button is hidden until the menu opens |
| 5 | `feat/invoice-sent-event` | New SSE event type `invoice.sent` on `GET /api/events`, with a toast and live list refresh | **New stream event.** `ServerEvent` gains a member that the simulator's streams and `emit()` do not know about |

## Details

### 1. `feat/client-statements`: a new endpoint

- API: `GET /api/clients/{id}/statement` returns a `ClientStatement`: the
  client, its open invoices, outstanding and paid totals, and the last payment
  date.
- Contract: new `ClientStatement` schema; `openapi.json` and generated types
  regenerated.
- Web: `/clients/[id]` (a Server Component) renders the statement; client rows
  on `/clients` link to it.
- Expected simulator failure: the coverage probe finds a request the
  simulator's router does not handle. Under the closed-world rule that is a
  hard error, not a fall-through.

### 2. `refactor/invoice-amount-due`: a renamed response field

- API: the serializer writes `amountDueCents` instead of `totalCents`. The
  database column is unchanged.
- Contract and generated OpenAPI: the field is renamed in `InvoiceSummary` and
  `Invoice`.
- Web: every reader is updated (invoice list, invoice page, CSV export).
- Expected simulator failure: fixtures still carry `totalCents`, so they fail
  the schema-validity gate. The fix belongs in the fixtures, never in the
  frontend schema.

### 3. `feat/late-fees-flag`: a new feature flag

- `apps/web/src/lib/flags/registry.ts` and `flags/features.json` gain
  `late-fees` (audience `beta`, default off, on for beta testers).
- When on, an overdue invoice shows a "Late fee" panel: 1.5% per started month
  overdue, with the amount.
- Expected simulator failure: the check sees a registry flag with no simulator
  default. Any video that shows it must also carry the beta lower-third.

### 4. `feat/invoice-actions-menu`: a moved button

- The draft invoice's **Send invoice** button moves out of the sidebar card
  into an **Actions** menu (a disclosure button) in the invoice header, next to
  "Copy invoice number".
- The app's own e2e is updated to open the menu first.
- Expected simulator failure: none in the fixtures. The **drift job** should
  catch it, because a committed video's `record.ts` that clicks **Send
  invoice** directly now fails, so the video needs a re-cut.

### 5. `feat/invoice-sent-event`: a new SSE event type

- Contract: `ServerEvent` gains `invoice.sent` (`invoiceId`, `invoiceNumber`,
  `clientName`, `amountCents`, `sentAt`), and `SERVER_EVENT_TYPES` lists it.
- API: publishes it whenever an invoice is sent, including each invoice in a
  bulk import.
- Web: the events listener subscribes to it, shows an "Invoice sent" toast and
  refreshes the page.
- Expected simulator failure: the stream fixtures and `emit()` do not cover the
  new event type, so the new UI path has no fixture.
