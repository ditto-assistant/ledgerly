import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { z } from "zod";

// Load the repo-root .env when it exists (never required).
const rootEnv = fileURLToPath(new URL("../../../.env", import.meta.url));
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

const optional = z
  .string()
  .optional()
  .transform((v) => (v && v.trim() !== "" ? v.trim() : undefined));

const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().default("postgres://ledgerly:ledgerly@localhost:5432/ledgerly"),
  API_PORT: z.coerce.number().int().default(4000),
  WEB_ORIGIN: z.string().default("http://localhost:3000"),
  BETTER_AUTH_SECRET: optional,
  LEDGERLY_SEED: optional,
  STRIPE_SECRET_KEY: optional,
  STRIPE_WEBHOOK_SECRET: optional,
  SLACK_WEBHOOK_URL: optional,
  LLM_BASE_URL: z.string().default("https://api.openai.com/v1"),
  LLM_API_KEY: optional,
  LLM_MODEL: z.string().default("gpt-4o-mini"),
  LLM_TEMPLATE_DELAY_MS: z.coerce.number().int().nonnegative().default(25),
});

export type Env = z.infer<typeof EnvSchema>;

export const env: Env = EnvSchema.parse(process.env);

export function authSecret(e: Env = env): string {
  if (e.BETTER_AUTH_SECRET) return e.BETTER_AUTH_SECRET;
  if (e.NODE_ENV === "production") throw new Error("BETTER_AUTH_SECRET is required in production");
  // Development-only fallback so the app runs with no configuration.
  return "ledgerly-development-only-secret-do-not-use-in-production";
}
