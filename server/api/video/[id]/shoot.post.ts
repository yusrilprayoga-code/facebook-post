// POST /api/video/:id/shoot { mode: 'offline' | 'ai', format?, question?, keyword? }: a new filming script for the
// cart video, for the chosen product. The fact cards are made from it when there are none yet.
import { providerLabel } from '../../../../shared/ai'
import { cardsFromShots, cartSeconds } from '../../../../shared/video/plan'
import { formatFor, offlineShoot } from '../../../../shared/video/shoot'
import { SHOOT_FORMATS } from '../../../../shared/video/types'
import type { ShootFormat, VideoDoc } from '../../../../shared/video/types'

export default defineEventHandler(async (event): Promise<VideoDoc> => {
  const id = getRouterParam(event, 'id') ?? ''
  const body = (await readBody<{ mode?: string; format?: string; question?: string; keyword?: string } | null>(event)) ?? {}
  const { post, brand, doc, moment } = await loadVideo(id)
  const idea = doc.chosen >= 0 ? doc.ideas[doc.chosen] : undefined
  if (!idea) throw createError({ statusCode: 400, message: 'Pilih produknya dulu di bagian Produk.' })
  if (doc.sensitive) throw createError({ statusCode: 400, message: 'Topik ini sensitif, jadi tidak dibuatkan video keranjang.' })
  const format: ShootFormat = SHOOT_FORMATS.some(f => f.id === body.format)
    ? (body.format as ShootFormat)
    : doc.shoot.shots.length ? doc.shoot.format : formatFor(idea)
  const question = typeof body.question === 'string' ? body.question.trim().slice(0, 200) : doc.shoot.question
  const keyword = typeof body.keyword === 'string' ? body.keyword.trim().slice(0, 60) : doc.shoot.keyword
  let shoot = offlineShoot(doc, { format, question, keyword })
  if (body.mode === 'ai') {
    const cfg = aiConfig()
    const plan = planAi(brand, cfg)
    if (!plan) throw createError({ statusCode: 400, message: aiSetupHint(brand.aiProvider) })
    const name = doc.product.name.trim() || idea.product
    const facts = (moment?.facts ?? post.source.text ?? '').slice(0, 1500)
    try {
      const w = await withFallback(plan, brand, cfg, p => aiShootPlan(doc, idea, { name, format, question, keyword, facts }, brand, p))
      shoot = w.value
    } catch (err) {
      throw createError({ statusCode: 502, message: `${providerLabel(plan.provider)} gagal: ${aiErrorText(err)}` })
    }
  }
  return withVideoLock(async () => {
    const { doc: cur } = await loadVideo(id)
    const cards = cur.cart.cards.length ? cur.cart.cards : cardsFromShots(shoot.shots, cartSeconds(cur.cart))
    return writeVideo({ ...cur, shoot, cart: { ...cur.cart, cards } })
  })
})
