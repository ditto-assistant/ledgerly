/**
 * Captures the interactive states a route crawl cannot reach, for review and
 * the PR grid: the streamed AI reminder (mid-stream and ready), the simulated
 * checkout, the live "payment received" toast, bulk invoicing, and the
 * sign-in error. Writes report/screenshots/flows/*.png.
 */
import { mkdirSync } from "node:fs";
import path from "node:path";
import { type Page, expect } from "@playwright/test";
import { REPORT, launch, openScenario, settle, startServer } from "./lib";

const server = await startServer();
const base = server.url;
const browsing = await launch(base);
const dir = path.join(REPORT, "screenshots", "flows");
mkdirSync(dir, { recursive: true });
const shot = (page: Page, name: string) => page.screenshot({ path: path.join(dir, `${name}.png`) });
const idOf = async (page: Page, key: string) =>
  ((await page.evaluate(() => window.__dittoSim!.state())) as { invoiceRefs: { key: string; id: string }[] }).invoiceRefs.find((r) => r.key === key)!.id;

try {
  {
    const ctx = await browsing.newContext();
    const page = await openScenario(ctx, base, "default", "/invoices");
    await page.goto(`${base}/invoices/${await idOf(page, "i13")}`);
    await settle(page);
    await page.getByRole("button", { name: "Draft reminder with AI" }).click();
    await expect(page.getByTestId("reminder-stream")).toContainText("follow up", { timeout: 10_000 });
    await shot(page, "reminder-streaming");
    await expect(page.getByLabel("Subject")).toHaveValue(/Quick reminder/, { timeout: 20_000 });
    await shot(page, "reminder-ready");
    await ctx.close();
  }
  {
    const ctx = await browsing.newContext();
    const page = await openScenario(ctx, base, "default", "/invoices");
    await page.goto(`${base}/invoices/${await idOf(page, "i16")}`);
    await settle(page);
    await page.getByRole("button", { name: "Pay with Stripe Checkout" }).click();
    await page.waitForURL(/__ditto_sim\/render\/stripe-checkout/);
    await shot(page, "checkout");
    await page.getByRole("button", { name: /^Pay / }).click();
    await page.waitForURL(/checkout=success/);
    await expect(page.getByRole("status").filter({ hasText: "Payment received" })).toBeVisible({ timeout: 10_000 });
    await page.waitForTimeout(600);
    await shot(page, "payment-toast");
    await ctx.close();
  }
  {
    const ctx = await browsing.newContext();
    const page = await openScenario(ctx, base, "default", "/invoices/bulk");
    await page.getByRole("button", { name: "Use sample data" }).click();
    await shot(page, "bulk-preview");
    await page.getByRole("button", { name: /^Create 12 invoices$/ }).click();
    await expect(page.getByText(/^Created 12 invoices/)).toBeVisible();
    await shot(page, "bulk-done");
    await ctx.close();
  }
  {
    const ctx = await browsing.newContext();
    const page = await openScenario(ctx, base, "default", "/invoices");
    await page.evaluate(() => window.__dittoSim!.emit("payments-live"));
    await page.waitForTimeout(4200);
    await shot(page, "payments-live");
    await ctx.close();
  }
  {
    const ctx = await browsing.newContext();
    const page = await openScenario(ctx, base, "default", "/invoices");
    await page.getByRole("button", { name: "Sign out" }).click();
    await page.waitForURL(/\/sign-in$/);
    await page.getByLabel("Email").fill("ines@fernhollow.example.com");
    await page.getByLabel("Password").fill("wrong-password");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.locator("form [role=alert]")).toBeVisible();
    await shot(page, "sign-in-error");
    await ctx.close();
  }
  console.log(`✓ flow screenshots in ${path.relative(process.cwd(), dir)}`);
} finally {
  await browsing.close();
  server.stop();
}
