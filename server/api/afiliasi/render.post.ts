// POST /api/afiliasi/render { ids? }: queue the cart videos of the plan. Without ids: every video with footage and
// no render yet. Renders run one after another; GET /api/afiliasi shows each one's progress.
import type { AffiliateState } from '../../../shared/affiliate/types'

export default defineEventHandler(async (event): Promise<AffiliateState> => {
  const body = (await readBody<{ ids?: unknown } | null>(event)) ?? {}
  const want = Array.isArray(body.ids) && body.ids.length ? new Set(body.ids.map(String)) : null
  if (!findFfmpeg()) throw createError({ statusCode: 501, message: 'ffmpeg belum terpasang. Pasang dengan `winget install ffmpeg`, lalu jalankan ulang studio.' })
  const data = await readAffiliate()
  let queued = 0
  for (const item of data.plan) {
    if ((want && !want.has(item.id)) || item.postedAt) continue
    if (pendingVideoJobs(item.postId).some(j => j.kind === 'keranjang')) continue
    const doc = await loadVideo(item.postId).then(r => r.doc).catch(() => null)
    if (!doc?.cart.clips.length) continue
    if (!want && doc.cart.renders.length) continue
    queueCartRender(item.postId)
    queued++
  }
  if (!queued) throw createError({ statusCode: 400, message: 'Belum ada video yang bisa dirender: upload rekamannya dulu.' })
  return affiliateState()
})
