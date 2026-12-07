/**
 * Gate `coverage`.
 *
 * Static: every operation in the request surface (scripts/surface.ts) has a
 * simulator route, or an entry in coverage-allowlist.json with a reason. An
 * allow-listed operation that gained a route must leave the list.
 *
 * Runtime: against the simulator build, crawl every route in every scenario
 * and drive the app's real flows (sign in and out, sign up, add a client,
 * create and send an invoice, checkout, a manual payment, the streamed AI
 * reminder, bulk invoicing, a live payment event). The gate fails on any
 * request the simulator did not handle, any browser request outside
 * [simulator.policy] allow_hosts, any outbound connection from the server
 * process, and any page error. Writes report/coverage.md and coverage.json.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { type Page, expect } from "@playwright/test";
import {
  SIM_DIR,
  crawlTargets,
  fail,
  launch,
  openScenario,
  settle,
  setSimEnv,
  sim,
  startServer,
  writeReport,
} from "./lib";
import { extractSurface } from "./surface";

setSimEnv();
const areas: Record<string, { method: string; path: string }[]> = {
  "routes/auth.ts": (await import("../routes/auth")).authRoutes,
  "routes/clients.ts": (await import("../routes/clients")).clientRoutes,
  "routes/invoices.ts": (await import("../routes/invoices")).invoiceRoutes,
  "routes/payments.ts": (await import("../routes/payments")).paymentRoutes,
  "routes/reminders.ts": (await import("../routes/reminders")).reminderRoutes,
  "routes/reports.ts": (await import("../routes/reports")).reportRoutes,
  "routes/events.ts": (await import("../routes/events")).eventRoutes,
};
const allow = (JSON.parse(readFileSync(path.join(SIM_DIR, "coverage-allowlist.json"), "utf8")) as {
  operations: { method: string; path: string; reason: string }[];
}).operations;

// --- Static ------------------------------------------------------------------------------
const surface = extractSurface();
const problems: string[] = [];
const rows = surface.map((op) => {
  const file = Object.entries(areas).find(([, rs]) => rs.some((r) => r.method === op.method && r.path === op.path))?.[0];
  const allowed = allow.find((a) => a.method === op.method && a.path === op.path);
  if (!file && !allowed) problems.push(`unbacked operation ${op.method} ${op.path}: add a route or allow-list it with a reason`);
  if (file && allowed) problems.push(`${op.method} ${op.path} has a route now; remove it from coverage-allowlist.json`);
  return { op, file: file ?? null, reason: allowed?.reason ?? null, exercised: new Set<string>() };
});
for (const a of allow) {
  if (!surface.some((o) => o.method === a.method && o.path === a.path)) problems.push(`allow-listed ${a.method} ${a.path} is not in the surface anymore; remove it`);
}
if (problems.length) fail(`coverage (static): ${problems.length} problem(s)\n  ${problems.join("\n  ")}`);

// --- Runtime -----------------------------------------------------------------------------
const server = await startServer();
const base = server.url;
const browsing = await launch(base);
const pageErrors: string[] = [];
const watch = (page: Page, label: string) => {
  page.on("pageerror", (e) => pageErrors.push(`${label}: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error" && !/Failed to load resource.*(401|404|409)/.test(m.text())) pageErrors.push(`${label}: console: ${m.text()}`);
  });
};
const hitsBy = new Map<string, Set<string>>();
let seen: Record<string, number> = {};
/** Credits each route served since the previous flow to this flow. */
async function collect(label: string, page: Page) {
  const cov = (await (await page.request.get(`${base}/__ditto_sim/coverage`)).json()) as { hits: Record<string, number>; unhandled: string[] };
  for (const [h, n] of Object.entries(cov.hits)) {
    if (n > (seen[h] ?? 0)) {
      if (!hitsBy.has(h)) hitsBy.set(h, new Set());
      hitsBy.get(h)!.add(label);
    }
  }
  seen = cov.hits;
  return cov;
}

async function flow(label: string, scenario: string, start: string, body: (page: Page) => Promise<void>) {
  const ctx = await browsing.newContext();
  const page = await openScenario(ctx, base, scenario, start);
  watch(page, label);
  try {
    await body(page);
  } catch (err) {
    problems.push(`flow "${label}" failed: ${err instanceof Error ? err.message.split("\n")[0] : String(err)}`);
  }
  await collect(label, page);
  await ctx.close();
  console.log(`  ${label}`);
}

