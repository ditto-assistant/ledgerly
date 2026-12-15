/**
 * THE FLAG REGISTRY. Every feature flag Ledgerly reads is declared here,
 * with its default and its audience. Code reads flags only through
 * `useFlag(key)` (client) or `evaluateFlags()` (server), so the key type is
 * always one of these.
 *
 * Values come from GrowthBook: the hosted payload when GROWTHBOOK_CLIENT_KEY
 * is set, otherwise the local file flags/features.json. A test checks that
 * the file and this registry list the same keys.
 */
export const FLAGS = {
  "revenue-dashboard": {
    default: false,
    audience: "beta",
    description: "Monthly revenue dashboard under Reports.",
  },
  "ai-reminders": {
    default: true,
    audience: "public",
    description: "AI-drafted, streamed reminder emails for overdue invoices.",
  },
  "bulk-invoicing": {
    default: true,
    audience: "public",
    description: "Bulk-invoice clients from a CSV file.",
  },
  "late-fees": {
    default: false,
    audience: "beta",
    description: "Suggested late fee on overdue invoices.",
  },
} as const satisfies Record<string, { default: boolean; audience: "public" | "beta" | "internal"; description: string }>;

export type FlagKey = keyof typeof FLAGS;
export type FlagValues = Record<FlagKey, boolean>;
export const FLAG_KEYS = Object.keys(FLAGS) as FlagKey[];

export function defaultFlagValues(): FlagValues {
  return Object.fromEntries(FLAG_KEYS.map((k) => [k, FLAGS[k].default])) as FlagValues;
}
