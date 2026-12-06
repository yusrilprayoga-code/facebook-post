// POST /api/video/:id/plan { mode: 'ai' | 'offline' }: a new plan for the fact video: scenes, product ideas for the
// cart video, TikTok caption. The look, the filming script, the footage and the finished videos stay.
import { providerLabel } from '../../../../shared/ai'
import { momentById, momentPlan } from '../../../../shared/video/moments'
import { offlinePlan } from '../../../../shared/video/plan'
import type { VideoDoc } from '../../../../shared/video/types'

export default defineEventHandler(async (event): Promise<VideoDoc> => {
  const id = getRouterParam(event, 'id') ?? ''
  const body = (await readBody<{ mode?: string } | null>(event)) ?? {}
  const { post, brand, moment } = await loadVideo(id)
  let fields = moment ? momentPlan(moment, brand) : offlinePlan(post, brand)
  if (body.mode === 'ai') {
    const cfg = aiConfig()
    const plan = planAi(brand, cfg)
    if (!plan) throw createError({ statusCode: 400, message: aiSetupHint(brand.aiProvider) })
    // a sky event has no photo to show the AI: its facts are in the stand-in post's text
    const buf = !momentById(post.id) && post.photo ? await readMedia(post.photo.mediaId) : null
    const img = buf ? await decodeImage(buf) : null
    try {
      const w = await withFallback(plan, brand, cfg, p => aiVideoPlan(post, brand, img, p))
      const by = `${providerLabel(w.plan.provider)} (${w.plan.model})`
      const note = w.firstError
        ? `${providerLabel(plan.provider)} (${plan.model}) gagal: ${w.firstError}. Naskah ditulis oleh cadangannya, ${by}.`
        : `Naskah dan ide produk ditulis oleh ${by}.`
      fields = { ...w.value, notes: [note, ...w.value.notes] }
    } catch (err) {
      throw createError({ statusCode: 502, message: `${providerLabel(plan.provider)} gagal: ${aiErrorText(err)}` })
    }
  }
  return withVideoLock(async () => {
    const { doc } = await loadVideo(id)
    // a product from the creator's shelf (Afiliasi menu) stays first and chosen
    const shelf = doc.chosen >= 0 ? doc.ideas[doc.chosen] : undefined
    if (shelf?.fromShelf) {
      const ideas = [shelf, ...fields.ideas.filter(i => i.product !== shelf.product)].slice(0, 5)
      return writeVideo({ ...doc, ...fields, ideas, chosen: 0, product: doc.product })
    }
    const idea = fields.chosen >= 0 ? fields.ideas[fields.chosen] : undefined
    // an edited product name stays when the same kind of product comes back
    const same = !!idea && doc.chosen >= 0 && doc.ideas[doc.chosen]?.product === idea.product && !!doc.product.name
    const name = idea ? (same ? doc.product.name : idea.product) : ''
    return writeVideo({ ...doc, ...fields, product: { name } })
  })
})
