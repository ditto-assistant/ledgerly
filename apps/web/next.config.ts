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

export default config;
