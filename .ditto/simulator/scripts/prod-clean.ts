/**
 * Gate `prod-clean`: the production build contains no simulator code. Builds
 * the web app the normal way (into .next, as `pnpm build` does) and searches
 * every output file for the simulator's markers. Also checks the simulator
 * build no longer bundles the real API transport (the seams took effect).
 */
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { WEB, fail } from "./lib";

const MARKERS = ["__dittoSim", "ditto_sim", "@ledgerly/simulator", ".ditto/simulator", "simulator.invalid", "NEXT_PUBLIC_DITTO_SIM_CONFIG"];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = path.join(dir, n);
    return statSync(p).isDirectory() ? (n === "cache" ? [] : files(p)) : [p];
  });
}

function scan(dir: string, needles: string[]): string[] {
  const hits: string[] = [];
  for (const f of files(dir)) {
    if (f.endsWith(".map")) continue;
    const text = readFileSync(f, "latin1");
    for (const m of needles) if (text.includes(m)) hits.push(`${path.relative(WEB, f)}: ${m}`);
  }
  return hits;
}

if (!process.env.SKIP_PROD_BUILD) {
  console.log("  building production (pnpm --filter @ledgerly/web build)…");
  const env = { ...process.env };
  delete env.DITTO_SIMULATOR;
  execFileSync("pnpm", ["--filter", "@ledgerly/web", "build"], { stdio: "ignore", env });
}
const prod = path.join(WEB, ".next");
if (!existsSync(prod)) fail("no production build in apps/web/.next");
const leaks = scan(prod, MARKERS);
const manifest = readFileSync(path.join(prod, "app-path-routes-manifest.json"), "utf8");
if (manifest.includes("/api/[...path]")) leaks.push("app-path-routes-manifest.json: the simulator's /api route is in the production app");
if (existsSync(path.join(prod, "server/middleware-manifest.json")) && readFileSync(path.join(prod, "server/middleware-manifest.json"), "utf8").includes("proxy")) {
  const mm = JSON.parse(readFileSync(path.join(prod, "server/middleware-manifest.json"), "utf8")) as { middleware?: Record<string, unknown> };
  if (Object.keys(mm.middleware ?? {}).length) leaks.push("middleware-manifest.json: the simulator proxy is in the production app");
}
if (leaks.length) fail(`prod-clean: simulator code in the production build\n  ${leaks.slice(0, 20).join("\n  ")}`);

const simBuild = path.join(WEB, ".next-sim");
if (existsSync(simBuild)) {
  const real = scan(path.join(simBuild, "server"), ['process.env.API_URL ?? "http://localhost:4000"', "localhost:4000"]);
  if (real.length) fail(`prod-clean: the simulator build still bundles the real API transport (a seam did not apply)\n  ${real.join("\n  ")}`);
}
console.log(`✓ prod-clean: production build has none of ${MARKERS.length} simulator markers, no /api route or proxy; simulator build bundles no real transport`);
