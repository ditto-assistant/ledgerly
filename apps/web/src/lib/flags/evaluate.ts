import "server-only";
import { GrowthBook } from "@growthbook/growthbook";
import localFeatures from "../../../flags/features.json";
import { FLAG_KEYS, FLAGS, type FlagValues } from "./registry";

export interface FlagAttributes {
  id: string;
  email: string;
  /** Members of the demo business (fernhollow.example.com) are in the beta. */
  betaTester: boolean;
}

export function flagAttributes(user: { id: string; email: string }): FlagAttributes {
  return { id: user.id, email: user.email, betaTester: user.email.endsWith("@fernhollow.example.com") };
}

export function parseOverrides(raw: string | undefined): Partial<FlagValues> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return Object.fromEntries(
      Object.entries(parsed).filter(([k, v]) => k in FLAGS && typeof v === "boolean"),
    ) as Partial<FlagValues>;
  } catch {
    console.warn("[flags] LEDGERLY_FLAG_OVERRIDES is not valid JSON; ignoring");
    return {};
  }
}

export function flagSource(): "growthbook" | "local" {
  return process.env.GROWTHBOOK_CLIENT_KEY ? "growthbook" : "local";
}

/** Evaluates every registry flag for a user with the GrowthBook SDK. */
export async function evaluateFlags(attributes: FlagAttributes): Promise<FlagValues> {
  const remote = flagSource() === "growthbook";
  const gb = remote
    ? new GrowthBook({
        attributes,
        apiHost: process.env.GROWTHBOOK_API_HOST ?? "https://cdn.growthbook.io",
        clientKey: process.env.GROWTHBOOK_CLIENT_KEY,
      })
    : new GrowthBook({ attributes });
  if (remote) {
    const res = await gb.init({ timeout: 1500 });
    if (!res.success) {
      console.warn("[flags] GrowthBook unreachable; using local features file");
      gb.initSync({ payload: localFeatures });
    }
  } else {
    gb.initSync({ payload: localFeatures });
  }
  gb.setForcedFeatures(new Map(Object.entries(parseOverrides(process.env.LEDGERLY_FLAG_OVERRIDES))));
  const values = Object.fromEntries(FLAG_KEYS.map((k) => [k, gb.getFeatureValue(k, FLAGS[k].default)])) as FlagValues;
  gb.destroy();
  return values;
}
