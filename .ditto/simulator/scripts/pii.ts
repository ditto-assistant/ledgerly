/**
 * Gate `pii`: the fixture lint. Every string in the committed fixtures,
 * scenarios and streams, and in every world the scenarios build (including
 * the generated large account), must be fictional:
 *   - emails and URLs only on reserved example domains, *.test, localhost or
 *     [simulator.policy] fictional_domains;
 *   - phone numbers only in 555-0100..555-0199;
 *   - card-shaped digit runs only processor test numbers;
 *   - nothing that looks like an API key or token;
 *   - no person or company name that matches a repository contributor.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { SIM_DIR, fail, git, setSimEnv, sim } from "./lib";

setSimEnv();
const world = await import("../world");

const RESERVED = /(^|\.)example\.(com|org|net)$|\.test$|^localhost$|\.invalid$/i;
const fictional = new Set((sim.policy.fictional_domains ?? []).map((d) => d.toLowerCase()));
const TEST_PANS = new Set(["4242424242424242", "4000056655665556", "5555555555554444", "2223003122003222", "378282246310005", "6011111111111117"]);
const KEY_PREFIX = /\b(sk|pk|rk)_(live|test)_[A-Za-z0-9]{8,}|\bgh[pousr]_[A-Za-z0-9]{20,}|\bgithub_pat_\w{20,}|\bxox[abpr]-[\w-]{10,}|\bAKIA[0-9A-Z]{16}\b|\bAIza[\w-]{30,}|-----BEGIN [A-Z ]*PRIVATE KEY-----/;

const problems: string[] = [];

function entropy(s: string): number {
  const counts = new Map<string, number>();
  for (const c of s) counts.set(c, (counts.get(c) ?? 0) + 1);
  return [...counts.values()].reduce((h, n) => h - (n / s.length) * Math.log2(n / s.length), 0);
}

const contributors = new Set(
  git("log", "--format=%an%n%cn")
    .split("\n")
    .map((n) => n.trim().toLowerCase())
    .filter((n) => n.length > 3),
);

function domainOk(host: string): boolean {
  const h = host.toLowerCase();
  return RESERVED.test(h) || fictional.has(h);
}

function lint(where: string, s: string): void {
  for (const m of s.matchAll(/[\w.+-]+@([\w-]+(?:\.[\w-]+)+)/g)) {
    if (!domainOk(m[1]!)) problems.push(`${where}: email outside reserved domains: ${m[0]}`);
  }
  for (const m of s.matchAll(/\bhttps?:\/\/([\w.-]+)/g)) {
    if (!domainOk(m[1]!)) problems.push(`${where}: URL host outside reserved domains: ${m[0]}`);
  }
  for (const m of s.matchAll(/(?:\+?1[\s.-]?)?\(?\b(\d{3})\)?[\s.-](\d{3})[\s.-](\d{4})\b/g)) {
    const ok = m[2] === "555" && Number(m[3]) >= 100 && Number(m[3]) <= 199;
    if (!ok) problems.push(`${where}: phone number outside 555-0100..0199: ${m[0]}`);
  }
  for (const m of s.matchAll(/\b(?:\d[ -]?){13,19}\b/g)) {
    const digits = m[0].replace(/\D/g, "");
    if (digits.length >= 13 && !TEST_PANS.has(digits)) problems.push(`${where}: card-shaped number that is not a test card: ${m[0]}`);
  }
  if (KEY_PREFIX.test(s)) problems.push(`${where}: looks like an API key or token`);
  for (const m of s.matchAll(/[A-Za-z0-9+/_=-]{32,}/g)) {
    if (entropy(m[0]) > 4.2 && !/^[0-9a-f-]{36}$/.test(m[0])) problems.push(`${where}: high-entropy string (key-like): ${m[0].slice(0, 12)}…`);
  }
  const lower = s.toLowerCase();
  for (const c of contributors) {
    if (lower.includes(c)) problems.push(`${where}: matches repository contributor name "${c}"`);
  }
}

function walk(where: string, v: unknown): void {
  if (typeof v === "string") lint(where, v);
  else if (Array.isArray(v)) v.forEach((x, i) => walk(`${where}[${i}]`, x));
  else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) if (k !== "$comment") walk(`${where}.${k}`, x);
}

let files = 0;
for (const dir of ["fixtures", "scenarios", "streams"]) {
  for (const f of readdirSync(path.join(SIM_DIR, dir)).filter((n) => n.endsWith(".json"))) {
    walk(`${dir}/${f}`, JSON.parse(readFileSync(path.join(SIM_DIR, dir, f), "utf8")));
    files++;
  }
}
for (const name of sim.scenarios) {
  const w = world.createWorld(name, "pii");
  walk(`world:${name}`, { user: { name: w.user.name, email: w.user.email }, clients: w.clients, invoices: world.listInvoices(w, "all"), items: w.invoices.map((i) => i.items) });
}

if (problems.length) fail(`pii gate: ${problems.length} problem(s)\n  ${[...new Set(problems)].slice(0, 40).join("\n  ")}`);
console.log(`✓ pii: ${files} files and ${sim.scenarios.length} generated worlds are fictional (${contributors.size} contributor names checked)`);
