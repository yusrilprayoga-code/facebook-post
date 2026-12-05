// Seeded randomness: the same seed always gives the same template knobs and the same copy,
// so a post can be re-rendered or "re-rolled" on purpose.

export type Rng = () => number

export function mulberry32(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** FNV-1a, for turning text into a seed. */
export function hashString(s: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

export function newSeed(): number {
  return Math.floor(Math.random() * 2 ** 31)
}

export function pick<T>(rng: Rng, items: readonly T[]): T {
  if (!items.length) throw new Error('pick() from an empty list')
  return items[Math.floor(rng() * items.length)] as T
}

export function chance(rng: Rng, p: number): boolean {
  return rng() < p
}

export function shuffle<T>(rng: Rng, items: readonly T[]): T[] {
  const out = items.slice()
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    const tmp = out[i] as T
    out[i] = out[j] as T
    out[j] = tmp
  }
  return out
}

export function weightedPick<T>(rng: Rng, items: readonly T[], weight: (item: T) => number): T {
  const weights = items.map(i => Math.max(0, weight(i)))
  const total = weights.reduce((a, b) => a + b, 0)
  if (total <= 0) return pick(rng, items)
  let r = rng() * total
  for (let i = 0; i < items.length; i++) {
    r -= weights[i] as number
    if (r <= 0) return items[i] as T
  }
  return items[items.length - 1] as T
}
