// Ditto simulator only: `.sim.ts` files are compiled solely by the simulator
// build (DITTO_SIMULATOR=1, see next.config.ts). It serves /api/* and
// /__ditto_sim/* from fictional fixtures instead of the real API.
export const dynamic = "force-dynamic";
export { GET, POST } from "@ledgerly/simulator/route";
