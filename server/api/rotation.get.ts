// GET /api/rotation: recent template use and what the rotation would pick for the next posts.
import { enabledTemplates, simulateRotation } from '../../shared/rotation'
import { TEMPLATES } from '../../shared/templates'

export default defineEventHandler(async () => {
  const [posts, brand] = await Promise.all([readPosts(), readBrand()])
  const history = posts.map(p => ({ templateId: p.templateId, knobs: p.knobs }))
  const recent = posts.slice(0, 30)
  return {
    total: posts.length,
    enabled: enabledTemplates(brand).map(t => t.id),
    counts: Object.fromEntries(TEMPLATES.map(t => [t.id, recent.filter(p => p.templateId === t.id).length])),
    recent: posts.slice(0, 16).map(p => ({ id: p.id, templateId: p.templateId, accent: p.knobs.accent, status: p.status, createdAt: p.createdAt })),
    preview: simulateRotation(history, brand, 12, 1 + posts.length).map(p => ({ templateId: p.templateId, accent: p.knobs.accent })),
  }
})
