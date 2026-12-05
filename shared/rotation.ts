// Template rotation. Rules:
//  1. never reuse one of the last N templates (N = 2, or fewer when only a few templates are on);
//  2. among the rest, weight = the template's weight × how long it has been unused;
//  3. knobs (accent, logo corner, panel size, tone, ...) are chosen to differ as much as possible from the
//     last few posts that used the same template, and the accent avoids the last two posts' accents.
// Everything is seeded, so "re-roll" gives a new but reproducible variant.
import { DEFAULT_PALETTE } from './brand'
import { mulberry32, pick, weightedPick } from './random'
import type { Rng } from './random'
import { TEMPLATES, getTemplate } from './templates'
import type { TemplateDef } from './templates'
import type { Brand, VariantKnobs } from './types'

export interface UsageRecord { templateId: string; knobs: VariantKnobs } // newest first

export function enabledTemplates(brand: Brand): TemplateDef[] {
  return TEMPLATES.filter((t) => {
    const s = brand.templates[t.id]
    return (s?.enabled ?? true) && (s?.weight ?? t.defaultWeight) > 0
  })
}

export function templateWeight(brand: Brand, t: TemplateDef): number {
  return brand.templates[t.id]?.weight ?? t.defaultWeight
}

export function pickTemplate(history: UsageRecord[], brand: Brand, rng: Rng): string {
  const pool = enabledTemplates(brand)
  if (!pool.length) return TEMPLATES[0]!.id
  if (pool.length === 1) return pool[0]!.id
  const cooldown = Math.min(2, pool.length - 1)
  const recent = new Set(history.slice(0, cooldown).map(h => h.templateId))
  const candidates = pool.filter(t => !recent.has(t.id))
  const since = (id: string) => {
    const i = history.findIndex(h => h.templateId === id)
    return i === -1 ? pool.length + 2 : i
  }
  return weightedPick(rng, candidates, t => templateWeight(brand, t) * (1 + since(t.id) / pool.length)).id
}

export function knobDistance(a: VariantKnobs, b: VariantKnobs): number {
  return (a.accent !== b.accent ? 1 : 0)
    + (a.logo !== b.logo ? 0.6 : 0)
    + (a.side !== b.side ? 0.6 : 0)
    + Math.abs(a.panel - b.panel) * 1.5
    + (a.tone !== b.tone ? 1 : 0)
    + (a.strip !== b.strip ? 0.4 : 0)
    + (a.highlight !== b.highlight ? 0.5 : 0)
}

export function makeKnobs(templateId: string, history: UsageRecord[], brand: Brand, rng: Rng): VariantKnobs {
  const t = getTemplate(templateId)
  const palette = brand.palette.length ? brand.palette : DEFAULT_PALETTE
  const sameRecent = history.filter(h => h.templateId === templateId).slice(0, 3).map(h => h.knobs)
  const recentAccents = new Set(history.slice(0, 2).map(h => h.knobs.accent))
  let best: VariantKnobs | null = null
  let bestScore = -Infinity
  for (let i = 0; i < 16; i++) {
    const k: VariantKnobs = {
      accent: pick(rng, palette),
      logo: pick(rng, t.space.logo),
      side: pick(rng, t.space.side),
      panel: Math.round(rng() * 100) / 100,
      tone: pick(rng, t.space.tone),
      strip: pick(rng, t.space.strip),
      highlight: pick(rng, t.space.highlight),
    }
    let score = sameRecent.length ? Math.min(...sameRecent.map(r => knobDistance(k, r))) : 1
    if (recentAccents.has(k.accent) && palette.length > 2) score -= 0.5
    score += rng() * 0.05
    if (score > bestScore) {
      best = k
      bestScore = score
    }
  }
  return best as VariantKnobs
}

export interface Plan { templateId: string; knobs: VariantKnobs; seed: number }

export function planNext(history: UsageRecord[], brand: Brand, seed: number): Plan {
  const rng = mulberry32(seed)
  const templateId = pickTemplate(history, brand, rng)
  return { templateId, knobs: makeKnobs(templateId, history, brand, rng), seed }
}

/** Keep the knobs the template supports and replace the others (when a template is chosen by hand). */
export function fitKnobs(templateId: string, knobs: VariantKnobs, seed: number): VariantKnobs {
  const t = getTemplate(templateId)
  const rng = mulberry32(seed ^ 0x5bd1e995)
  const keep = <T>(v: T, space: T[]): T => (space.includes(v) ? v : pick(rng, space))
  return {
    ...knobs,
    logo: keep(knobs.logo, t.space.logo),
    side: keep(knobs.side, t.space.side),
    tone: keep(knobs.tone, t.space.tone),
    strip: keep(knobs.strip, t.space.strip),
    highlight: keep(knobs.highlight, t.space.highlight),
  }
}

/** New knobs for a chosen template (the "Variasi lain" button). */
export function rerollKnobs(templateId: string, history: UsageRecord[], brand: Brand, seed: number): VariantKnobs {
  return makeKnobs(templateId, history, brand, mulberry32(seed ^ 0x9e3779b9))
}

/** What the next `n` posts would get, for the templates page. */
export function simulateRotation(history: UsageRecord[], brand: Brand, n: number, seed = 1): Plan[] {
  const h = history.slice()
  const out: Plan[] = []
  for (let i = 0; i < n; i++) {
    const p = planNext(h, brand, seed + i * 7919)
    out.push(p)
    h.unshift({ templateId: p.templateId, knobs: p.knobs })
  }
  return out
}
