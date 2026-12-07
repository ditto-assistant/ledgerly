/**
 * SEAM for apps/web/src/lib/api/server.ts.
 *
 * Same export and the same transport contract (base URL plus the forwarded
 * session cookie), but `fetch` is the simulator's in-process router instead
 * of the network. The app's real API client (client.ts: openapi-fetch plus
 * Zod validation of every response) runs unchanged on top of it.
 */
import "server-only";
import { cookies } from "next/headers";
import { createLedgerlyApi } from "../../../apps/web/src/lib/api/client";
import { simFetch } from "../runtime/server";
import { ledgerlyHost } from "../next/host";

ledgerlyHost();

export async function serverApi() {
  const cookieHeader = (await cookies()).toString();
  return createLedgerlyApi({
    // Never contacted: simFetch serves every request in-process.
    baseUrl: "http://ledgerly-api.simulator.invalid",
    headers: (): Record<string, string> => (cookieHeader ? { cookie: cookieHeader } : {}),
    fetch: simFetch,
  });
}
