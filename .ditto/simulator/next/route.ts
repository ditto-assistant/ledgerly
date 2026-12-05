/**
 * The simulator's /api/* (and, through a rewrite, /__ditto_sim/*). Mounted by
 * apps/web/src/app/api/[...path]/route.sim.ts, which only the simulator build
 * compiles.
 */
import { handle } from "../runtime/server";
import { ledgerlyHost } from "./host";

ledgerlyHost();

export const GET = handle;
export const POST = handle;
