/**
 * Shared helpers for the simulator gates: paths, the simulator server, a
 * network-blocking browser, and the route crawl.
 */
import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { type Browser, type BrowserContext, type Page, chromium } from "@playwright/test";
import { installDate } from "../runtime/core";
import { loadSimulatorConfig } from "../runtime/next";

export const SIM_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const REPO = path.resolve(SIM_DIR, "../..");
export const WEB = path.join(REPO, "apps/web");
export const REPORT = path.join(SIM_DIR, "report");

export const sim = loadSimulatorConfig(REPO) as {
  scenarios: string[];
  viewport: { width: number; height: number };
  ready: string;
  determinism: { clock: string; timezone: string; locale: string; seed: number };
  policy: { allow_hosts: string[]; fictional_domains?: string[] };
};

/** Lets world/ and routes/ run outside Next.js: config in the env, Date on the frozen simulator clock. */
export function setSimEnv(): void {
  const frozen = Date.parse(sim.determinism.clock);
  installDate(globalThis, () => frozen);
  process.env.NEXT_PUBLIC_DITTO_SIM_CONFIG = JSON.stringify({
    scenarios: sim.scenarios,
    determinism: sim.determinism,
    policy: sim.policy,
  });
}

export function writeReport(name: string, content: string | object): string {
  mkdirSync(REPORT, { recursive: true });
  const file = path.join(REPORT, name);
  writeFileSync(file, typeof content === "string" ? content : `${JSON.stringify(content, null, 2)}\n`);
  return file;
}

export const sha = (s: string | Buffer) => createHash("sha256").update(s).digest("hex").slice(0, 16);

export function fail(msg: string): never {
  console.error(`✗ ${msg}`);
  process.exit(1);
}

async function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const srv = createServer();
    srv.listen(0, "127.0.0.1", () => {
      const port = (srv.address() as { port: number }).port;
      srv.close(() => resolve(port));
    });
  });
}

export interface SimServer {
  url: string;
  /** Outbound connections the server process attempted to non-loopback hosts. */
  netViolations(): string[];
  stop(): void;
}

/**
 * Starts the simulator build (`sim:start`) with a network guard preloaded
 * into the server process. SIM_URL reuses a running server instead.
 */
