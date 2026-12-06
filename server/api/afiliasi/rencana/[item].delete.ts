// DELETE /api/afiliasi/rencana/:item: take a video out of the plan. Its script and footage stay in the post's
// video plan (Video menu).
import type { AffiliateState } from '../../../../shared/affiliate/types'

export default defineEventHandler(async (event): Promise<AffiliateState> => {
  const itemId = getRouterParam(event, 'item') ?? ''
  await withAffiliateLock(async () => {
    const data = await readAffiliate()
    if (!data.plan.some(i => i.id === itemId)) throw createError({ statusCode: 404, message: 'Video ini tidak ada di rencana.' })
    await writeAffiliate({ ...data, plan: data.plan.filter(i => i.id !== itemId) })
  })
  return affiliateState()
})
