/** Runs every gate in plan order and writes report/gates.json. */
import { execFileSync } from "node:child_process";
import { SIM_DIR, writeReport } from "./lib";

const gates = ["detect", "surface", "fixtures", "flags", "streams", "pii", "build", "coverage", "determinism", "prod-clean"];
const results: Record<string, { ok: boolean; seconds: number }> = {};
let failed = false;
for (const g of gates) {
  const t = Date.now();
  try {
    if (g === "build") execFileSync("pnpm", ["--filter", "@ledgerly/web", "sim:build"], { stdio: "inherit" });
    else execFileSync("pnpm", ["exec", "tsx", `scripts/${g}.ts`], { cwd: SIM_DIR, stdio: "inherit" });
    results[g] = { ok: true, seconds: Math.round((Date.now() - t) / 1000) };
  } catch {
    results[g] = { ok: false, seconds: Math.round((Date.now() - t) / 1000) };
    failed = true;
  }
}
writeReport("gates.json", results);
console.log(Object.entries(results).map(([g, r]) => `${r.ok ? "✓" : "✗"} ${g} (${r.seconds}s)`).join("\n"));
process.exit(failed ? 1 : 0);