export async function startServer(): Promise<SimServer> {
  if (process.env.SIM_URL) return { url: process.env.SIM_URL, netViolations: () => [], stop() {} };
  const port = await freePort();
  const violations: string[] = [];
  const guard = path.join(SIM_DIR, "scripts/net-guard.cjs");
  const child: ChildProcess = spawn("pnpm", ["--filter", "@ledgerly/web", "sim:start", "--port", String(port)], {
    cwd: REPO,
    env: { ...process.env, NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --require ${guard}`.trim(), TZ: sim.determinism.timezone },
    stdio: ["ignore", "pipe", "pipe"],
    detached: true,
  });
  const onData = (d: Buffer) => {
    for (const line of d.toString().split("\n")) {
      const m = /\[ditto-sim net-guard\] (.+)/.exec(line);
      if (m) violations.push(m[1]!);
      if (process.env.SIM_VERBOSE && line.trim()) console.log(`  [server] ${line}`);
    }
  };
  child.stdout?.on("data", onData);
  child.stderr?.on("data", onData);
  const url = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 120; i++) {
    try {
      if ((await fetch(`${url}${sim.ready}`)).ok) {
        return {
          url,
          netViolations: () => violations,
          stop: () => {
            try {
              process.kill(-child.pid!, "SIGTERM");
            } catch {
              child.kill("SIGTERM");
            }
          },
        };
      }
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  child.kill("SIGTERM");
  fail(`simulator server did not answer ${sim.ready} (is the simulator built? run: pnpm --filter @ledgerly/web sim:build)`);
}

export function isAllowed(url: string, base: string): boolean {
  const u = new URL(url);
  if (u.protocol === "data:" || u.protocol === "blob:" || u.protocol === "about:") return true;
  if (u.origin === new URL(base).origin) return true;
  return sim.policy.allow_hosts.includes(u.hostname);
}

export interface Browsing {
  browser: Browser;
  /** Requests the page tried to make outside the allow-list (blocked). */
  blocked: string[];
  newContext(): Promise<BrowserContext>;
  close(): Promise<void>;
}

export async function launch(base: string): Promise<Browsing> {
  const browser = await chromium.launch();
  const blocked: string[] = [];
  return {
    browser,
    blocked,
    async newContext() {
      const ctx = await browser.newContext({
        viewport: sim.viewport,
        deviceScaleFactor: 1,
        locale: sim.determinism.locale,
        timezoneId: sim.determinism.timezone,
        reducedMotion: "reduce",
        colorScheme: "light",
      });
      await ctx.route("**/*", (route) => {
        const u = route.request().url();
        if (isAllowed(u, base)) return route.continue();
        blocked.push(u);
        return route.abort("blockedbyclient");
      });
      return ctx;
    },
    close: () => browser.close(),
  };
}

/** Puts a fresh context into a scenario: a new world, then the page. */
export async function openScenario(ctx: BrowserContext, base: string, scenario: string, to: string): Promise<Page> {
  const page = await ctx.newPage();
  await page.goto(`${base}/__ditto_sim/scenario?name=${encodeURIComponent(scenario)}&to=${encodeURIComponent(to)}`);
  await settle(page);
  return page;
}

export async function settle(page: Page): Promise<void> {
  await page.waitForLoadState("load");
  await page.waitForFunction(() => Boolean(window.__dittoSim), null, { timeout: 15_000 });
  await page.evaluate(() => window.__dittoSim!.ready());
  // No caret blink or transition mid-capture.
  await page.addStyleTag({ content: "*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}" });
}

export interface Shot {
  scenario: string;
  route: string;
  /** Stable, human route label for file names. */
  slug: string;
}

/** Ids for detail routes come from the world itself (state()). */
export async function crawlTargets(ctx: BrowserContext, base: string, scenario: string): Promise<Shot[]> {
  const page = await openScenario(ctx, base, scenario, "/invoices");
  const state = (await page.evaluate(() => window.__dittoSim!.state())) as {
    invoiceRefs: { key: string; id: string; status: string; dueDate: string }[];
  };
  await page.close();
  const pick = (key: string) => state.invoiceRefs.find((r) => r.key === key)?.id;
  // Generated worlds have no fixture keys: take the first invoice in each state.
  const first = (status: string) => state.invoiceRefs.find((r) => r.status === status)?.id;
  const byStatus: Record<string, string | undefined> = {
    "invoice-overdue": state.invoiceRefs.find((r) => r.status === "sent" && r.dueDate < sim.determinism.clock.slice(0, 10))?.id,
    "invoice-draft": first("draft"),
    "invoice-paid": first("paid"),
  };
  const shots: Shot[] = [
    { route: "/invoices", slug: "invoices" },
    { route: "/invoices?status=overdue", slug: "invoices-overdue" },
    { route: "/invoices/new", slug: "invoice-new" },
    { route: "/invoices/bulk", slug: "invoice-bulk" },
    { route: "/clients", slug: "clients" },
    { route: "/reports/revenue", slug: "revenue" },
    { route: "/settings", slug: "settings" },
  ].map((s) => ({ ...s, scenario }));
  for (const [key, slug] of [
    ["i13", "invoice-overdue"],
    ["i20", "invoice-draft"],
    ["i16", "invoice-due-soon"],
    ["i10", "invoice-paid"],
  ] as const) {
    const id = pick(key) ?? (scenario === "default" ? undefined : byStatus[slug]);
    if (id) shots.push({ scenario, route: `/invoices/${id}`, slug });
  }
  if (scenario === "default") shots.push({ scenario, route: "/sign-in", slug: "sign-in" });
  return shots;
}

/** Signs the world out (for the sign-in page), through the app's own endpoint. */
export async function signOut(page: Page): Promise<void> {
  await page.evaluate(() => fetch("/api/auth/sign-out", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }));
}

/** 64-bit difference hash of the screenshot, computed in the page's canvas. */
export async function perceptualHash(page: Page, png: Buffer): Promise<string> {
  // A string, not a function: tsx would inject a __name helper the page lacks.
  return page.evaluate(`(async () => {
    const img = await createImageBitmap(await (await fetch("data:image/png;base64,${png.toString("base64")}")).blob());
    const c = new OffscreenCanvas(9, 8);
    const g = c.getContext("2d");
    g.drawImage(img, 0, 0, 9, 8);
    const d = g.getImageData(0, 0, 9, 8).data;
    const lum = (x, y) => { const i = (y * 9 + x) * 4; return 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; };
    let bits = "";
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) bits += lum(x, y) > lum(x + 1, y) ? "1" : "0";
    return BigInt("0b" + bits).toString(16).padStart(16, "0");
  })()`) as Promise<string>;
}

/** The DOM the user sees, without framework payload scripts. */
export async function domHash(page: Page): Promise<{ hash: string; html: string }> {
  const html = await page.evaluate(() => {
    const clone = document.documentElement.cloneNode(true) as HTMLElement;
    clone.querySelectorAll("script, link[rel=preload], link[rel=modulepreload], next-route-announcer").forEach((n) => n.remove());
    return clone.outerHTML;
  });
  return { hash: sha(html), html };
}

export function git(...args: string[]): string {
  return execFileSync("git", args, { cwd: REPO, encoding: "utf8" });
}
