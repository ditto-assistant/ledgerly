/**
 * Gate `streams`: every server event the app consumes can be produced by the
 * simulator.
 *
 * App side, with the TypeScript compiler API and the web app's own tsconfig:
 *   - SSE `event:` names: the first argument of every
 *     `EventSource#addEventListener(...)` in apps/web/src, resolved through
 *     the type checker (so `for (const type of SERVER_EVENT_TYPES)` yields
 *     each type in the contract's tuple), plus `message` for `onmessage`;
 *   - handlers: the `type` discriminants of the event a handler callback of
 *     the events client receives (the function that opens the EventSource,
 *     e.g. `subscribe(onEvent: (event: ServerEvent) => void)`).
 *
 * Simulator side, statically from .ditto/simulator:
 *   - emit paths: the names `emit(world, event, payload)` handles
 *     (`event === "x"` or `case "x":`);
 *   - scripted streams: streams/*.json files with `"event": "x"`;
 *   - route frames: `sseFrame("x", ...)` with a literal name (e.g. `ready`).
 *
 * Every consumed type needs an emit path or a scripted stream; a protocol
 * frame the simulator's route always sends (`ready`) counts as covered by
 * that route. An emit path or stream must also lead somewhere: some
 * simulator code must publish an object with `type: "x"`. A stream for a
 * type the app no longer consumes is stale. Writes report/streams.json.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { REPO, SIM_DIR, WEB, fail, writeReport } from "./lib";

const rel = (file: string) => path.relative(REPO, file).split(path.sep).join("/");
const at = (sf: ts.SourceFile, node: ts.Node) => `${rel(sf.fileName)}:${sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1}`;

type Sources = Map<string, Set<string>>;
function add(into: Sources, key: string, where: string): void {
  if (!into.has(key)) into.set(key, new Set());
  into.get(key)!.add(where);
}

function walk(dir: string, test: (name: string) => boolean, out: string[] = []): string[] {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === "report" || entry.name.startsWith(".")) continue;
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(p, test, out);
    else if (test(entry.name)) out.push(p);
  }
  return out.sort();
}
const isSource = (n: string) => /\.(ts|tsx|mts|cts)$/.test(n) && !n.endsWith(".d.ts");

/** String literal members of a type (a literal, or a union of literals). */
function literals(type: ts.Type): string[] {
  if (type.isStringLiteral()) return [type.value];
  if (type.isUnion()) return type.types.flatMap(literals);
  return [];
}

function isEventSource(checker: ts.TypeChecker, expr: ts.Expression): boolean {
  const type = checker.getTypeAtLocation(expr);
  return type.getSymbol()?.getName() === "EventSource" || checker.typeToString(type) === "EventSource";
}

export interface Consumed {
  /** SSE `event:` names the app listens for. */
  names: Sources;
  /** Event `type`s the events client hands to handlers. */
  handled: Sources;
}

