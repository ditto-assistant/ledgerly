import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { db, schema } from "./db/client";
import { authSecret, env } from "./env";

/**
 * Email + password auth with no third-party provider. The browser reaches
 * these routes through the Next.js app's /api rewrite, so baseURL is the web
 * origin and cookies are first-party.
 */
export const auth = betterAuth({
  appName: "Ledgerly",
  baseURL: env.WEB_ORIGIN,
  basePath: "/api/auth",
  secret: authSecret(),
  trustedOrigins: [env.WEB_ORIGIN],
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: { user: schema.user, session: schema.session, account: schema.account, verification: schema.verification },
  }),
  emailAndPassword: { enabled: true, minPasswordLength: 8, autoSignIn: true },
  telemetry: { enabled: false },
});

export type AuthUser = typeof auth.$Infer.Session.user;
