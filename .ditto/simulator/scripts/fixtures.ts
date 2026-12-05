/**
 * Gate `fixtures`: every fixture, scenario and stream file parses, and every
 * world each scenario builds answers every read with values that pass the
 * app's own contract schemas. Never loosen a schema to pass: fix the data.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { ClientList, Integrations, Invoice, InvoiceList, RevenueReport, Session } from "@ledgerly/contract";
import { SIM_DIR, fail, setSimEnv, sim } from "./lib";

setSimEnv();
const { SCENARIOS } = await import("../world/scenarios");
const world = await import("../world");
const schema = await import("../world/schema");

const problems: string[] = [];
const check = (what: string, fn: () => unknown) => {
  try {
    fn();
  } catch (err) {
    problems.push(`${what}: ${err instanceof Error ? err.message.split("\n").slice(0, 6).join(" ") : String(err)}`);
  }
};

const files = (dir: string) => readdirSync(path.join(SIM_DIR, dir)).filter((f) => f.endsWith(".json"));
const read = (dir: string, f: string) => JSON.parse(readFileSync(path.join(SIM_DIR, dir, f), "utf8")) as unknown;
check("fixtures/business.json", () => schema.BusinessFile.parse(read("fixtures", "business.json")));
check("fixtures/clients.json", () => schema.ClientsFile.parse(read("fixtures", "clients.json")));
check("fixtures/invoices.json", () => schema.InvoicesFile.parse(read("fixtures", "invoices.json")));
check("fixtures/catalog.json", () => schema.CatalogFile.parse(read("fixtures", "catalog.json")));
for (const f of files("scenarios")) check(`scenarios/${f}`, () => schema.ScenarioFile.parse(read("scenarios", f)));
for (const f of files("streams")) {
  check(`streams/${f}`, () => (f.startsWith("reminder-") ? schema.ReminderStreamFile : schema.PaymentsStreamFile).parse(read("streams", f)));
}

const declared = [...sim.scenarios].sort().join(",");
const present = files("scenarios").map((f) => f.replace(/\.json$/, "")).sort().join(",");
if (declared !== present || Object.keys(SCENARIOS).sort().join(",") !== declared) {
  problems.push(`scenario files (${present}), world/scenarios.ts and [simulator] scenarios (${declared}) disagree`);
}

let checked = 0;
for (const name of sim.scenarios) {
  const w = world.createWorld(name, "gate");
  check(`${name}: invoice list`, () => {
    for (const f of ["all", "draft", "sent", "overdue", "paid"] as const) InvoiceList.parse(world.listInvoices(w, f));
  });
  for (const inv of w.invoices) {
    check(`${name}: invoice ${inv.key}`, () => Invoice.parse(world.getInvoice(w, inv.id)));
    checked++;
  }
  check(`${name}: clients`, () => ClientList.parse({ clients: world.listClients(w) }));
  check(`${name}: revenue`, () => [6, 12, 24].forEach((m) => RevenueReport.parse(world.revenue(w, m))));
  check(`${name}: integrations`, () => Integrations.parse(w.integrations));
  check(`${name}: session`, () => Session.parse({ user: { id: w.user.id, name: w.user.name, email: w.user.email }, session: { id: w.sessionId, expiresAt: new Date().toISOString() } }));
  // Deterministic: the same scenario builds the same world.
  const again = world.createWorld(name, "gate-2");
  if (JSON.stringify(world.listInvoices(again, "all")) !== JSON.stringify(world.listInvoices(w, "all"))) {
    problems.push(`${name}: two builds of the world differ`);
  }
  console.log(`  ${name}: ${w.clients.length} clients, ${w.invoices.length} invoices, ${w.payments.length} payments`);
}

if (problems.length) fail(`fixtures gate: ${problems.length} problem(s)\n  ${problems.join("\n  ")}`);
console.log(`✓ fixtures: ${sim.scenarios.length} scenarios, ${checked} invoices valid against @ledgerly/contract`);
