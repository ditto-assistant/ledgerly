import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { app, openApiDocument } from "../src/app";

describe("HTTP app (no database needed)", () => {
  it("reports health", async () => {
    const res = await app.request("/api/health");
    expect(res.status).toBe(200);
  });

  it.each(["/api/invoices", "/api/clients", "/api/events", "/api/reports/revenue", "/api/integrations"])(
    "requires a session for %s",
    async (path) => {
      const res = await app.request(path);
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: { code: "unauthorized", message: "Sign in to continue" } });
    },
  );

  it("serves the OpenAPI document", async () => {
    const res = await app.request("/api/openapi.json");
    expect(res.status).toBe(200);
    expect(((await res.json()) as { openapi: string }).openapi).toBe("3.1.0");
  });
});

describe("OpenAPI contract", () => {
  const doc = openApiDocument();

  it("gives every operation an operationId", () => {
    for (const [path, item] of Object.entries(doc.paths ?? {})) {
      for (const [method, op] of Object.entries(item as Record<string, { operationId?: string }>)) {
        expect(op.operationId, `${method.toUpperCase()} ${path}`).toBeTruthy();
      }
    }
  });

  it("matches the committed packages/contract/openapi.json (run `pnpm openapi`)", () => {
    const committed = JSON.parse(readFileSync(new URL("../../../packages/contract/openapi.json", import.meta.url), "utf8"));
    expect(JSON.parse(JSON.stringify(doc))).toEqual(committed);
  });
});
