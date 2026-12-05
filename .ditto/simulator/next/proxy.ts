/**
 * Gives each browser its own world. A request without a `ditto_sim` cookie,
 * or with `?scenario=<name>`, gets a fresh world cookie before the page
 * renders, so server components and the browser read the same world. Every
 * response also carries the simulator clock for the browser runtime.
 * Mounted by apps/web/src/proxy.sim.ts (simulator build only).
 */
import { NextResponse, type NextRequest } from "next/server";
import { CLOCK_COOKIE, WORLD_COOKIE, clockCookie, newWorldCookie } from "../runtime/server";
import { ledgerlyHost } from "./host";

export function simulatorProxy(req: NextRequest): NextResponse {
  ledgerlyHost();
  const scenario = req.nextUrl.searchParams.get("scenario");
  if (scenario !== null) {
    // ?scenario=empty: fresh world, then the same URL without the parameter.
    const url = req.nextUrl.clone();
    url.searchParams.delete("scenario");
    const res = NextResponse.redirect(url, 303);
    res.cookies.set(WORLD_COOKIE, newWorldCookie(scenario), { path: "/", sameSite: "lax" });
    res.cookies.set(CLOCK_COOKIE, clockCookie(), { path: "/", sameSite: "lax" });
    return res;
  }
  let world = req.cookies.get(WORLD_COOKIE)?.value;
  const headers = new Headers(req.headers);
  if (!world) {
    world = newWorldCookie("default");
    const cookie = [headers.get("cookie"), `${WORLD_COOKIE}=${world}`].filter(Boolean).join("; ");
    headers.set("cookie", cookie);
  }
  const res = NextResponse.next({ request: { headers } });
  res.cookies.set(WORLD_COOKIE, world, { path: "/", sameSite: "lax" });
  res.cookies.set(CLOCK_COOKIE, clockCookie(), { path: "/", sameSite: "lax" });
  return res;
}
