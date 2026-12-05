// PUT /api/brand: save the brand settings (page name, address, palette, hashtags, templates...).
// The logo picture is changed through /api/brand/logo; here only its mode/text.
import { normalizeBrand } from '../../../shared/brand'
import type { Brand } from '../../../shared/types'

export default defineEventHandler(async (event) => {
  const body = await readBody<Partial<Brand> | null>(event)
  if (!body || typeof body !== 'object') throw createError({ statusCode: 400, message: 'Data pengaturan kosong.' })
  const cur = await readBrand()
  const next = normalizeBrand({
    ...cur,
    ...body,
    logo: {
      mode: body.logo?.mode === 'image' && cur.logo.mediaId ? 'image' : 'text',
      text: body.logo?.text ?? cur.logo.text,
      mediaId: cur.logo.mediaId,
    },
    credit: { ...cur.credit, ...(body.credit ?? {}) },
    templates: { ...cur.templates, ...(body.templates ?? {}) },
    // a model per service; an empty value means "back to the default"
    aiModels: body.aiModels && typeof body.aiModels === 'object' ? body.aiModels : cur.aiModels,
  })
  return writeBrand(next)
})
