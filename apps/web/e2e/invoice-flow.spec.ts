import { expect, test, type Page } from "@playwright/test";

const DEMO = { email: "ines@fernhollow.example.com", password: "ledgerly-demo" };

async function signIn(page: Page) {
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(DEMO.email);
  await page.getByLabel("Password").fill(DEMO.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Invoices" })).toBeVisible();
}

test("create and send an invoice, then get paid with a live toast", async ({ page }) => {
  await signIn(page);

  await page.getByRole("link", { name: "New invoice" }).click();
  await page.getByLabel("Client").selectOption({ label: "Copperline Bakery" });
  await page.getByLabel("Description 1").fill("Seasonal window display");
  await page.getByLabel("Quantity 1").fill("2");
  await page.getByLabel("Unit price 1").fill("450");
  await expect(page.getByTestId("invoice-total")).toHaveText("$900.00");
  await page.getByRole("button", { name: "Create and send" }).click();

  await expect(page).toHaveURL(/\/invoices\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^INV-\d{4}-[0-9A-Z]{4}$/);
  const header = page.locator("main header");
  await expect(header.getByText("Sent", { exact: true })).toBeVisible();
  await expect(header.getByText("Due in 30 days")).toBeVisible();

  // No Stripe keys in this environment: the app must say so plainly.
  await expect(page.getByText("Stripe not configured")).toBeVisible();
  await page.getByRole("button", { name: "Pay with Stripe Checkout" }).click();
  await expect(page.getByRole("region", { name: "Get paid" }).getByRole("alert")).toContainText("Stripe is not configured");

  // Live "payment received" event over SSE.
  await expect(page.getByTestId("events-status")).toHaveAttribute("data-connected", "true");
  await page.getByRole("button", { name: "Record manual payment" }).click();
  const toast = page.getByRole("status").filter({ hasText: "Payment received" });
  await expect(toast).toContainText("Copperline Bakery paid INV-");
  await expect(toast).toContainText("$900.00");
  await expect(header.getByText("Paid", { exact: true }).first()).toBeVisible();
});

test("save a draft, then send it from the Actions menu", async ({ page }) => {
  await signIn(page);
  await page.getByRole("link", { name: "New invoice" }).click();
  await page.getByLabel("Client").selectOption({ label: "Bluefin Robotics" });
  await page.getByLabel("Description 1").fill("Trade show booth graphics");
  await page.getByLabel("Unit price 1").fill("1800");
  await page.getByRole("button", { name: "Save draft" }).click();

  const header = page.locator("main header");
  await expect(header.getByText("Draft", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Actions" }).click();
  await page.getByRole("menuitem", { name: "Email to client" }).click();
  await expect(header.getByText("Sent", { exact: true })).toBeVisible();
});

test("stream an AI reminder for an overdue invoice and send it", async ({ page }) => {
  await signIn(page);
  await page.getByRole("link", { name: "Overdue", exact: true }).click();
  await page.locator("tbody a").first().click();
  await expect(page.getByText(/Overdue by \d+ days?/).first()).toBeVisible();

  await page.getByLabel("Tone").selectOption("firm");
  await page.getByRole("button", { name: "Draft reminder with AI" }).click();
  await expect(page.getByLabel("Subject")).toHaveValue(/^Overdue: invoice INV-/);
  await expect(page.getByLabel("Message")).toHaveValue(/days overdue/);
  await page.getByRole("button", { name: "Send reminder" }).click();
  await expect(page.getByText(/Reminder sent to .+@.+\.example\.(com|org)/)).toBeVisible();
});

test("bulk-invoice 12 clients from the sample CSV", async ({ page }) => {
  await signIn(page);
  await page.getByRole("link", { name: "Bulk invoice" }).click();
  await page.getByRole("button", { name: "Use sample data" }).click();
  await expect(page.getByRole("table", { name: "Invoices to create" }).locator("tbody tr")).toHaveCount(12);
  await page.getByRole("button", { name: "Create 12 invoices" }).click();
  await expect(page.getByText("Created 12 invoices and 10 new clients")).toBeVisible();
});

test("revenue dashboard is visible to the beta account", async ({ page }) => {
  await signIn(page);
  await page.getByRole("link", { name: /Revenue/ }).click();
  await expect(page.getByRole("img", { name: "Invoiced and paid revenue by month" })).toBeVisible();
});
