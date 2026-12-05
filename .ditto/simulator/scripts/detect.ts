/** Gate `detect`: what the simulator targets, from the repo itself. Writes report/detect.json. */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { REPO, WEB, writeReport } from "./lib";

const pkg = (p: string) => JSON.parse(readFileSync(path.join(REPO, p), "utf8")) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
const web = pkg("apps/web/package.json");
const deps = { ...web.dependencies, ...web.devDependencies };
const src = (p: string) => readFileSync(path.join(WEB, p), "utf8");

const detect = {
  apiClient: {
    kind: "openapi-fetch + hand-written fetch",
    module: "apps/web/src/lib/api/client.ts",
    transports: ["apps/web/src/lib/api/server.ts", "apps/web/src/lib/api/browser.ts"],
    validation: "zod (@ledgerly/contract)",
    lintEnforced: readFileSync(path.join(REPO, "eslint.config.mjs"), "utf8").includes("Call the backend through src/lib/api"),
  },
  auth: { kind: "better-auth (server)", seam: "apps/web/src/lib/auth/{server.ts,session.tsx}", viaApiSeam: src("src/lib/auth/session.tsx").includes("browserApi.auth") },
  clock: ["apps/web/src/components/use-now.ts", "apps/web/src/lib/dates.ts"],
  flags: { system: "growthbook", version: deps["@growthbook/growthbook"], registry: "apps/web/src/lib/flags/registry.ts", payload: "apps/web/flags/features.json" },
  framework: { name: "next", version: deps.next, router: "app", rendering: "ssr+client", bundler: "turbopack" },
  openapi: "packages/contract/openapi.json",
  packageManager: "pnpm",
  randomness: ["apps/web/src/lib/random.ts (Math.random)"],
  realtime: [
    { kind: "sse", path: "/api/events", consumer: "apps/web/src/components/payment-toasts.tsx" },
    { kind: "sse-over-fetch", path: "/api/invoices/{id}/reminders/draft", consumer: "apps/web/src/app/(app)/invoices/[id]/reminder-drafter.tsx" },
  ],
  thirdParty: { browser: ["stripe checkout (redirect URL only)"], serverOnly: ["stripe", "slack webhook", "llm"] },
  lockfile: existsSync(path.join(REPO, "pnpm-lock.yaml")) ? "pnpm-lock.yaml" : null,
};
console.log(`detect: next ${detect.framework.version}, ${detect.apiClient.kind}, growthbook ${detect.flags.version}, ${detect.realtime.length} streams`);
writeReport("detect.json", detect);
