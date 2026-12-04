export function formatCents(cents: number, currency = "USD"): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(cents / 100);
}

export function lineTotal(items: readonly { quantity: number; unitPriceCents: number }[]): number {
  return items.reduce((sum, i) => sum + i.quantity * i.unitPriceCents, 0);
}
