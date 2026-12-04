import "server-only";
import { cookies } from "next/headers";
import { createLedgerlyApi } from "./client";

/** API client for Server Components, Server Actions and Route Handlers. Forwards the session cookie. */
export async function serverApi() {
  const cookieHeader = (await cookies()).toString();
  return createLedgerlyApi({
    baseUrl: process.env.API_URL ?? "http://localhost:4000",
    headers: (): Record<string, string> => (cookieHeader ? { cookie: cookieHeader } : {}),
  });
}
