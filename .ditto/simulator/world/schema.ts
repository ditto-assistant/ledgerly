/**
 * Shapes of the committed fixture, scenario and stream files. The values
 * they produce are validated again against the app's own contract
 * (@ledgerly/contract) on every response, so these only check the files.
 */
import { CreateClientInput, LineItemInput, PaymentMethod } from "@ledgerly/contract";
import { z } from "zod";

const Key = z.string().regex(/^[a-z0-9-]+$/);

export const BusinessFile = z.object({
  $comment: z.string().optional(),
  business: z.string(),
  owner: z.object({
    key: Key,
    name: z.string(),
    email: z.email(),
    password: z.string().min(8),
    createdDaysAgo: z.number().int().nonnegative(),
  }),
  currency: z.string().length(3),
});

export const ClientsFile = z.object({
  $comment: z.string().optional(),
  // Input rules are the API's own (CreateClientInput), plus fixture fields.
  clients: z.array(
    CreateClientInput.extend({
      key: Key,
      contactName: z.string().nullable(),
      createdDaysAgo: z.number().int().nonnegative(),
    }),
  ),
});

export const InvoicesFile = z.object({
  $comment: z.string().optional(),
  invoices: z.array(
    z.object({
      key: Key,
      client: Key,
      issuedDaysAgo: z.number().int().nonnegative(),
      termsDays: z.number().int().positive(),
      status: z.enum(["draft", "sent", "paid"]),
      paidAfterDays: z.number().int().nonnegative().optional(),
      method: PaymentMethod.optional(),
      notes: z.string().max(2000).optional(),
      remindersDaysAgo: z.array(z.number().int().nonnegative()).optional(),
      items: z.array(LineItemInput).min(1).max(50),
    }),
  ),
});

export const CatalogFile = z.object({
  $comment: z.string().optional(),
  prefixes: z.array(z.string()).min(4),
  suffixes: z.array(z.string()).min(4),
  contacts: z.array(z.string()).min(4),
  work: z.array(z.tuple([z.string(), z.number().int().positive(), z.number().int().positive()])).min(1),
});

const Integrations = z.object({
  stripe: z.object({ configured: z.boolean() }),
  slack: z.object({ configured: z.boolean() }),
  llm: z.object({ provider: z.enum(["openai-compatible", "template"]), model: z.string().nullable() }),
});

export const ScenarioFile = z.object({
  description: z.string(),
  extends: z.string().optional(),
  user: z
    .union([
      z.literal("owner"),
      z.object({ name: z.string(), email: z.email(), password: z.string().min(8), createdDaysAgo: z.number().int() }),
    ])
    .optional(),
  data: z.enum(["fixtures", "none", "generated"]).optional(),
  generate: z
    .object({ clients: z.number().int().positive(), invoices: z.number().int().positive(), months: z.number().int().min(1).max(36) })
    .optional(),
  integrations: Integrations.optional(),
  flags: z.record(z.string(), z.boolean()).optional(),
  signedIn: z.boolean().optional(),
});
export type ScenarioFile = z.infer<typeof ScenarioFile>;

export const ReminderStreamFile = z.object({
  $comment: z.string().optional(),
  cadence: z.object({ firstTokenMs: z.number().nonnegative(), tokenMs: z.number().nonnegative(), jitterMs: z.number().nonnegative() }),
  lines: z.array(z.string()).min(1),
});

export const PaymentsStreamFile = z.object({
  $comment: z.string().optional(),
  /** The server event each frame publishes (gate:streams reads it). */
  event: z.literal("payment.received"),
  frames: z.array(z.object({ afterMs: z.number().nonnegative(), invoice: Key, method: PaymentMethod })),
});
