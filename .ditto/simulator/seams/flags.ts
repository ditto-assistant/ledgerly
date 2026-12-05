/**
 * SEAM for @/lib/flags/evaluate.
 *
 * Flags are evaluated by the app's real code: GrowthBook with the real
 * payload (flags/features.json) and the real targeting attributes, so the
 * owner of the default scenario is in the beta and a new user is not. The
 * only addition is the world's overrides (scenario `flags` and
 * window.__dittoSim.setFlags), which may name registry keys only.
 */
import "server-only";
import { cookies } from "next/headers";
import {
  type FlagAttributes,
  evaluateFlags as evaluateReal,
  flagAttributes,
  flagSource,
  parseOverrides,
} from "../../../apps/web/src/lib/flags/evaluate";
import type { FlagValues } from "../../../apps/web/src/lib/flags/registry";
import { worldFor } from "../runtime/server";
import { ledgerlyHost } from "../next/host";

ledgerlyHost();

export { flagAttributes, flagSource, parseOverrides, type FlagAttributes };

export async function evaluateFlags(attributes: FlagAttributes): Promise<FlagValues> {
  const values = await evaluateReal(attributes);
  const world = worldFor((await cookies()).toString());
  return { ...values, ...(world.flags as Partial<FlagValues>) };
}
