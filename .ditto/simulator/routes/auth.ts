/**
 * Better Auth's email + password endpoints, as the web app calls them through
 * the API seam (apps/web/src/lib/api/client.ts `auth`). The real routes are
 * served by Better Auth in apps/api/src/auth.ts and are not in the OpenAPI
 * document. Response shapes follow Better Auth's; the client reads only
 * `get-session` (validated with the contract's Session schema) and the
 * `message`/`code` of errors.
 */
import { Session } from "@ledgerly/contract";
import { json } from "../runtime/core";
import type { World } from "../world";
import { route } from "./http";

const MIRRORS = "apps/api/src/auth.ts (better-auth emailAndPassword, minPasswordLength 8, autoSignIn)";

function sessionBody(world: World) {
  const expiresAt = new Date(Date.now() + 7 * 86_400_000).toISOString();
  return {
    user: {
      id: world.user.id,
      name: world.user.name,
      email: world.user.email,
      emailVerified: false,
      image: null,
      createdAt: world.user.createdAt,
      updatedAt: world.user.createdAt,
    },
    session: { id: world.sessionId, userId: world.user.id, expiresAt, createdAt: world.user.createdAt, updatedAt: world.user.createdAt },
  };
}

async function credentials(req: Request): Promise<{ name?: string; email?: string; password?: string }> {
  return ((await req.json().catch(() => ({}))) ?? {}) as { name?: string; email?: string; password?: string };
}

const authError = (status: number, code: string, message: string) => json({ code, message }, status);

export const authRoutes = [
  route("GET", "/api/auth/get-session", MIRRORS, (_req, _p, world) => {
    const body = world.signedIn ? sessionBody(world) : null;
    Session.parse(body);
    return json(body);
  }, { auth: false }),

  route("POST", "/api/auth/sign-in/email", MIRRORS, async (req, _p, world) => {
    const { email, password } = await credentials(req);
    if (email?.toLowerCase() !== world.user.email.toLowerCase() || password !== world.user.password) {
      return authError(401, "INVALID_EMAIL_OR_PASSWORD", "Invalid email or password");
    }
    world.signedIn = true;
    return json({ redirect: false, token: world.sessionId, user: sessionBody(world).user });
  }, { auth: false }),

  route("POST", "/api/auth/sign-up/email", MIRRORS, async (req, _p, world) => {
    const { name, email, password } = await credentials(req);
    if (!name || !email) return authError(400, "VALIDATION_ERROR", "Name and email are required");
    if (!password || password.length < 8) return authError(400, "PASSWORD_TOO_SHORT", "Password too short");
    if (email.toLowerCase() === world.user.email.toLowerCase()) {
      return authError(422, "USER_ALREADY_EXISTS", "User already exists. Use another email.");
    }
    // A new account starts empty, like the new-user scenario.
    world.user = { ...world.user, name, email, password, createdAt: new Date().toISOString() };
    world.clients = [];
    world.invoices = [];
    world.payments = [];
    world.reminders = [];
    world.outbox = [];
    world.signedIn = true;
    return json({ token: world.sessionId, user: sessionBody(world).user });
  }, { auth: false }),

  route("POST", "/api/auth/sign-out", MIRRORS, (_req, _p, world) => {
    world.signedIn = false;
    return json({ success: true });
  }, { auth: false }),
];
