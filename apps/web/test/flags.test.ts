import { describe, expect, it, vi } from "vitest";
import features from "../flags/features.json";
import { FLAG_KEYS, FLAGS, defaultFlagValues } from "@/lib/flags/registry";

vi.mock("server-only", () => ({}));

describe("flag registry", () => {
  it("lists exactly the flags in flags/features.json", () => {
    expect(Object.keys(features.features).sort()).toEqual([...FLAG_KEYS].sort());
  });

  it("uses the same defaults as the features file", () => {
    for (const key of FLAG_KEYS) {
      expect(features.features[key].defaultValue, key).toBe(FLAGS[key].default);
    }
  });

  it("has defaults for every flag", () => {
    expect(Object.keys(defaultFlagValues()).sort()).toEqual([...FLAG_KEYS].sort());
  });
});

describe("GrowthBook evaluation (local features file)", () => {
  it("turns the beta dashboard on only for beta testers", async () => {
    const { evaluateFlags, flagAttributes } = await import("@/lib/flags/evaluate");
    const beta = await evaluateFlags(flagAttributes({ id: "u1", email: "ines@fernhollow.example.com" }));
    const other = await evaluateFlags(flagAttributes({ id: "u2", email: "someone@example.org" }));
    expect(beta["revenue-dashboard"]).toBe(true);
    expect(other["revenue-dashboard"]).toBe(false);
    expect(other["ai-reminders"]).toBe(true);
  });

  it("applies LEDGERLY_FLAG_OVERRIDES", async () => {
    const { evaluateFlags, parseOverrides } = await import("@/lib/flags/evaluate");
    expect(parseOverrides('{"revenue-dashboard":true,"nope":true,"ai-reminders":"x"}')).toEqual({ "revenue-dashboard": true });
    vi.stubEnv("LEDGERLY_FLAG_OVERRIDES", '{"ai-reminders":false}');
    const flags = await evaluateFlags({ id: "u", email: "a@example.org", betaTester: false });
    expect(flags["ai-reminders"]).toBe(false);
    vi.unstubAllEnvs();
  });
});
