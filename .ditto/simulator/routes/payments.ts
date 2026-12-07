/**
 * Getting paid. Checkout mirrors the API: 409 when paid, `not_configured`
 * when the scenario has no Stripe, otherwise a redirect. The redirect goes to
 * the render library's hosted-checkout page (`renders/`, neutral styling, no
 * third-party branding, an "Illustration" label), whose "Pay" button posts
 * to a simulator route that plays the part of Stripe's
 * checkout.session.completed webhook: the invoice is paid a moment later and
 * the live "payment received" event fires, as it would after the real webhook.
 */
import { CheckoutResult, Payment, RecordPaymentInput } from "@ledgerly/contract";
import { formatCents } from "../../../apps/api/src/lib/money";
import { json, route as coreRoute } from "../runtime/core";
import { encodeQuery, handleRender, type StripeCheckoutParams } from "../renders";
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
    const checkout: Partial<StripeCheckoutParams> = {
      merchant: world.user.name,
      product: `Invoice ${invoice.number}`,
      description: `Billed to ${invoice.client.name}`,
      amount: formatCents(invoice.totalCents, invoice.currency),
      email: invoice.client.email,
      cardholder: invoice.client.name,
      payAction: `/__ditto_sim/checkout/${invoice.id}/complete`,
      cancelHref: `/invoices/${invoice.id}?checkout=cancelled`,
    };
    return reply(CheckoutResult, { kind: "redirect", url: `${origin}/__ditto_sim/render/stripe-checkout?${encodeQuery({ ...checkout })}`, sessionId: id });
  }),
  route("POST", "/api/invoices/{id}/payments", "packages/contract/openapi.json#/paths/~1api~1invoices~1{id}~1payments/post (recordPayment)", async (req, params, world) => {
    await input(req, RecordPaymentInput);
    return reply(Payment, recordPayment(world, idParam(params), "manual"), 201);
  }),
];

/** Simulator-only pages under /__ditto_sim/ (never part of the app). */
export const checkoutControlRoutes = [
  coreRoute<World>("GET", "/render/{kind}", "third-party page renders (renders/, fictional data, no network)", (req, params) => {
    const text = { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" };
    let html: string | undefined;
    try {
      html = handleRender(params.kind!, new URL(req.url).searchParams);
    } catch (e) {
      return new Response(`render ${params.kind}: ${e instanceof Error ? e.message : String(e)}\n`, { status: 400, headers: text });
    }
    if (html === undefined) return new Response(`no render named "${params.kind}"\n`, { status: 404, headers: text });
    return new Response(html, {
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
        "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; img-src data:; form-action 'self'; base-uri 'none'",
      },
    });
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
