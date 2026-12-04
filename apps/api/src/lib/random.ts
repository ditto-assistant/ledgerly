import { randomInt } from "node:crypto";

/** A source of random integers in [0, max). */
export type Rng = (max: number) => number;

/** mulberry32: a tiny, fast, seedable PRNG. Same seed, same sequence. */
export function seededRng(seed: number | string): Rng {
  let a = typeof seed === "number" ? seed >>> 0 : hashString(seed);
  return (max: number) => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    const r = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    return Math.floor(r * max);
  };
}

export const cryptoRng: Rng = (max) => randomInt(max);

function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// Crockford base32 without I, L, O, U: readable over the phone.
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** INV-YYMM-XXXX, e.g. INV-2612-K7Q3. */
export function invoiceNumber(rng: Rng, issued: Date): string {
  const yy = String(issued.getUTCFullYear() % 100).padStart(2, "0");
  const mm = String(issued.getUTCMonth() + 1).padStart(2, "0");
  let suffix = "";
  for (let i = 0; i < 4; i++) suffix += ALPHABET[rng(ALPHABET.length)];
  return `INV-${yy}${mm}-${suffix}`;
}

export const AVATAR_COLORS = [
  "#0F766E",
  "#1D4ED8",
  "#7C3AED",
  "#BE185D",
  "#B45309",
  "#15803D",
  "#0369A1",
  "#9333EA",
  "#C2410C",
  "#4D7C0F",
] as const;

export function pick<T>(rng: Rng, items: readonly T[]): T {
  const item = items[rng(items.length)];
  if (item === undefined) throw new Error("pick from empty list");
  return item;
}
