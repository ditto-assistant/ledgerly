/**
 * Gate `surface`: every (method, path) that reaches the API seam, from the
 * OpenAPI document and from the seam module itself (Better Auth routes, the
 * raw fetch stream and EventSource are not in the OpenAPI document).
 * Writes report/surface.json.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { REPO, fail, writeReport } from "./lib";

export interface Operation {
  method: string;
  path: string;
  operationId: string | null;
  source: "openapi" | "client";
  /** Called from the web app's API seam (client.ts). */
  calledByClient: boolean;
  response: string | null;
}

export function extractSurface(): Operation[] {
  const doc = JSON.parse(readFileSync(path.join(REPO, "packages/contract/openapi.json"), "utf8")) as {
    paths: Record<string, Record<string, { operationId?: string; responses?: Record<string, { content?: Record<string, { schema?: { $ref?: string } }> }> }>>;
  };
  const client = readFileSync(path.join(REPO, "apps/web/src/lib/api/client.ts"), "utf8");

  // Calls in the seam: http.GET("/api/x"), raw(`/api/x/${id}`), authPost("sign-in/email"), new EventSource(`.../api/events`).
  const called = new Set<string>();
  for (const m of client.matchAll(/http\.(GET|POST|PUT|PATCH|DELETE)\(\s*"([^"]+)"/g)) called.add(`${m[1]} ${m[2]}`);
  for (const m of client.matchAll(/authPost\("([^"]+)"/g)) called.add(`POST /api/auth/${m[1]}`);
  for (const m of client.matchAll(/raw\(`([^`]+)`(?:,\s*\{\s*method:\s*"(\w+)")?/g)) {
    const p = m[1]!.replace(/\$\{encodeURIComponent\((\w+)\)\}/g, "{$1}");
    // raw(`/api/auth/${path}`) is authPost's own helper, counted through authPost above.
    if (!p.includes("${")) called.add(`${m[2] ?? "GET"} ${p}`);
  }
  for (const m of client.matchAll(/raw\("([^"]+)"\)/g)) called.add(`GET ${m[1]}`);
  const es = /new EventSource\(`\$\{transport\.baseUrl\}([^`]+)`/.exec(client);
  if (es) called.add(`GET ${es[1]}`);
  if (called.size === 0) fail("found no calls in apps/web/src/lib/api/client.ts; the seam moved?");

  const ops: Operation[] = [];
  for (const [p, methods] of Object.entries(doc.paths)) {
    for (const [method, op] of Object.entries(methods)) {
      const M = method.toUpperCase();
      const ok = Object.entries(op.responses ?? {}).find(([code]) => code.startsWith("2"))?.[1];
      const ref = ok?.content && Object.values(ok.content)[0]?.schema?.$ref;
      ops.push({ method: M, path: p, operationId: op.operationId ?? null, source: "openapi", calledByClient: called.has(`${M} ${p}`), response: ref ? ref.split("/").pop()! : null });
      called.delete(`${M} ${p}`);
    }
  }
  for (const key of called) {
    const [method, p] = key.split(" ") as [string, string];
    ops.push({ method, path: p, operationId: null, source: "client", calledByClient: true, response: p.startsWith("/api/auth/") ? "better-auth" : null });
  }
  return ops.sort((a, b) => a.path.localeCompare(b.path) || a.method.localeCompare(b.method));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const ops = extractSurface();
  writeReport("surface.json", ops);
  console.log(`surface: ${ops.length} operations, ${ops.filter((o) => o.calledByClient).length} called by the client seam`);
}
