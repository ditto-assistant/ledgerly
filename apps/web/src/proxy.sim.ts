// Ditto simulator only (see route.sim.ts): one simulated world per browser.
import type { NextRequest } from "next/server";
import { simulatorProxy } from "@ledgerly/simulator/proxy";

export function proxy(req: NextRequest) {
  return simulatorProxy(req);
}

export const config = { matcher: ["/((?!_next/|favicon.ico).*)"] };
