import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

// Share the repo-root .env with the API (optional).
const rootEnv = fileURLToPath(new URL("../../.env", import.meta.url));
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

const apiUrl = process.env.API_URL ?? "http://localhost:4000";

const config: NextConfig = {
  transpilePackages: ["@ledgerly/contract"],
  // Keep the dev overlay badge out of screenshots and recordings.
  devIndicators: false,
  // The browser talks to the API through this same origin, so auth cookies
  // are first-party and there is no CORS. Server-side code calls API_URL
  // directly (see src/lib/api/server.ts).
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${apiUrl}/api/:path*` }];
  },
};

// Ditto simulator build (`pnpm sim:build`): the app on fictional fixtures,
// with no API, database or network. Loaded only when DITTO_SIMULATOR=1, so
// a normal build never resolves .ditto/simulator. See .ditto/simulator/SIMULATOR.md.
async function nextConfig(): Promise<NextConfig> {
  if (process.env.DITTO_SIMULATOR !== "1") return config;
  const { withDittoSimulator } = await import("@ledgerly/simulator/next");
  return withDittoSimulator(
    { ...config, transpilePackages: [...(config.transpilePackages ?? []), "@ledgerly/simulator"] },
    { repoRoot: fileURLToPath(new URL("../..", import.meta.url)), clientEntry: "@ledgerly/simulator/client" },
  );
}

export default nextConfig;
