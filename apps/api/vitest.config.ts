import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    env: { LLM_TEMPLATE_DELAY_MS: "0" },
  },
});
