/**
 * Client-side randomness. Uses Math.random on purpose: a simulator must seed
 * it for deterministic recordings.
 */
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

export function randomAvatarColor(random: () => number = Math.random): string {
  return AVATAR_COLORS[Math.floor(random() * AVATAR_COLORS.length)] ?? AVATAR_COLORS[0];
}
