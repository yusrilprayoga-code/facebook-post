// POST /api/afiliasi/rencana { count?, start? }: plan the week. Pairs posts (and sky events) with products from
// the shelf, then puts each product, with an offline filming script led by its search keyword, into the post's
// video plan. Posts already planned, or with footage or a cart video, are left alone. Products that sold, or whose
// viewers click, come first (the results so far, see stats.ts).
import { isoDay, planWeek } from '../../../shared/affiliate/planner'
import { productBonus } from '../../../shared/affiliate/stats'
import type { AffiliateState, ShelfProduct } from '../../../shared/affiliate/types'

export default defineEventHandler(async (event): Promise<AffiliateState> => {
  const body = (await readBody<{ count?: number; start?: string } | null>(event)) ?? {}
  const count = Math.min(14, Math.max(1, Math.round(Number(body.count) || 7)))
  const start = /^\d{4}-\d{2}-\d{2}$/.test(String(body.start)) ? String(body.start) : isoDay(new Date())
  await withAffiliateLock(async () => {
    const data = await readAffiliate()
    if (!data.shelf.length) throw createError({ statusCode: 400, message: 'Isi etalase dulu: produk yang kamu punya atau sampelnya.' })
    const { cands } = await plannerCandidates(data.plan)
    const picks = planWeek(cands, data.shelf, { count, start, bonus: productBonus(data.plan) })
    if (!picks.length) {
      throw createError({ statusCode: 400, message: 'Belum ada post yang cocok dengan produk di etalase. Tambahkan produk yang sesuai topik post-mu (lihat Saran dari kontenmu), atau isi topiknya di tiap produk.' })
    }
    const now = new Date().toISOString()
    for (const pick of picks) {
      const product = data.shelf.find(p => p.id === pick.productId) as ShelfProduct
      await withVideoLock(async () => {
        const { doc } = await loadVideo(pick.postId)
        await writeVideo(attachShelfProduct(doc, shelfIdea(product, pick.format), pick.keyword))
      })
      data.plan.push({ ...pick, id: affiliateId(), createdAt: now })
    }
    await writeAffiliate(data)
  })
  return affiliateState()
})
