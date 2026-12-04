import { execSync } from "node:child_process";

/** Migrate and reseed the real Postgres database before the run. */
export default function globalSetup() {
  execSync("pnpm --filter @ledgerly/api db:migrate && pnpm --filter @ledgerly/api db:seed", {
    cwd: new URL("../../..", import.meta.url).pathname,
    stdio: "inherit",
  });
}