/** Statically extracts the server events the web app consumes. */
export function consumedEvents(): Consumed {
  const configPath = path.join(WEB, "tsconfig.json");
  const cfg = ts.readConfigFile(configPath, ts.sys.readFile);
  if (cfg.error) fail(`apps/web/tsconfig.json: ${ts.flattenDiagnosticMessageText(cfg.error.messageText, "\n")}`);
  const parsed = ts.parseJsonConfigFileContent(cfg.config, ts.sys, WEB);
  // Only files that open an EventSource; the checker follows their imports.
  const roots = walk(path.join(WEB, "src"), isSource).filter((f) => readFileSync(f, "utf8").includes("EventSource"));
  if (roots.length === 0) fail("found no EventSource in apps/web/src; the events client moved?");
  const program = ts.createProgram({ rootNames: roots, options: { ...parsed.options, noEmit: true, incremental: false } });
  const checker = program.getTypeChecker();

  const names: Sources = new Map();
  const handled: Sources = new Map();
  for (const file of roots) {
    const sf = program.getSourceFile(file);
    if (!sf) continue;
    const visit = (node: ts.Node): void => {
      // source.addEventListener(<name>, ...)
      if (
        ts.isCallExpression(node) &&
        ts.isPropertyAccessExpression(node.expression) &&
        node.expression.name.text === "addEventListener" &&
        node.arguments[0] &&
        isEventSource(checker, node.expression.expression)
      ) {
        const found = literals(checker.getTypeAtLocation(node.arguments[0]));
        if (found.length === 0) fail(`${at(sf, node)}: addEventListener name is not a string literal type; gate:streams cannot resolve it`);
        for (const n of found) add(names, n, at(sf, node));
      }
      // source.onmessage = ...
      if (
        ts.isBinaryExpression(node) &&
        node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
        ts.isPropertyAccessExpression(node.left) &&
        node.left.name.text === "onmessage" &&
        isEventSource(checker, node.left.expression)
      ) {
        add(names, "message", at(sf, node));
      }
      // The function that opens the EventSource: the event each handler parameter receives.
      if (ts.isNewExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "EventSource") {
        let fn: ts.Node | undefined = node.parent;
        while (fn && !ts.isFunctionLike(fn)) fn = fn.parent;
        if (fn && ts.isFunctionLike(fn)) {
          for (const param of fn.parameters) {
            for (const sig of checker.getTypeAtLocation(param).getNonNullableType().getCallSignatures()) {
              const first = sig.getParameters()[0];
              if (!first) continue;
              const eventType = checker.getTypeOfSymbolAtLocation(first, param);
              for (const member of eventType.isUnion() ? eventType.types : [eventType]) {
                const typeProp = member.getProperty("type");
                if (!typeProp) continue;
                for (const t of literals(checker.getTypeOfSymbolAtLocation(typeProp, param))) add(handled, t, at(sf, param));
              }
            }
          }
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }
  return { names, handled };
}

export interface Produced {
  emit: Sources;
  streams: Sources;
  frames: Sources;
  published: Sources;
}

/** Statically extracts what the simulator can produce. */
export function producedEvents(): Produced {
  const emit: Sources = new Map();
  const frames: Sources = new Map();
  const published: Sources = new Map();
  for (const file of walk(SIM_DIR, isSource).filter((f) => !/[/\\](scripts|test)[/\\]/.test(rel(f)))) {
    const sf = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
    const visit = (node: ts.Node, eventParam: string | undefined): void => {
      let param = eventParam;
      // function emit(world, event, payload) / const emit = (world, event) => ...
      if (ts.isFunctionLike(node)) {
        const name = node.name && ts.isIdentifier(node.name) ? node.name.text : ts.isVariableDeclaration(node.parent) && ts.isIdentifier(node.parent.name) ? node.parent.name.text : undefined;
        const p = node.parameters.find((x) => ts.isIdentifier(x.name) && x.name.text === "event");
        if (name === "emit" && p) param = "event";
      }
      if (param) {
        if (ts.isBinaryExpression(node) && [ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.EqualsEqualsToken].includes(node.operatorToken.kind)) {
          const [a, b] = [node.left, node.right];
          if (ts.isIdentifier(a) && a.text === param && ts.isStringLiteralLike(b)) add(emit, b.text, at(sf, node));
          if (ts.isIdentifier(b) && b.text === param && ts.isStringLiteralLike(a)) add(emit, a.text, at(sf, node));
        }
        if (ts.isSwitchStatement(node) && ts.isIdentifier(node.expression) && node.expression.text === param) {
          for (const c of node.caseBlock.clauses) if (ts.isCaseClause(c) && ts.isStringLiteralLike(c.expression)) add(emit, c.expression.text, at(sf, c));
        }
      }
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "sseFrame" && node.arguments[0] && ts.isStringLiteralLike(node.arguments[0])) {
        add(frames, node.arguments[0].text, at(sf, node));
      }
      // publish(world, { type: "x", ... }) and any event object literal in the simulator.
      if (ts.isObjectLiteralExpression(node)) {
        for (const prop of node.properties) {
          if (ts.isPropertyAssignment(prop) && ts.isIdentifier(prop.name) && prop.name.text === "type" && ts.isStringLiteralLike(prop.initializer)) {
            add(published, prop.initializer.text, at(sf, node));
          }
        }
      }
      ts.forEachChild(node, (child) => visit(child, param));
    };
    visit(sf, undefined);
  }

  const streams: Sources = new Map();
  for (const file of walk(path.join(SIM_DIR, "streams"), (n) => n.endsWith(".json"))) {
    const doc = JSON.parse(readFileSync(file, "utf8")) as { event?: unknown; events?: unknown };
    const events = [doc.event, ...(Array.isArray(doc.events) ? doc.events : [])].filter((e): e is string => typeof e === "string");
    for (const e of events) add(streams, e, rel(file));
  }
  return { emit, streams, frames, published };
}

const list = (s: Iterable<string> | undefined) => [...(s ?? [])].join(", ");
const flat = (s: Sources, k: string) => list(s.get(k));

if (import.meta.url === `file://${process.argv[1]}`) {
  const { names, handled } = consumedEvents();
  const { emit, streams, frames, published } = producedEvents();
  const consumed = [...new Set([...names.keys(), ...handled.keys()])].sort();
  const problems: string[] = [];

  const rows = consumed.map((type) => {
    const by = [...new Set([...(names.get(type) ?? []), ...(handled.get(type) ?? [])])];
    const via: string[] = [];
    if (emit.has(type)) via.push(`emit (${flat(emit, type)})`);
    if (streams.has(type)) via.push(`stream (${flat(streams, type)})`);
    // A frame the simulator's route sends with a literal name on every connection, e.g. `ready`.
    const routeFrame = frames.has(type) && !handled.has(type);
    if (routeFrame) via.push(`route frame (${flat(frames, type)})`);
    if (via.length === 0) {
      problems.push(`${type} is consumed (${by.join(", ")}) but the simulator has no scripted stream or emit path for it: add a streams/*.json with "event": "${type}" or an emit("${type}") branch that publishes it`);
    } else if (!routeFrame && !published.has(type)) {
      problems.push(`${type} has ${via.join(" and ")} but no simulator code publishes an event with type "${type}"`);
    }
    return { type, consumedBy: by.sort(), via, published: [...(published.get(type) ?? [])].sort() };
  });
  for (const [type, where] of streams) {
    if (!consumed.includes(type)) problems.push(`stale stream: ${list(where)} scripts ${type}, which the app no longer consumes`);
  }

  writeReport("streams.json", { events: rows, emitPaths: [...emit.keys()].sort(), streams: [...streams.keys()].sort() });
  if (problems.length) fail(`streams: ${problems.length} problem(s)\n  ${problems.join("\n  ")}`);
  console.log(`✓ streams: ${rows.length} consumed server events (${consumed.join(", ")}), each with a scripted stream, an emit path or a route frame`);
}
