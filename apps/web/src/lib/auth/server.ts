import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { serverApi } from "../api/server";

/** The current session (once per request), or null. */
export const getSession = cache(async () => (await serverApi()).auth.getSession());

export async function requireSession() {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  return session;
}