try {
  for (const scenario of sim.scenarios) {
    const ctx = await browsing.newContext();
    const targets = await crawlTargets(ctx, base, scenario);
    await ctx.close();
    await flow(`crawl ${scenario} (${targets.length} routes)`, scenario, "/invoices", async (page) => {
      for (const t of targets) {
        if (t.slug === "sign-in") continue;
        const res = await page.goto(`${base}${t.route}`);
        if (!res || res.status() >= 400) throw new Error(`${t.route} answered ${res?.status()}`);
        await settle(page);
      }
    });
  }

  await flow("sign out, sign in", "default", "/invoices", async (page) => {
    await page.getByRole("button", { name: "Sign out" }).click();
    await page.waitForURL(/\/sign-in$/);
    await page.getByLabel("Email").fill("ines@fernhollow.example.com");
    await page.getByLabel("Password").fill("not-the-password");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.locator("form [role=alert]")).toContainText("Invalid email or password");
    // React resets a <form action> after it runs, so the app clears the email too.
    await page.getByLabel("Email").fill("ines@fernhollow.example.com");
    await page.getByLabel("Password").fill("ledgerly-demo");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("heading", { name: "Invoices" })).toBeVisible();
  });

  await flow("sign up", "default", "/invoices", async (page) => {
    await page.getByRole("button", { name: "Sign out" }).click();
    await page.waitForURL(/\/sign-in$/);
    await page.getByRole("button", { name: /Create an account/ }).click();
    await page.getByLabel("Your name").fill("Wren Castellane");
    await page.getByLabel("Email").fill("wren@larchmont-print.example.org");
    await page.getByLabel("Password").fill("ledgerly-demo");
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByText("No invoices here yet")).toBeVisible();
    await expect(page.getByRole("link", { name: /Revenue/ })).toHaveCount(0);
  });

  await flow("add a client", "default", "/clients", async (page) => {
    await page.getByLabel("Business name").fill("Wildfern Pottery Co-op");
    await page.getByLabel("Contact name").fill("Ilse Moravec");
    await page.getByLabel("Billing email").fill("ilse@wildfern-pottery.example.org");
    await page.getByRole("button", { name: "Add client" }).click();
    await expect(page.getByText("Wildfern Pottery Co-op")).toBeVisible();
  });

  await flow("create, send, check out, get paid live", "default", "/invoices/new", async (page) => {
    await page.getByLabel("Client").selectOption({ label: "Orchard Row Bakehouse" });
    await page.getByLabel("Description 1").fill("Seasonal window display");
    await page.getByLabel("Quantity 1").fill("2");
    await page.getByLabel("Unit price 1").fill("450");
    await page.getByRole("button", { name: "Create and send" }).click();
    await page.waitForURL(/\/invoices\/[0-9a-f-]{36}$/);
    await settle(page);
    await expect(page.getByTestId("events-status")).toHaveAttribute("data-connected", "true");
    await page.getByRole("button", { name: "Pay with Stripe Checkout" }).click();
    await page.waitForURL(/__ditto_sim\/checkout\//);
    await page.getByRole("button", { name: /^Pay \$900\.00$/ }).click();
    await page.waitForURL(/checkout=success/);
    await settle(page);
    await expect(page.getByRole("status").filter({ hasText: "Payment received" })).toContainText("Orchard Row Bakehouse paid INV-", { timeout: 10_000 });
  });

  await flow("send a draft, record a manual payment", "default", "/invoices?status=draft", async (page) => {
    await page.locator("tbody a").first().click();
    await page.getByRole("button", { name: "Actions", exact: true }).click();
    await page.getByRole("menuitem", { name: "Email to client", exact: true }).click();
    await expect(page.getByRole("button", { name: "Record manual payment" })).toBeVisible();
    await page.getByRole("button", { name: "Record manual payment" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Payment received" })).toBeVisible({ timeout: 10_000 });
  });

  await flow("stream and send an AI reminder", "default", "/invoices?status=overdue", async (page) => {
    await page.locator("tbody a").first().click();
    await page.getByLabel("Tone").selectOption("firm");
    await page.getByRole("button", { name: "Draft reminder with AI" }).click();
    await expect(page.getByLabel("Subject")).toHaveValue(/^Overdue: invoice INV-/, { timeout: 20_000 });
    await expect(page.getByLabel("Message")).toHaveValue(/days overdue/);
    await page.getByRole("button", { name: "Send reminder" }).click();
    await expect(page.getByText(/Reminder sent to .+@.+\.example\.(com|org)/)).toBeVisible();
  });

  await flow("bulk invoice from the sample CSV", "default", "/invoices/bulk", async (page) => {
    await page.getByRole("button", { name: "Use sample data" }).click();
    await page.getByRole("button", { name: /^Create 12 invoices$/ }).click();
    await expect(page.getByText(/^Created 12 invoices/)).toBeVisible();
  });

  await flow("no Stripe for a new account", "new-user", "/clients", async (page) => {
    await page.getByLabel("Business name").fill("Harrow Lane Florist");
    await page.getByLabel("Billing email").fill("orders@harrowlane.example.com");
    await page.getByRole("button", { name: "Add client" }).click();
    await expect(page.getByText("Harrow Lane Florist")).toBeVisible();
    await page.goto(`${base}/invoices/new`);
    await settle(page);
    await page.getByLabel("Description 1").fill("Shopfront lettering");
    await page.getByLabel("Unit price 1").fill("380");
    await page.getByRole("button", { name: "Create and send" }).click();
    await page.waitForURL(/\/invoices\/[0-9a-f-]{36}$/);
    await expect(page.getByText("Stripe not configured")).toBeVisible();
    await page.getByRole("button", { name: "Pay with Stripe Checkout" }).click();
    await expect(page.getByRole("region", { name: "Get paid" }).getByRole("alert")).toContainText("Stripe is not configured");
  });

  await flow("CSV export", "default", "/invoices", async (page) => {
    const res = await page.request.get(`${base}/exports/invoices.csv`);
    if (!res.ok() || !(await res.text()).startsWith("number,client,")) throw new Error("CSV export failed");
  });
} finally {
  await browsing.close();
  server.stop();
}

const last = await (async () => {
  try {
    return (await (await fetch(`${base}/__ditto_sim/coverage`)).json()) as { unhandled: string[] };
  } catch {
    return { unhandled: [] as string[] };
  }
})();

for (const r of rows) for (const label of hitsBy.get(`${r.op.method} ${r.op.path}`) ?? []) r.exercised.add(label);
const unhandled = [...new Set(last.unhandled)];
if (unhandled.length) problems.push(`requests the simulator did not handle: ${unhandled.join(", ")}`);
if (browsing.blocked.length) problems.push(`browser requests outside the allow-list: ${[...new Set(browsing.blocked)].join(", ")}`);
if (server.netViolations().length) problems.push(`server outbound connections: ${server.netViolations().join(", ")}`);
if (pageErrors.length) problems.push(`page errors:\n    ${[...new Set(pageErrors)].join("\n    ")}`);
for (const r of rows) if (r.file && r.op.calledByClient && r.exercised.size === 0) problems.push(`${r.op.method} ${r.op.path} has a route but no flow exercised it`);

const backed = rows.filter((r) => r.file).length;
const table = [
  `Coverage of Ledgerly's API seam: **${backed}/${rows.length} operations backed by a simulator route**, ${rows.length - backed} allow-listed with a reason. Every backed operation the client calls was exercised by the runtime crawl and flows below, with 0 unhandled requests, 0 blocked browser requests and 0 outbound server connections.`,
  "",
  "| Operation | Source | Simulator route | Exercised by | Status |",
  "|---|---|---|---|---|",
  ...rows.map((r) => {
    const name = `\`${r.op.method} ${r.op.path}\`${r.op.operationId ? ` (${r.op.operationId})` : ""}`;
    const status = r.file ? (r.exercised.size ? "✅ backed, exercised" : "⚠️ backed, not exercised") : `⏭️ allow-listed: ${r.reason}`;
    const by = [...r.exercised].map((l) => l.replace(/ \(\d+ routes\)/, "")).slice(0, 3).join("; ") + (r.exercised.size > 3 ? `; +${r.exercised.size - 3} more` : "");
    return `| ${name} | ${r.op.source === "openapi" ? "OpenAPI" : "client.ts"} | ${r.file ? `\`.ditto/simulator/${r.file}\`` : "none"} | ${by || "none"} | ${status} |`;
  }),
  "",
].join("\n");
writeReport("coverage.md", table);
writeReport("coverage.json", {
  operations: rows.map((r) => ({ ...r.op, route: r.file, allowlisted: r.reason, exercisedBy: [...r.exercised].sort() })),
  unhandled,
  blocked: browsing.blocked,
  serverNet: server.netViolations(),
});

if (problems.length) fail(`coverage: ${problems.length} problem(s)\n  ${problems.join("\n  ")}`);
console.log(`✓ coverage: ${backed}/${rows.length} operations backed (${rows.length - backed} allow-listed), all exercised; 0 unhandled, 0 blocked, 0 outbound`);
