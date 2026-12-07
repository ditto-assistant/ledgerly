/**
 * VENDORED from @heyditto/sim-runtime (server host). Do not edit by hand.
 *
 * Holds every simulated world in the server process, serves the app's
 * routes from them, and serves the control API under /__ditto_sim/*.
 *
 * Worlds are keyed by the `ditto_sim` cookie (`<scenario>.<id>`), so two
 * browser contexts never share state, and a server-rendered page and the
 * browser see the same world. State lives on globalThis because the
 * framework may load this module more than once (one copy per bundle).
 */
import { type ClockState, type Override, type Route, clockNow, installDate, json, matchRoute } from "./core";

export const WORLD_COOKIE = "ditto_sim";
export const CLOCK_COOKIE = "ditto_sim_clock";
export const CONTROL_PREFIX = "/api/__ditto_sim";
/** The public path of the control API; the framework rewrites it to CONTROL_PREFIX. */
export const PUBLIC_CONTROL_PREFIX = "/__ditto_sim";

/** The [simulator] table of .ditto/config.toml, as the build passes it in. */
export interface SimConfig {
  scenarios: string[];
  determinism: { clock: string; timezone: string; locale: string; seed: number };
  policy: { allow_hosts: string[] };
}

export interface BaseWorld {
  id: string;
  scenario: string;
  overrides: { matcher: string; override: Override }[];
  latencyMs: number;
  /** Scenario and setFlags overrides, registry keys only. */
  flags: Record<string, boolean>;
}

export interface App<W extends BaseWorld> {
  routes: Route<W>[];
  /** Extra simulator-only pages and endpoints (e.g. a checkout stand-in). */
  controlRoutes?: Route<W>[];
  flagKeys: readonly string[];
  createWorld(scenario: string, id: string): W;
  emit(world: W, event: string, payload: unknown): Promise<unknown> | unknown;
  state(world: W): unknown;
}

interface Host {
  config: SimConfig;
  app: App<BaseWorld>;
  worlds: Map<string, BaseWorld>;
  clock: ClockState;
  nextWorld: number;
  inflight: number;
  /** How often each "METHOD /path/{param}" route was served, for the coverage probe. */
  hits: Map<string, number>;
  /** Requests no route handled: a closed-world violation. */
  unhandled: string[];
}

const G = globalThis as typeof globalThis & { __dittoSimHost?: Host };
const realNow = () => performance.now();

/** A same-origin path for a redirect, else "/". "//host" and "/\\host" are protocol-relative. */
export function safeRedirectPath(to: string): string {
  return to.startsWith("/") && !to.startsWith("//") && !to.startsWith("/\\") ? to : "/";
}

export function readConfig(): SimConfig {
  const raw = process.env.NEXT_PUBLIC_DITTO_SIM_CONFIG;
  if (!raw) throw new Error("[ditto-sim] NEXT_PUBLIC_DITTO_SIM_CONFIG is not set; build with the simulator plugin");
  return JSON.parse(raw) as SimConfig;
}

/** Registers the app once per process and puts Date under the simulator clock. */
export function host<W extends BaseWorld>(create: () => App<W>): Host {
  if (!G.__dittoSimHost) {
    const config = readConfig();
    const clock: ClockState = { baseMs: Date.parse(config.determinism.clock), rate: 0, anchorRealMs: realNow() };
    installDate(globalThis, () => clockNow(clock, realNow()));
    G.__dittoSimHost = {
      config,
      app: create() as unknown as App<BaseWorld>,
      worlds: new Map(),
      clock,
      nextWorld: 1,
      inflight: 0,
      hits: new Map(),
      unhandled: [],
    };
  }
  return G.__dittoSimHost;
}

function getHost(): Host {
  if (!G.__dittoSimHost) throw new Error("[ditto-sim] host() was not called");
  return G.__dittoSimHost;
}

export function simNow(): number {
  const h = getHost();
  return clockNow(h.clock, realNow());
}

