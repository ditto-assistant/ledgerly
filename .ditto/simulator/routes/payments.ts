/**
 * Getting paid. Checkout mirrors the API: 409 when paid, `not_configured`
 * when the scenario has no Stripe, otherwise a redirect. The redirect goes to
 * a plainly labelled simulator stand-in page (no third-party branding), whose
 * "Pay" button plays the part of Stripe's checkout.session.completed webhook:
 * the invoice is paid a moment later and the live "payment received" event
 * fires, as it would after the real webhook.
 */
import { CheckoutResult, Payment, RecordPaymentInput } from "@ledgerly/contract";
import { formatCents } from "../../../apps/api/src/lib/money";
import { json, route as coreRoute } from "../runtime/core";
import { ConflictError, getInvoice, recordPayment, type World } from "../world";
import { idParam, input, reply, route } from "./http";

// mirrors: apps/api/src/lib/stripe.ts
const STRIPE_NOT_CONFIGURED_MESSAGE =
  "Stripe is not configured. Set STRIPE_SECRET_KEY (a test-mode key) to enable Checkout, or record a manual payment.";

/** Simulated webhook delay between "Pay" and the payment landing. */
const WEBHOOK_DELAY_MS = 1500;

function sessionId(invoiceId: string): string {
  // A fake, clearly simulated session id; assembled so it never looks like a real key.
  return ["cs", "sim", invoiceId.replace(/-/g, "").slice(0, 24)].join("_");
}

export const paymentRoutes = [
  route("POST", "/api/invoices/{id}/checkout", "packages/contract/openapi.json#/paths/~1api~1invoices~1{id}~1checkout/post (createCheckout)", (req, params, world) => {
    const invoice = getInvoice(world, idParam(params));
    if (invoice.status === "paid") throw new ConflictError("Invoice is already paid");
    if (!world.integrations.stripe.configured) {
      return reply(CheckoutResult, { kind: "not_configured", message: STRIPE_NOT_CONFIGURED_MESSAGE });
    }
    const id = sessionId(invoice.id);
    // The browser's own origin (Host header), so the redirect stays same-origin.
    const url = new URL(req.url);
    const origin = `${req.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "")}://${req.headers.get("host") ?? url.host}`;
    return reply(CheckoutResult, { kind: "redirect", url: `${origin}/__ditto_sim/checkout/${invoice.id}?session=${id}`, sessionId: id });
  }),
  route("POST", "/api/invoices/{id}/payments", "packages/contract/openapi.json#/paths/~1api~1invoices~1{id}~1payments/post (recordPayment)", async (req, params, world) => {
    await input(req, RecordPaymentInput);
    return reply(Payment, recordPayment(world, idParam(params), "manual"), 201);
  }),
];

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Simulator-only pages under /__ditto_sim/ (never part of the app). */
export const checkoutControlRoutes = [
  coreRoute<World>("GET", "/checkout/{id}", "simulator stand-in for the Stripe-hosted checkout page", (_req, params, world) => {
    const invoice = getInvoice(world, params.id!);
    const amount = formatCents(invoice.totalCents, invoice.currency);
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Test checkout · Simulator</title>
<style>body{font-family:ui-sans-serif,system-ui,sans-serif;background:#f5f5f4;color:#1c1917;margin:0;display:grid;place-items:center;min-height:100vh}
.card{background:#fff;border:1px solid #e7e5e4;border-radius:14px;padding:32px;width:380px;box-shadow:0 1px 2px rgba(0,0,0,.05)}
.tag{display:inline-block;font-size:12px;font-weight:600;color:#92400e;background:#fef3c7;border-radius:999px;padding:2px 10px}
h1{font-size:18px;margin:14px 0 4px}p{color:#57534e;font-size:14px;margin:4px 0}.amt{font-size:32px;font-weight:600;color:#1c1917;margin:18px 0}
label{display:block;font-size:13px;color:#57534e;margin-top:12px}input{width:100%;box-sizing:border-box;border:1px solid #d6d3d1;border-radius:8px;padding:9px 10px;font-size:14px;margin-top:4px;color:#78716c}
button{margin-top:20px;width:100%;border:0;border-radius:8px;background:#0f766e;color:#fff;font-size:15px;font-weight:600;padding:11px;cursor:pointer}
a{display:block;text-align:center;margin-top:14px;font-size:13px;color:#57534e}</style></head>
<body><main class="card"><span class="tag">Simulated test checkout</span>
<h1>Pay ${esc(world.user.name)}</h1><p>Invoice ${esc(invoice.number)} · billed to ${esc(invoice.client.name)}</p>
<p class="amt">${esc(amount)}</p>
<label>Card number<input value="4242 4242 4242 4242" readonly aria-readonly="true"></label>
<label>Expiry and CVC<input value="12 / 34 · 123" readonly aria-readonly="true"></label>
<form method="post" action="/__ditto_sim/checkout/${esc(invoice.id)}/complete"><button type="submit">Pay ${esc(amount)}</button></form>
<a href="/invoices/${esc(invoice.id)}?checkout=cancelled">Cancel and return to Ledgerly</a>
<p style="margin-top:18px;font-size:12px">This page is part of the Ledgerly simulator. No real payment is made.</p></main></body></html>`;
    return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
  }),
  coreRoute<World>("POST", "/checkout/{id}/complete", "apps/api/src/app.ts POST /api/webhooks/stripe (checkout.session.completed)", (req, params, world) => {
    const invoice = getInvoice(world, params.id!);
    if (invoice.status === "paid") return json({ error: { code: "conflict", message: "Invoice is already paid" } }, 409);
    const t = setTimeout(() => {
      world.timers.delete(t);
      try {
        recordPayment(world, invoice.id, "stripe");
      } catch {
        // Already paid by another path in the meantime: the webhook ignores conflicts too.
      }
    }, WEBHOOK_DELAY_MS);
    world.timers.add(t);
    const to = new URL(`/invoices/${invoice.id}?checkout=success`, req.url);
    return new Response(null, { status: 303, headers: { location: to.pathname + to.search } });
  }),
];
