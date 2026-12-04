import Stripe from "stripe";
import { env } from "../env";

let client: Stripe | null | undefined;

/** The Stripe client, or null when STRIPE_SECRET_KEY is unset. */
export function getStripe(): Stripe | null {
  if (client === undefined) client = env.STRIPE_SECRET_KEY ? new Stripe(env.STRIPE_SECRET_KEY) : null;
  return client;
}

export const STRIPE_NOT_CONFIGURED_MESSAGE =
  "Stripe is not configured. Set STRIPE_SECRET_KEY (a test-mode key) to enable Checkout, or record a manual payment.";
