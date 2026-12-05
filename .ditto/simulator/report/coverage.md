Coverage of Ledgerly's API seam: **18/19 operations backed by a simulator route**, 1 allow-listed with a reason. Every backed operation the client calls was exercised by the runtime crawl and flows below, with 0 unhandled requests, 0 blocked browser requests and 0 outbound server connections.

| Operation | Source | Simulator route | Exercised by | Status |
|---|---|---|---|---|
| `GET /api/auth/get-session` | client.ts | `.ditto/simulator/routes/auth.ts` | crawl default; crawl empty; crawl new-user; +10 more | ✅ backed, exercised |
| `POST /api/auth/sign-in/email` | client.ts | `.ditto/simulator/routes/auth.ts` | sign out, sign in | ✅ backed, exercised |
| `POST /api/auth/sign-out` | client.ts | `.ditto/simulator/routes/auth.ts` | sign out, sign in; sign up | ✅ backed, exercised |
| `POST /api/auth/sign-up/email` | client.ts | `.ditto/simulator/routes/auth.ts` | sign up | ✅ backed, exercised |
| `GET /api/clients` (listClients) | OpenAPI | `.ditto/simulator/routes/clients.ts` | crawl default; crawl empty; crawl new-user; +4 more | ✅ backed, exercised |
| `POST /api/clients` (createClient) | OpenAPI | `.ditto/simulator/routes/clients.ts` | add a client; no Stripe for a new account | ✅ backed, exercised |
| `GET /api/events` (streamEvents) | OpenAPI | `.ditto/simulator/routes/events.ts` | crawl default; crawl empty; crawl new-user; +10 more | ✅ backed, exercised |
| `GET /api/integrations` (getIntegrations) | OpenAPI | `.ditto/simulator/routes/reports.ts` | crawl default; crawl empty; crawl new-user; +5 more | ✅ backed, exercised |
| `GET /api/invoices` (listInvoices) | OpenAPI | `.ditto/simulator/routes/invoices.ts` | crawl default; crawl empty; crawl new-user; +6 more | ✅ backed, exercised |
| `POST /api/invoices` (createInvoice) | OpenAPI | `.ditto/simulator/routes/invoices.ts` | create, send, check out, get paid live; no Stripe for a new account | ✅ backed, exercised |
| `GET /api/invoices/{id}` (getInvoice) | OpenAPI | `.ditto/simulator/routes/invoices.ts` | crawl default; crawl large-account; create, send, check out, get paid live; +3 more | ✅ backed, exercised |
| `POST /api/invoices/{id}/checkout` (createCheckout) | OpenAPI | `.ditto/simulator/routes/payments.ts` | create, send, check out, get paid live; no Stripe for a new account | ✅ backed, exercised |
| `POST /api/invoices/{id}/payments` (recordPayment) | OpenAPI | `.ditto/simulator/routes/payments.ts` | send a draft, record a manual payment | ✅ backed, exercised |
| `POST /api/invoices/{id}/reminders` (sendReminder) | OpenAPI | `.ditto/simulator/routes/reminders.ts` | stream and send an AI reminder | ✅ backed, exercised |
| `POST /api/invoices/{id}/reminders/draft` (draftReminder) | OpenAPI | `.ditto/simulator/routes/reminders.ts` | stream and send an AI reminder | ✅ backed, exercised |
| `POST /api/invoices/{id}/send` (sendInvoice) | OpenAPI | `.ditto/simulator/routes/invoices.ts` | send a draft, record a manual payment | ✅ backed, exercised |
| `POST /api/invoices/bulk` (bulkCreateInvoices) | OpenAPI | `.ditto/simulator/routes/invoices.ts` | bulk invoice from the sample CSV | ✅ backed, exercised |
| `GET /api/reports/revenue` (getRevenueReport) | OpenAPI | `.ditto/simulator/routes/reports.ts` | crawl default; crawl empty; crawl large-account | ✅ backed, exercised |
| `POST /api/webhooks/stripe` (stripeWebhook) | OpenAPI | none | none | ⏭️ allow-listed: Inbound webhook from Stripe to the API; the web app never calls it. The simulated checkout plays its part (routes/payments.ts, checkout complete), so the paid state and the live event still happen. |
