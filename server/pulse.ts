/**
 * How much a story is being discussed, 1 (quiet) to 5 (everywhere).
 * Each place it was found counts for one; a lot of items adds up to two more.
 */
export function pulseLevel(places: number, items: number): number {
  return Math.max(1, Math.min(5, places + (items >= 8 ? 2 : items >= 4 ? 1 : 0)))
}
