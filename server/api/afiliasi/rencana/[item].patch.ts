// PATCH /api/afiliasi/rencana/:item { day?, posted?, link?, results? }: move a video to another day, mark it posted
// (or not), give its TikTok link, or type in what it did (views … commission; an empty field is unknown, and
// results: null forgets them all).
import { cleanValue, mergeResults } from '../../../../shared/affiliate/import'
import { RESULT_FIELDS } from '../../../../shared/affiliate/types'
import type { AffiliateState, ResultField } from '../../../../shared/affiliate/types'

interface Body {
  day?: string
  posted?: boolean
  link?: string
  results?: Partial<Record<ResultField, number | string | null>> | null
}

export default defineEventHandler(async (event): Promise<AffiliateState> => {
  const itemId = getRouterParam(event, 'item') ?? ''
  const body = (await readBody<Body | null>(event)) ?? {}
  await withAffiliateLock(async () => {
    const data = await readAffiliate()
    const item = data.plan.find(i => i.id === itemId)
    if (!item) throw createError({ statusCode: 404, message: 'Video ini tidak ada di rencana.' })
    if (typeof body.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.day)) item.day = body.day
    if (typeof body.posted === 'boolean') item.postedAt = body.posted ? (item.postedAt || new Date().toISOString()) : ''
    if (typeof body.link === 'string') {
      const link = cleanVideoLink(body.link)
      if (body.link.trim() && !link) throw createError({ statusCode: 400, message: 'Tautannya harus tautan video TikTok (https://www.tiktok.com/@akun/video/…).' })
      item.link = link
    }
    if (body.results === null) item.results = null
    else if (body.results && typeof body.results === 'object') {
      const values: Partial<Record<ResultField, number | null>> = {}
      for (const f of RESULT_FIELDS) if (f in body.results) values[f] = cleanValue(f, body.results[f])
      const merged = mergeResults(item.results, values, 'manual', new Date().toISOString())
      item.results = RESULT_FIELDS.some(f => merged[f] !== null) ? merged : null
    }
    await writeAffiliate(data)
  })
  return affiliateState()
})
