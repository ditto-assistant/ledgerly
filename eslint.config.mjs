import js from "@eslint/js";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import globals from "globals";
import tseslint from "typescript-eslint";

const webFiles = ["apps/web/**/*.{ts,tsx}"];

export default tseslint.config(
  {
    ignores: [
      "**/node_modules/**",
      "**/.next/**",
      "**/.next-sim/**",
      "**/dist/**",
      "**/next-env.d.ts",
      "packages/contract/src/generated/**",
      "apps/web/playwright-report/**",
      "apps/web/test-results/**",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  ...[...nextVitals, ...nextTs].map((c) => ({ ...c, files: webFiles })),
  {
    files: webFiles,
    settings: { next: { rootDir: "apps/web" } },
    rules: {
      // The API seam: only src/lib/api may talk to the backend.
      "no-restricted-globals": [
        "error",
        { name: "fetch", message: "Call the backend through src/lib/api (the API seam)." },
        { name: "EventSource", message: "Subscribe through src/lib/api (the API seam)." },
      ],
    },
  },
  {
    files: ["apps/web/src/lib/api/**", "apps/web/e2e/**", "apps/web/test/**"],
    rules: { "no-restricted-globals": "off" },
  },
  {
    files: ["apps/api/**/*.ts", "packages/**/*.ts", "*.mjs", "apps/web/*.{ts,mjs}", ".ditto/simulator/**/*.{ts,cjs}"],
    languageOptions: { globals: globals.node },
  },
  {
    // The simulator's net guard is preloaded with `node --require`.
    files: [".ditto/simulator/**/*.cjs"],
    languageOptions: { sourceType: "commonjs" },
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
  {
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
    },
  },
);
