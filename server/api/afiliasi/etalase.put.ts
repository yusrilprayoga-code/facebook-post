// PUT /api/afiliasi/etalase { shelf }: the creator's products, the whole list (new ones get an id).
import type { AffiliateState, ShelfProduct } from '../../../shared/affiliate/types'

export default defineEventHandler(async (event): Promise<AffiliateState> => {
  const body = (await readBody<{ shelf?: unknown } | null>(event)) ?? {}
  if (!Array.isArray(body.shelf)) throw createError({ statusCode: 400, message: 'Data etalase tidak valid.' })
  const list = body.shelf as Array<Partial<ShelfProduct>>
  await withAffiliateLock(async () => {
    const data = await readAffiliate()
    const seen = new Set<string>()
    const shelf: ShelfProduct[] = []
    for (const raw of list) {
      const p = normalizeShelfProduct(raw)
      if (!p) continue
      if (seen.has(p.id)) p.id = affiliateId()
      seen.add(p.id)
      shelf.push(p)
      if (shelf.length >= 60) break
    }
    await writeAffiliate({ ...data, shelf })
  })
  return affiliateState()
})
