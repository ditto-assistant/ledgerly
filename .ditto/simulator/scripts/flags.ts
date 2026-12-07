/**
 * Gate `flags`: the simulator knows exactly the app's feature flags.
 *
 * App side: the keys of the registry export named by [simulator] flags
 * (`source` + `export`, read with the TypeScript compiler API) and the keys
 * of the GrowthBook payload (`payload`).
 *
 * Simulator side: the keys of fixtures/flags.json (the per-scenario flag
 * fixture), the `flags` of every scenario, and every flag the simulator sets
 * itself through setFlags({...}) in its scripts, tests and runtime.
 *
 * The two sets must be equal. A flag the app added that the simulator does
 * not know is "missing"; a flag the simulator still names that the app
 * dropped is "extra". Writes report/flags.json.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { parse as parseToml } from "smol-toml";
import ts from "typescript";
import { REPO, SIM_DIR, fail, sim, writeReport } from "./lib";

interface FlagsConfig {
  source: string;
  export?: string;
  payload?: string;
}

/** Where a flag key was found, as `file:line` or `file` for JSON. */
type Sources = Map<string, Set<string>>;

const rel = (file: string) => path.relative(REPO, file).split(path.sep).join("/");

function add(into: Sources, key: string, where: string): void {
  if (!into.has(key)) into.set(key, new Set());
  into.get(key)!.add(where);
}

function readFlagsConfig(): FlagsConfig {
  const doc = parseToml(readFileSync(path.join(REPO, ".ditto/config.toml"), "utf8")) as {
    simulator?: { flags?: Partial<FlagsConfig> };
  };
  const flags = doc.simulator?.flags;
  if (!flags?.source) fail("[simulator] flags.source is not set in .ditto/config.toml; gate:flags has no registry to read");
  return { source: flags.source, export: flags.export, payload: flags.payload };
}

function propertyName(name: ts.PropertyName): string | undefined {
  if (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNumericLiteral(name) || ts.isNoSubstitutionTemplateLiteral(name)) return name.text;
  return undefined;
}

/** `{ ... } as const satisfies X` and friends down to the object literal. */
function unwrapObject(expr: ts.Expression | undefined): ts.ObjectLiteralExpression | undefined {
  let e = expr;
  while (e && (ts.isAsExpression(e) || ts.isSatisfiesExpression(e) || ts.isParenthesizedExpression(e) || ts.isTypeAssertionExpression(e))) e = e.expression;
  return e && ts.isObjectLiteralExpression(e) ? e : undefined;
}

function objectKeys(obj: ts.ObjectLiteralExpression, file: ts.SourceFile, into: Sources): void {
  for (const p of obj.properties) {
    if (!ts.isPropertyAssignment(p) && !ts.isShorthandPropertyAssignment(p) && !ts.isMethodDeclaration(p)) continue;
    const key = propertyName(p.name);
    if (key !== undefined) add(into, key, `${rel(file.fileName)}:${file.getLineAndCharacterOfPosition(p.getStart(file)).line + 1}`);
  }
}

function parseTs(file: string): ts.SourceFile {
  return ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
}

/** Keys of `export const <name> = { ... }` in the registry module. */
export function registryKeys(cfg: FlagsConfig): Sources {
  const file = path.join(REPO, cfg.source);
  if (!existsSync(file)) fail(`flags.source ${cfg.source} does not exist; the registry moved?`);
  const exportName = cfg.export ?? "FLAGS";
  const sf = parseTs(file);
  const keys: Sources = new Map();
  let found = false;
  for (const stmt of sf.statements) {
    if (!ts.isVariableStatement(stmt)) continue;
    if (!stmt.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) continue;
    for (const decl of stmt.declarationList.declarations) {
      if (!ts.isIdentifier(decl.name) || decl.name.text !== exportName) continue;
      const obj = unwrapObject(decl.initializer);
      if (!obj) fail(`${cfg.source}: export ${exportName} is not an object literal; gate:flags cannot read its keys`);
      objectKeys(obj, sf, keys);
      found = true;
    }
  }
  if (!found) fail(`${cfg.source} has no \`export const ${exportName} = { ... }\``);
  return keys;
}

/** Keys of the GrowthBook payload: `{ features: { <key>: ... } }`. */
export function payloadKeys(cfg: FlagsConfig): Sources {
  const keys: Sources = new Map();
  if (!cfg.payload) return keys;
  const file = path.join(REPO, cfg.payload);
  if (!existsSync(file)) fail(`flags.payload ${cfg.payload} does not exist`);
  const doc = JSON.parse(readFileSync(file, "utf8")) as { features?: Record<string, unknown> };
  for (const key of Object.keys(doc.features ?? {})) add(keys, key, cfg.payload);
  return keys;
}

