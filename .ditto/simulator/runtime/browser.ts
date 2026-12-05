/**
 * VENDORED from @heyditto/sim-runtime (browser entry). Do not edit by hand.
 *
 * Runs before the app's own code (Next.js `instrumentationClientInject`, or
 * the Vite plugin's head script). It:
 *   - puts Date under the simulator clock (read from the `ditto_sim_clock`
 *     cookie the server sets, so server and browser agree);
 *   - seeds Math.random and crypto.randomUUID from [simulator.determinism] seed;
 *   - installs window.__dittoSim, the control API (v1).
 */
import { type DittoSim, type Override, hashString, installDate, mulberry32, seededUuid } from "./core";

declare global {
  interface Window {
    __dittoSim?: DittoSim;
  }
}

const CONTROL = "/__ditto_sim";

function readCookie(name: string): string | undefined {
  const hit = document.cookie.split(";").map((c) => c.trim()).find((c) => c.startsWith(`${name}=`));
  return hit ? decodeURIComponent(hit.slice(name.length + 1)) : undefined;
}

function install(): void {
  if (typeof window === "undefined" || window.__dittoSim) return;
  const config = JSON.parse(process.env.NEXT_PUBLIC_DITTO_SIM_CONFIG ?? "{}") as {
    determinism?: { clock?: string; seed?: number };
  };
  const seed = config.determinism?.seed ?? 1;

  // Clock: "<epochMs>~<rate>" from the server; the configured start otherwise.
  const [msRaw, rateRaw] = (readCookie("ditto_sim_clock") ?? "").split("~");
  const clock = {
    baseMs: Number(msRaw) || Date.parse(config.determinism?.clock ?? "2026-01-01T00:00:00Z"),
    rate: Number(rateRaw) || 0,
    anchor: performance.now(),
  };
  const now = () => Math.floor(clock.baseMs + (performance.now() - clock.anchor) * clock.rate);
  installDate(window, now);

  // Randomness: one stream per page load, seeded by the config and the path.
  const random = mulberry32(seed ^ hashString(location.pathname));
  Math.random = random;
  if (window.crypto) {
    const uuid = mulberry32(seed ^ hashString(`uuid:${location.pathname}`));
    Object.defineProperty(window.crypto, "randomUUID", { value: () => seededUuid(uuid), configurable: true });
  }

  // Track in-flight requests so ready() can wait for the page to settle.
  let inflight = 0;
  const realFetch = window.fetch.bind(window);
  window.fetch = async (...args: Parameters<typeof fetch>) => {
    const accept = new Headers(args[1]?.headers ?? (args[0] instanceof Request ? args[0].headers : undefined)).get("accept");
    const streaming = accept?.includes("text/event-stream");
    if (!streaming) inflight++;
    try {
      return await realFetch(...args);
    } finally {
      if (!streaming) inflight--;
    }
  };

  const post = async (action: string, payload: unknown) => {
    const res = await realFetch(`${CONTROL}/${action}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    const out = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
    if (!res.ok) throw new Error(`[ditto-sim] ${action}: ${out.error?.message ?? res.status}`);
    return out;
  };
  const frames = () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));

  const sim: DittoSim = {
    version: 1,
    async scenario(name) {
      await post("scenario", { name });
      location.reload();
      await new Promise(() => {}); // the page is going away
    },
    setFlags(f) {
      void post("flags", { flags: f }).then(() => location.reload());
    },
    override(matcher: string, o: Override) {
      void post("override", { matcher, override: o });
    },
    clearOverrides() {
      void post("clear-overrides", {});
    },
    clock: {
      now: () => new Date(now()).toISOString(),
      set(iso) {
        clock.baseMs = Date.parse(iso);
        clock.anchor = performance.now();
        void post("clock", { set: iso });
      },
      advance(ms) {
        clock.baseMs = now() + ms;
        clock.anchor = performance.now();
        void post("clock", { advance: ms });
      },
      rate(x) {
        clock.baseMs = now();
        clock.anchor = performance.now();
        clock.rate = x;
        void post("clock", { advance: 0, rate: x });
      },
    },
    latency(ms) {
      void post("latency", { ms });
    },
    emit(event, payload) {
      void post("emit", { event, payload });
    },
    state() {
      const xhr = new XMLHttpRequest();
      xhr.open("GET", `${CONTROL}/state`, false);
      xhr.send();
      return JSON.parse(xhr.responseText) as unknown;
    },
    async ready() {
      for (let i = 0; i < 200; i++) {
        await document.fonts?.ready;
        await frames();
        const server = (await (await realFetch(`${CONTROL}/ready`)).json()) as { inflight: number };
        if (inflight === 0 && server.inflight === 0 && document.readyState === "complete") {
          await frames();
          return;
        }
        await new Promise((r) => setTimeout(r, 25));
      }
      throw new Error("[ditto-sim] ready(): requests still in flight after 5 s");
    },
  };
  Object.defineProperty(window, "__dittoSim", { value: sim, configurable: false, enumerable: false, writable: false });
}

install();
