/**
 * VENDORED from @heyditto/sim-runtime (Next.js plugin). Do not edit by hand.
 *
 * `withDittoSimulator(config)` returns `config` unchanged unless the build
 * runs with DITTO_SIMULATOR=1. In simulator mode it:
 *   - builds into its own distDir, so a simulator build never overwrites the
 *     production one;
 *   - adds `sim.ts(x)` page extensions, so the sim-only route handler and
 *     proxy (`*.sim.ts`) exist only in this build;
 *   - aliases every seam in .ditto/simulator/seams.json;
 *   - injects the browser runtime before hydration;
 *   - drops the /api rewrite to the real backend (the simulator serves /api)
 *     and maps /__ditto_sim/* to the control API.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import type { NextConfig } from "next";
import { parse } from "smol-toml";

export interface Seam {
  /** The repo-relative file the seam replaces. */
  find: string;
  /** Every import specifier that reaches `find` (Turbopack aliases by specifier). */
  specifiers: string[];
  replacement: string;
  reason: string;
}

export function simulatorEnabled(): boolean {
  return process.env.DITTO_SIMULATOR === "1";
}

/** The [simulator] table of .ditto/config.toml. */
export function loadSimulatorConfig(repoRoot: string): Record<string, unknown> {
  const doc = parse(readFileSync(path.join(repoRoot, ".ditto/config.toml"), "utf8")) as Record<string, unknown>;
  const sim = doc.simulator as Record<string, unknown> | undefined;
  if (!sim) throw new Error("[ditto-sim] .ditto/config.toml has no [simulator] table");
  return sim;
}

export function withDittoSimulator(
  config: NextConfig,
  opts: { repoRoot: string; clientEntry: string },
): NextConfig {
  if (!simulatorEnabled()) return config;
  const sim = loadSimulatorConfig(opts.repoRoot);
  const dittoDir = path.join(opts.repoRoot, ".ditto");
  const seams = JSON.parse(readFileSync(path.join(dittoDir, String(sim.seams)), "utf8")) as Seam[];
  const abs = (p: string) => path.join(opts.repoRoot, p);
  const resolveAlias: Record<string, string> = { ...(config.turbopack?.resolveAlias as Record<string, string>) };
  // Turbopack resolves alias targets relative to the Next.js project dir.
  const target = (p: string) => `./${path.relative(process.cwd(), abs(p)).split(path.sep).join("/")}`;
  for (const s of seams) for (const spec of s.specifiers) resolveAlias[spec] = target(s.replacement);

  const publicConfig = JSON.stringify({
    scenarios: sim.scenarios,
    determinism: sim.determinism,
    policy: sim.policy,
  });

  return {
    ...config,
    distDir: ".next-sim",
    pageExtensions: ["sim.tsx", "sim.ts", ...(config.pageExtensions ?? ["tsx", "ts", "jsx", "js"])],
    env: { ...config.env, NEXT_PUBLIC_DITTO_SIM_CONFIG: publicConfig, DITTO_SIMULATOR: "1" },
    instrumentationClientInject: [...(config.instrumentationClientInject ?? []), opts.clientEntry],
    turbopack: { ...config.turbopack, root: opts.repoRoot, resolveAlias },
    async rewrites() {
      return [{ source: "/__ditto_sim/:path*", destination: "/api/__ditto_sim/:path*" }];
    },
  };
}