function walkTs(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === "report") continue;
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) walkTs(p, out);
    else if (/\.(ts|tsx|mts|cts)$/.test(entry.name) && !entry.name.endsWith(".d.ts")) out.push(p);
  }
  return out.sort();
}

/** Every flag the simulator names: the flag fixture, scenario flags and setFlags() calls. */
export function simulatorKeys(): { keys: Sources; problems: string[] } {
  const keys: Sources = new Map();
  const problems: string[] = [];

  const fixtureFile = path.join(SIM_DIR, "fixtures/flags.json");
  if (!existsSync(fixtureFile)) {
    problems.push("fixtures/flags.json is missing: list every registry flag with its value in each scenario");
  } else {
    const fixture = JSON.parse(readFileSync(fixtureFile, "utf8")) as { flags?: Record<string, Record<string, unknown>> };
    for (const [key, byScenario] of Object.entries(fixture.flags ?? {})) {
      add(keys, key, rel(fixtureFile));
      for (const scenario of sim.scenarios) {
        if (typeof byScenario?.[scenario] !== "boolean") problems.push(`fixtures/flags.json: ${key} has no boolean for scenario ${scenario}`);
      }
      for (const scenario of Object.keys(byScenario ?? {})) {
        if (!sim.scenarios.includes(scenario)) problems.push(`fixtures/flags.json: ${key} names unknown scenario ${scenario}`);
      }
    }
  }

  const scenarioDir = path.join(SIM_DIR, "scenarios");
  for (const name of readdirSync(scenarioDir).filter((f) => f.endsWith(".json")).sort()) {
    const s = JSON.parse(readFileSync(path.join(scenarioDir, name), "utf8")) as { flags?: Record<string, unknown> };
    for (const key of Object.keys(s.flags ?? {})) add(keys, key, `.ditto/simulator/scenarios/${name}`);
  }

  // setFlags({ "<key>": true }) anywhere in the simulator's own code.
  for (const file of walkTs(SIM_DIR)) {
    const sf = parseTs(file);
    const visit = (node: ts.Node): void => {
      if (ts.isCallExpression(node)) {
        const callee = node.expression;
        const name = ts.isIdentifier(callee) ? callee.text : ts.isPropertyAccessExpression(callee) ? callee.name.text : "";
        const arg = unwrapObject(node.arguments[0]);
        if (name === "setFlags" && arg) objectKeys(arg, sf, keys);
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }
  return { keys, problems };
}

const show = (s: Sources, key: string) => [...(s.get(key) ?? [])].join(", ");

if (import.meta.url === `file://${process.argv[1]}`) {
  const cfg = readFlagsConfig();
  const registry = registryKeys(cfg);
  const payload = payloadKeys(cfg);
  const app: Sources = new Map();
  for (const s of [registry, payload]) for (const [k, w] of s) for (const where of w) add(app, k, where);
  const { keys: simulator, problems } = simulatorKeys();

  if (cfg.payload) {
    for (const k of registry.keys()) if (!payload.has(k)) problems.push(`${k} is in the registry (${show(registry, k)}) but not in the payload ${cfg.payload}`);
    for (const k of payload.keys()) if (!registry.has(k)) problems.push(`${k} is in the payload ${cfg.payload} but not in the registry ${cfg.source}`);
  }
  const missing = [...app.keys()].filter((k) => !simulator.has(k)).sort();
  const extra = [...simulator.keys()].filter((k) => !app.has(k)).sort();
  for (const k of missing) problems.push(`missing: ${k} (${show(app, k)}) is unknown to the simulator; add it to fixtures/flags.json with its value in every scenario`);
  for (const k of extra) problems.push(`extra: ${k} (${show(simulator, k)}) is not an app flag anymore; remove it from the simulator`);

  writeReport("flags.json", {
    app: [...app.keys()].sort(),
    simulator: [...simulator.keys()].sort(),
    missing,
    extra,
  });
  if (problems.length) fail(`flags: ${problems.length} problem(s)\n  ${problems.join("\n  ")}`);
  console.log(`✓ flags: the simulator knows all ${app.size} app flags (${[...app.keys()].sort().join(", ")}); 0 missing, 0 extra`);
}
