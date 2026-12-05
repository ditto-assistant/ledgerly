/**
 * Shared handler plumbing. Every response body passes the app's own Zod
 * schema before it leaves the simulator, so a handler that drifts from the
 * contract fails loudly here instead of in the page.
 */
import { z } from "zod";
import { json, type Params, type Route, route as coreRoute } from "../runtime/core";
import { ConflictError, NotFoundError, type World } from "../world";

export type Handler = (req: Request, params: Params, world: World) => Promise<Response> | Response;

const errorBody = (code: string, message: string) => ({ error: { code, message } });

/** A route that requires a signed-in session and maps service errors like the API's onError. */
export function route(method: string, path: string, mirrors: string, handle: Handler, opts: { auth?: boolean } = {}): Route<World> {
  return coreRoute<World>(method, path, mirrors, async (req, params, world) => {
    if (opts.auth !== false && !world.signedIn) return json(errorBody("unauthorized", "Sign in to continue"), 401);
    try {
      return await handle(req, params, world);
    } catch (err) {
      if (err instanceof NotFoundError) return json(errorBody("not_found", err.message), 404);
      if (err instanceof ConflictError) return json(errorBody("conflict", err.message), 409);
      if (err instanceof BadRequest) return json(errorBody("invalid_request", err.message), 400);
      throw err;
    }
  });
}

export class BadRequest extends Error {}

/** Validates the response against the contract, then sends it. */
export function reply<S extends z.ZodType>(schema: S, body: z.input<S>, status = 200): Response {
  return json(schema.parse(body), status);
}

/** Parses a JSON body with the API's input schema (400 on failure, like the API's defaultHook). */
export async function input<S extends z.ZodType>(req: Request, schema: S): Promise<z.output<S>> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    raw = undefined;
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw new BadRequest(z.prettifyError(parsed.error));
  return parsed.data;
}

const Uuid = z.uuid();

/** Path ids are UUIDs in the API (IdParam); anything else is a 400. */
export function idParam(params: Params): string {
  const parsed = Uuid.safeParse(params.id);
  if (!parsed.success) throw new BadRequest(z.prettifyError(parsed.error));
  return parsed.data;
}
