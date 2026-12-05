import { describe, expect, it } from 'vitest'
import { defaultBrand } from '../shared/brand'
import { knobDistance, simulateRotation } from '../shared/rotation'
import { TEMPLATES } from '../shared/templates'

describe('template rotation', () => {
  const brand = defaultBrand()

  it('never repeats one of the last two templates', () => {
    const plans = simulateRotation([], brand, 300, 11)
    for (let i = 2; i < plans.length; i++) {
      expect(plans[i]!.templateId).not.toBe(plans[i - 1]!.templateId)
      expect(plans[i]!.templateId).not.toBe(plans[i - 2]!.templateId)
    }
  })

  it('uses every enabled template, heavier ones more often', () => {
    const plans = simulateRotation([], brand, 700, 3)
    const count: Record<string, number> = {}
    for (const p of plans) count[p.templateId] = (count[p.templateId] ?? 0) + 1
    console.log('rotation counts over 700 posts', count)
    for (const t of TEMPLATES) expect(count[t.id] ?? 0).toBeGreaterThan(30)
    expect(count.klasik!).toBeGreaterThan(count.bingkai!)
  })

  it('varies the knobs when a template comes back', () => {
    const plans = simulateRotation([], brand, 200, 5)
    const byTemplate: Record<string, typeof plans> = {}
    for (const p of plans) (byTemplate[p.templateId] ??= []).push(p)
    for (const list of Object.values(byTemplate)) {
      for (let i = 1; i < list.length; i++) expect(knobDistance(list[i]!.knobs, list[i - 1]!.knobs)).toBeGreaterThan(0.2)
    }
  })

  it('respects disabled templates', () => {
    const b = defaultBrand()
    for (const t of TEMPLATES) if (t.id !== 'klasik' && t.id !== 'malam') b.templates[t.id]!.enabled = false
    const ids = new Set(simulateRotation([], b, 50, 9).map(p => p.templateId))
    expect([...ids].sort()).toEqual(['klasik', 'malam'])
  })
})
