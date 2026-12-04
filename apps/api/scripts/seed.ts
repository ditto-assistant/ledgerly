/**
 * Loads a small, realistic, entirely fictional dataset. Every person,
 * company and email address here is invented; emails use the reserved
 * example.com / example.org domains.
 *
 * Dates are relative to today so there are always overdue, due-soon and
 * recently paid invoices. Invoice numbers and colors come from a fixed seed.
 */
import { eq } from "drizzle-orm";
import { auth } from "../src/auth";
import { db, sql } from "../src/db/client";
import { clients, emailOutbox, invoiceItems, invoices, payments, user } from "../src/db/schema";
import { addDays, isoDate } from "../src/lib/dates";
import { lineTotal } from "../src/lib/money";
import { AVATAR_COLORS, invoiceNumber, pick, seededRng } from "../src/lib/random";

export const DEMO_USER = {
  name: "Ines Calloway",
  email: "ines@fernhollow.example.com",
  password: "ledgerly-demo",
} as const;

const CLIENTS = [
  { name: "Copperline Bakery", contactName: "Dana Whitlock", email: "accounts@copperline-bakery.example.org" },
  { name: "Harbor & Pine Architects", contactName: "Teo Marchetti", email: "billing@harborpine.example.com" },
  { name: "Quillfeather Books", contactName: "Priya Raman", email: "priya@quillfeather.example.org" },
  { name: "Northgate Climbing Gym", contactName: "Sam Okafor", email: "sam@northgate-climbing.example.com" },
  { name: "Bluefin Robotics", contactName: "Mei Halvorsen", email: "ap@bluefin-robotics.example.com" },
  { name: "Lantern Street Theatre", contactName: "Rosa Albright", email: "office@lanternstreet.example.org" },
  { name: "Meadowlark Veterinary", contactName: "Felix Haddad", email: "frontdesk@meadowlark-vet.example.com" },
  { name: "Saltmarsh Coffee Roasters", contactName: null, email: "hello@saltmarsh.example.org" },
] as const;

const WORK = [
  ["Brand identity refresh", 1, 420000],
  ["Website design, 3 templates", 1, 360000],
  ["Packaging illustrations", 6, 45000],
  ["Design retainer (monthly)", 1, 250000],
  ["Signage layout", 2, 80000],
  ["Social media kit", 1, 95000],
  ["Menu redesign", 1, 120000],
  ["Photography art direction (day)", 2, 110000],
  ["Annual report layout", 24, 8500],
  ["Logo variations", 3, 30000],
] as const;

type Status = "draft" | "sent" | "paid";
// [client index, issued N days ago, net terms in days, status, paid N days after issue]
const INVOICES: [number, number, number, Status, number?][] = [
  [0, 170, 30, "paid", 21],
  [1, 160, 30, "paid", 28],
  [2, 150, 14, "paid", 10],
  [3, 140, 30, "paid", 35],
  [4, 125, 30, "paid", 30],
  [1, 110, 30, "paid", 25],
  [5, 100, 30, "paid", 19],
  [0, 90, 30, "paid", 27],
  [6, 80, 14, "paid", 14],
  [2, 70, 30, "paid", 40],
  [4, 60, 30, "paid", 22],
  [7, 52, 30, "paid", 31],
  [3, 45, 30, "sent"], // overdue by about two weeks
  [5, 40, 30, "sent"], // overdue by about ten days
  [1, 34, 30, "paid", 30],
  [6, 33, 30, "sent"], // overdue by 3 days
  [0, 27, 30, "sent"], // due in 3 days
  [4, 20, 30, "sent"], // due in 10 days
  [2, 12, 30, "paid", 3],
  [7, 6, 14, "sent"],
  [3, 2, 30, "draft"],
  [6, 0, 30, "draft"],
];

export async function seed(now = new Date()) {
  const rng = seededRng(118);

  await db.delete(user).where(eq(user.email, DEMO_USER.email));
  const { user: owner } = await auth.api.signUpEmail({ body: { ...DEMO_USER } });

  const clientRows = await db
    .insert(clients)
    .values(
      CLIENTS.map((c, i) => ({
        ...c,
        ownerId: owner.id,
        avatarColor: pick(rng, AVATAR_COLORS),
        createdAt: addDays(now, -200 + i * 5),
      })),
    )
    .returning();

  for (const [clientIndex, issuedAgo, terms, status, paidAfter] of INVOICES) {
    const client = clientRows[clientIndex]!;
    const issued = addDays(now, -issuedAgo);
    const work = pick(rng, WORK);
    const items: { description: string; quantity: number; unitPriceCents: number }[] = [
      { description: work[0], quantity: work[1], unitPriceCents: work[2] },
    ];
    if (rng(3) === 0) items.push({ description: "Rush turnaround", quantity: 1, unitPriceCents: 35000 });
    const sentAt = status === "draft" ? null : addDays(issued, 0);
    const paidAt = status === "paid" ? addDays(issued, paidAfter ?? 0) : null;
    const [invoice] = await db
      .insert(invoices)
      .values({
        ownerId: owner.id,
        clientId: client.id,
        number: invoiceNumber(rng, issued),
        status,
        issueDate: isoDate(issued),
        dueDate: isoDate(addDays(issued, terms)),
        totalCents: lineTotal(items),
        notes: clientIndex === 1 ? "Net 30. Thank you for the continued partnership." : null,
        sentAt,
        paidAt,
        createdAt: issued,
      })
      .returning();
    await db.insert(invoiceItems).values(items.map((item, position) => ({ ...item, invoiceId: invoice!.id, position })));
    if (sentAt) {
      await db.insert(emailOutbox).values({
        ownerId: owner.id,
        invoiceId: invoice!.id,
        kind: "invoice",
        to: client.email,
        subject: `Invoice ${invoice!.number}`,
        body: `Invoice ${invoice!.number} is due on ${invoice!.dueDate}.`,
        createdAt: sentAt,
      });
    }
    if (paidAt) {
      await db.insert(payments).values({
        invoiceId: invoice!.id,
        amountCents: invoice!.totalCents,
        method: rng(2) === 0 ? "stripe" : "manual",
        receivedAt: paidAt,
      });
    }
  }

  return { owner, clients: clientRows.length, invoices: INVOICES.length };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const result = await seed();
  console.log(`[seed] ${result.owner.email}: ${result.clients} clients, ${result.invoices} invoices`);
  console.log(`[seed] sign in with ${DEMO_USER.email} / ${DEMO_USER.password}`);
  await sql.end();
}
