# Ledgerly

Ledgerly is a **fictional** small-business invoicing app. It exists to demo and
test [Ditto](https://heyditto.ai)'s simulator generation: Ditto Code reads a
repo, generates a deterministic **app simulator** (the backend replaced by
fixtures, so the UI runs with no database and no third-party accounts), keeps
it in sync as the code changes, and records narrated demo videos from it.

Ledgerly is built to be a realistic, deliberately hard target for that job. It
is a server-rendered Next.js app with a separate API, real auth, feature flags,
two kinds of server-sent events, a streamed LLM response, third-party payments
and webhooks, time-dependent UI and randomness.

> **The simulator lives in `.ditto/simulator/`.** Ditto Code generated it with
> the `simulator-bootstrap` workflow (`.ditto/workflows/`) and keeps it in
> sync. Run it with `pnpm --filter @ledgerly/web sim:build` and
> `pnpm --filter @ledgerly/web sim:start --port 3100`; see
> [SIMULATOR.md](.ditto/simulator/SIMULATOR.md). Please don't add mocks, MSW
> handlers or fixture backends anywhere else.

Every company, person and email address in this repo is invented. Emails use
the reserved `example.com` / `example.org` domains. There are no secrets in
the repo; `.env.example` holds placeholders only.

## What it does

| Feature | Where | Backend dependencies |
|---|---|---|
| Create and send an invoice | `/invoices/new`, invoice page (Server Action) | API + Postgres; "sent" email goes to an outbox table |
| Bulk-invoice clients from a CSV | `/invoices/bulk` | API + Postgres; flag `bulk-invoicing` |
| Get paid with Stripe Checkout (test mode) | invoice page, "Get paid" | Stripe when `STRIPE_SECRET_KEY` is set; otherwise a clear **Stripe not configured** path plus manual payment |
| AI reminder emails for overdue invoices, streamed | invoice page, "Payment reminder" | Any OpenAI-compatible endpoint when `LLM_API_KEY` is set; otherwise a deterministic local template streamer; flag `ai-reminders` |
| Slack alert when a client pays | API, on every payment | Slack incoming webhook when `SLACK_WEBHOOK_URL` is set; otherwise a no-op |
| Live "payment received" toasts | every page | SSE stream `GET /api/events` |
| Monthly revenue dashboard | `/reports/revenue` | Behind the **beta** flag `revenue-dashboard` |
| CSV export | `/exports/invoices.csv` (Route Handler) | API, called server-side |

Also on purpose: time-dependent UI ("Due in 3 days", "Overdue by 15 days",
the revenue months), seeded server randomness (invoice numbers like
`INV-2612-K7Q3`, client avatar colors in the seed) and unseeded client
randomness (`Math.random` picks a new client's avatar color).

## Run it

Requirements: Node 22.12+ (24 recommended), pnpm 10, Docker.

```bash
pnpm install
cp .env.example .env          # optional; every value has a working default
docker compose up -d          # Postgres 17 on localhost:5432
pnpm db:migrate
pnpm db:seed                  # fictional studio with 8 clients and 22 invoices
pnpm dev                      # API on :4000, web on :3000
```

Open http://localhost:3000 and sign in as **ines@fernhollow.example.com** /
**ledgerly-demo** (a fictional demo account created by the seed). That account
is in the beta, so it sees the revenue dashboard. Accounts you create yourself
are not.

Other commands:

| Command | What it does |
|---|---|
| `pnpm lint` / `pnpm typecheck` / `pnpm test` | ESLint, TypeScript, Vitest unit tests (no database needed) |
| `pnpm e2e` | Playwright against real Postgres; reseeds the database first |
| `pnpm openapi` | Regenerates `packages/contract/openapi.json` and its TypeScript types from the API |
| `pnpm db:reset` | Drops the schema, migrates, reseeds |
| `pnpm db:generate` | Generates a Drizzle migration after a schema change |

None of the optional integrations need configuring. To try them, set the
values in `.env` (see `.env.example`): a Stripe **test-mode** key and webhook
secret, a Slack incoming-webhook URL, an OpenAI-compatible base URL, key and
model, or a GrowthBook client key.

## Architecture

```
ledgerly/
├─ apps/
│  ├─ api/                 Hono API (Node), Postgres via Drizzle, Better Auth
│  │  ├─ src/app.ts        every route; OpenAPI 3.1 via @hono/zod-openapi
│  │  ├─ src/services/     invoice, payment and report logic
│  │  ├─ src/lib/llm/      pluggable LLM: openai-compatible | template
│  │  ├─ src/lib/          stripe, slack, event bus, seeded RNG
│  │  ├─ drizzle/          SQL migrations
│  │  └─ scripts/          migrate, seed, write-openapi
│  └─ web/                 Next.js 16 App Router, React 19, Tailwind 4
│     ├─ src/app/          pages: Server Components, Server Actions, a Route Handler
│     ├─ src/lib/api/      THE API SEAM (client.ts) + server/browser transports
│     ├─ src/lib/auth/     THE AUTH SEAM (useSession, signIn, signOut)
│     ├─ src/lib/flags/    THE FLAG REGISTRY + GrowthBook evaluation
│     ├─ flags/features.json   local GrowthBook payload (no account needed)
│     └─ e2e/              Playwright
└─ packages/
   └─ contract/            Zod schemas, SSE event types, generated openapi.json + TS types
```

```
 Browser ──(same origin /api/*)──▶ Next.js ──rewrite──▶ Hono API ──▶ Postgres
                                     │                     ├──▶ Stripe   (optional)
 Server Components, Server Actions,  │                     ├──▶ Slack    (optional)
 Route Handlers ──(API_URL + cookie)─┘                     └──▶ LLM      (optional)
```

The browser never talks to the API's origin directly. `next.config.ts`
rewrites `/api/*` to the API, so the Better Auth session cookie is first-party.
Server-side code calls `API_URL` directly and forwards the cookie. That makes
Ledgerly a **T2 (SSR)** target: backend requests happen both on the Next.js
server and in the browser.

## Seams (what a simulator replaces)

These are the boundaries a generated simulator should swap. Everything outside
them is real app code that should run unchanged.

| Seam | Module | Notes |
|---|---|---|
| **API client** | `apps/web/src/lib/api/client.ts` → `createLedgerlyApi(transport)` | The only module that talks to the backend: JSON endpoints through the generated `openapi-fetch` client, Better Auth endpoints, the streamed reminder draft (`fetch` + SSE parser) and the live events stream (`EventSource`). `server.ts` and `browser.ts` only pick the base URL and headers. An ESLint rule forbids `fetch` and `EventSource` anywhere else in the web app. |
| **Response schemas** | `packages/contract/src/schemas.ts`, `events.ts` | Zod. The API builds its OpenAPI spec from them and the web client validates every response with them. Fixtures must pass them; never loosen them. |
| **OpenAPI** | `packages/contract/openapi.json` (generated; `pnpm openapi`) | Every route except Better Auth's `/api/auth/*`. SSE endpoints are documented with `text/event-stream` and their event schema. CI fails if it is stale. |
| **Auth** | `apps/web/src/lib/auth/session.tsx` (`useSession`, `signIn`, `signUp`, `signOut`), `apps/web/src/lib/auth/server.ts` (`getSession`, `requireSession`) | Better Auth email + password lives in the API. The web app has no auth SDK; it reads the session through the API seam. |
| **Feature flags** | `apps/web/src/lib/flags/registry.ts` (`FLAGS`), `evaluate.ts`, `flags-provider.tsx` (`useFlag`) | GrowthBook SDK evaluated on the server. Source is `flags/features.json` unless `GROWTHBOOK_CLIENT_KEY` is set. `LEDGERLY_FLAG_OVERRIDES` forces values. |
| **Server events** | `GET /api/events` → `ServerEvent` in `packages/contract/src/events.ts` | `event: ready`, then `payment.received`. Consumed in `components/payment-toasts.tsx`. |
| **LLM stream** | `POST /api/invoices/{id}/reminders/draft` → `ReminderDraftEvent` | `token`* then `done` (or `error`). |
| **Third parties** | `apps/api/src/lib/stripe.ts`, `slack.ts`, `llm/` | Server-side only. The browser sees Stripe only as a redirect URL from `POST /api/invoices/{id}/checkout`, or `kind: "not_configured"`. |
| **Clock** | `apps/web/src/components/use-now.ts`, `apps/web/src/lib/dates.ts` | Client time-dependent UI reads `new Date()` through `useNow()`. The server also uses the real clock (overdue filters, revenue months). |
| **Randomness** | `apps/web/src/lib/random.ts` (client, `Math.random`), `apps/api/src/lib/random.ts` (server; `LEDGERLY_SEED` makes it reproducible) | |

## License

[MIT](LICENSE)