function cookieValue(header: string | null, name: string): string | undefined {
  for (const part of (header ?? "").split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return undefined;
}

export function newWorldCookie(scenario: string): string {
  const h = getHost();
  const name = h.config.scenarios.includes(scenario) ? scenario : h.config.scenarios[0]!;
  return `${name}.w${h.nextWorld++}`;
}

export function clockCookie(): string {
  const h = getHost();
  return `${simNow()}~${h.clock.rate}`;
}

/** The world a request belongs to, created on first use. */
export function worldFor(cookieHeader: string | null): BaseWorld {
  const h = getHost();
  const raw = cookieValue(cookieHeader, WORLD_COOKIE) ?? `${h.config.scenarios[0]}.shared`;
  let world = h.worlds.get(raw);
  if (!world) {
    const [scenario, id] = raw.split(".");
    const name = scenario && h.config.scenarios.includes(scenario) ? scenario : h.config.scenarios[0]!;
    world = h.app.createWorld(name, id ?? "shared");
    h.worlds.set(raw, world);
  }
  return world;
}

function error(status: number, code: string, message: string): Response {
  return json({ error: { code, message } }, status);
}

/** Serves one request: control API, overrides, latency, then the app's routes. */
export async function handle(req: Request): Promise<Response> {
  const h = getHost();
  const url = new URL(req.url);
  if (url.pathname.startsWith(CONTROL_PREFIX) || url.pathname.startsWith(PUBLIC_CONTROL_PREFIX)) return control(req, url);

  const world = worldFor(req.headers.get("cookie"));
  h.inflight++;
  try {
    const ov = world.overrides.find(
      (o) => url.pathname.includes(o.matcher) || `${req.method} ${url.pathname}`.includes(o.matcher),
    );
    if (ov) {
      if (ov.override.times !== undefined && --ov.override.times <= 0) world.overrides.splice(world.overrides.indexOf(ov), 1);
      if (ov.override.delayMs) await new Promise((r) => setTimeout(r, ov.override.delayMs));
      if (ov.override.status !== undefined || ov.override.body !== undefined) {
        return json(ov.override.body ?? null, ov.override.status ?? 200);
      }
    }
    if (world.latencyMs > 0) await new Promise((r) => setTimeout(r, world.latencyMs));

    const m = matchRoute(h.app.routes, req.method, url.pathname);
    if (!m) {
      const miss = `${req.method} ${url.pathname}`;
      h.unhandled.push(miss);
      console.error(`[ditto-sim] closed world: no route for ${miss}`);
      return error(501, "simulator_unhandled", `The simulator has no route for ${miss}`);
    }
    const key = `${m.route.method} ${m.route.path}`;
    h.hits.set(key, (h.hits.get(key) ?? 0) + 1);
    return await m.route.handle(req, m.params, world);
  } finally {
    h.inflight--;
  }
}

/** In-process fetch for server-side callers (server components, actions). */
export const simFetch: typeof fetch = async (input, init) => handle(new Request(input, init));

async function body(req: Request): Promise<Record<string, unknown>> {
  try {
    return ((await req.json()) ?? {}) as Record<string, unknown>;
  } catch {
    return {};
  }
}

function withCookies(res: Response, worldCookie?: string): Response {
  if (worldCookie) res.headers.append("set-cookie", `${WORLD_COOKIE}=${worldCookie}; Path=/; SameSite=Lax`);
  res.headers.append("set-cookie", `${CLOCK_COOKIE}=${clockCookie()}; Path=/; SameSite=Lax`);
  return res;
}

async function control(req: Request, url: URL): Promise<Response> {
  const h = getHost();
  const prefix = url.pathname.startsWith(CONTROL_PREFIX) ? CONTROL_PREFIX : PUBLIC_CONTROL_PREFIX;
  const action = url.pathname.slice(prefix.length).replace(/^\//, "");
  const world = () => worldFor(req.headers.get("cookie"));

  switch (`${req.method} ${action}`) {
    case "GET health":
      return json({ ok: true, version: 1, scenarios: h.config.scenarios });
    case "GET scenario": {
      // Navigation form, for recorders: /__ditto_sim/scenario?name=empty&to=/invoices
      const cookie = newWorldCookie(url.searchParams.get("name") ?? "");
      const to = url.searchParams.get("to") ?? "/";
      const res = new Response(null, { status: 303, headers: { location: safeRedirectPath(to) } });
      return withCookies(res, cookie);
    }
    case "POST scenario": {
      const name = String((await body(req)).name ?? "");
      if (!h.config.scenarios.includes(name)) return error(400, "unknown_scenario", `Unknown scenario ${name}`);
      return withCookies(json({ scenario: name }), newWorldCookie(name));
    }
    case "POST flags": {
      const flags = (await body(req)).flags as Record<string, unknown> | undefined;
      const bad = Object.keys(flags ?? {}).filter((k) => !h.app.flagKeys.includes(k) || typeof flags![k] !== "boolean");
      if (!flags || bad.length) return error(400, "unknown_flag", `Not registry flags: ${bad.join(", ") || "(none given)"}`);
      Object.assign(world().flags, flags);
      return json({ flags: world().flags });
    }
    case "POST override": {
      const b = await body(req);
      if (typeof b.matcher !== "string" || !b.matcher) return error(400, "invalid_request", "matcher is required");
      const w = world();
      w.overrides = w.overrides.filter((o) => o.matcher !== b.matcher);
      w.overrides.unshift({ matcher: b.matcher, override: (b.override ?? {}) as Override });
      return json({ overrides: w.overrides.length });
    }
    case "POST clear-overrides":
      world().overrides = [];
      return json({ overrides: 0 });
    case "POST latency":
      world().latencyMs = Math.max(0, Number((await body(req)).ms) || 0);
      return json({ latencyMs: world().latencyMs });
    case "GET clock":
      return json({ now: new Date(simNow()).toISOString(), rate: h.clock.rate });
    case "POST clock": {
      const b = await body(req);
      const now = simNow();
      const next = typeof b.set === "string" ? Date.parse(b.set) : now + (Number(b.advance) || 0);
      if (Number.isNaN(next)) return error(400, "invalid_request", "clock.set needs an ISO date");
      h.clock.baseMs = next;
      h.clock.anchorRealMs = realNow();
      if (typeof b.rate === "number" && b.rate >= 0) h.clock.rate = b.rate;
      return withCookies(json({ now: new Date(simNow()).toISOString(), rate: h.clock.rate }));
    }
    case "POST emit": {
      const b = await body(req);
      try {
        return json({ ok: true, result: (await h.app.emit(world(), String(b.event ?? ""), b.payload)) ?? null });
      } catch (err) {
        return error(400, "emit_failed", err instanceof Error ? err.message : String(err));
      }
    }
    case "GET state":
      return json(h.app.state(world()));
    case "GET ready":
      return json({ inflight: h.inflight });
    case "GET coverage":
      return json({ hits: Object.fromEntries([...h.hits].sort()), unhandled: h.unhandled });
  }

  const m = matchRoute(h.app.controlRoutes ?? [], req.method, `/${action}`);
  if (m) return m.route.handle(req, m.params, world());
  return error(404, "not_found", `No simulator control endpoint ${req.method} /__ditto_sim/${action}`);
}
