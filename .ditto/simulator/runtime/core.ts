/**
 * VENDORED from @heyditto/sim-runtime (window.__dittoSim v1). Do not edit by
 * hand: replace the whole runtime/ folder when the package is published.
 *
 * Isomorphic pieces: the control API type, a seeded RNG, the simulator
 * clock, a tiny router and SSE helpers.
 */

/** The control API the recorder and the video agent use (window.__dittoSim). */
export interface DittoSim {
  version: 1;
  scenario(name: string): Promise<void>;
  setFlags(f: Record<string, boolean>): void;
  override(matcher: string, o: Override): void;
  clearOverrides(): void;
  clock: { now(): string; set(iso: string): void; advance(ms: number): void; rate(x: number): void };
  latency(ms: number): void;
  emit(event: string, payload?: unknown): void;
  state(): unknown;
  ready(): Promise<void>;
}

export interface Override {
  status?: number;
  body?: unknown;
  delayMs?: number;
  times?: number;
}

// --- Seeded randomness -------------------------------------------------------------

/** mulberry32: same seed, same sequence. Returns floats in [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** A v4-shaped UUID drawn from `random`. */
export function seededUuid(random: () => number): string {
  const hex = Array.from({ length: 32 }, () => Math.floor(random() * 16).toString(16));
  hex[12] = "4";
  hex[16] = ((parseInt(hex[16]!, 16) & 0x3) | 0x8).toString(16);
  const h = hex.join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

// --- Clock ---------------------------------------------------------------------------

/**
 * Simulator time: frozen at `baseMs` and advanced only by set/advance, or by
 * real time multiplied by `rate` (0 = frozen, the default).
 */
export interface ClockState {
  baseMs: number;
  rate: number;
  /** Real time (performance.now / process uptime, ms) when baseMs was set. */
  anchorRealMs: number;
}

export function clockNow(c: ClockState, realNowMs: number): number {
  return Math.floor(c.baseMs + (realNowMs - c.anchorRealMs) * c.rate);
}

/** Replaces the global Date with one that reads `now()`. Idempotent. */
export function installDate(target: typeof globalThis, now: () => number): void {
  const g = target as typeof globalThis & { __dittoSimRealDate?: DateConstructor };
  if (g.__dittoSimRealDate) return;
  const RealDate = g.Date;
  g.__dittoSimRealDate = RealDate;
  class SimDate extends RealDate {
    constructor(...args: unknown[]) {
      if (args.length === 0) super(now());
      else super(...(args as [string | number | Date]));
    }
    static now(): number {
      return now();
    }
  }
  // Keep Date.parse, Date.UTC and friends.
  Object.setPrototypeOf(SimDate, RealDate);
  g.Date = SimDate as DateConstructor;
}

// --- Router --------------------------------------------------------------------------

export type Params = Record<string, string>;

export interface Route<Ctx> {
  method: string;
  /** OpenAPI-style path, e.g. /api/invoices/{id}/send. */
  path: string;
  /** Where the real behaviour lives: a server file or an OpenAPI pointer. */
  mirrors: string;
  handle: (req: Request, params: Params, ctx: Ctx) => Promise<Response> | Response;
}

export function route<Ctx>(
  method: string,
  path: string,
  mirrors: string,
  handle: Route<Ctx>["handle"],
): Route<Ctx> {
  return { method, path, mirrors, handle };
}

export function matchRoute<Ctx>(
  routes: readonly Route<Ctx>[],
  method: string,
  pathname: string,
): { route: Route<Ctx>; params: Params } | null {
  for (const r of routes) {
    if (r.method !== method) continue;
    const names: string[] = [];
    const pattern = r.path.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\{(\w+)\}/g, (_m, name: string) => {
      names.push(name);
      return "([^/]+)";
    });
    const m = new RegExp(`^${pattern}$`).exec(pathname);
    if (!m) continue;
    const params: Params = {};
    names.forEach((n, i) => (params[n] = decodeURIComponent(m[i + 1]!)));
    return { route: r, params };
  }
  return null;
}

// --- Responses and streams --------------------------------------------------------------

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store", ...headers },
  });
}

export function sseFrame(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

export const SSE_HEADERS = {
  "content-type": "text/event-stream",
  "cache-control": "no-cache, no-transform",
  "x-accel-buffering": "no",
} as const;

/** A scripted token timeline: `afterMs` is measured from the previous frame. */
export interface TimelineFrame {
  afterMs: number;
  event: string;
  data: unknown;
}

export const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve) => {
    if (ms <= 0 || signal?.aborted) return resolve();
    const t = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(t);
      resolve();
    });
  });

/** Plays a timeline as an SSE response body. */
export function playTimeline(frames: readonly TimelineFrame[], signal?: AbortSignal): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      for (const f of frames) {
        await sleep(f.afterMs, signal);
        if (signal?.aborted) break;
        controller.enqueue(encoder.encode(sseFrame(f.event, f.data)));
      }
      controller.close();
    },
  });
  return new Response(body, { headers: SSE_HEADERS });
}

/** Splits text into word-sized tokens the way streamed model output arrives. */
export function tokenize(text: string): string[] {
  return text.match(/\S+\s*|\s+/g) ?? [];
}
