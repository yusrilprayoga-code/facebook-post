// POST /api/posts/:id/translate { title, description, lang: 'id' | 'en' }
// A title and description pasted from another page, in any language, translated by the AI into the post's copy:
// five headline options (the first one closest to the original title) and the caption, written in both
// languages with `lang` shown, so the ID/EN switch keeps working. Facts stay as they are; the words read as if
// written here (casual Indonesian, natural English). The pasted text also becomes the post's source text when
// the post had none.
import { providerLabel } from '../../../../shared/ai'
import type { PostDoc } from '../../../../shared/types'
import { applyCopy } from '../../../../shared/copy/lang'

const MAX_TITLE = 600
const MAX_DESCRIPTION = 6000

export default defineEventHandler(async (event): Promise<{ post: PostDoc; from: string; by: string }> => {
  const id = getRouterParam(event, 'id') ?? ''
  const body = (await readBody<{ title?: unknown; description?: unknown; lang?: unknown } | null>(event)) ?? {}
  const title = typeof body.title === 'string' ? body.title.trim() : ''
  const description = typeof body.description === 'string' ? body.description.trim() : ''
  if (!title && !description) throw createError({ statusCode: 400, message: 'Tempel judul atau deskripsinya dulu.' })
  if (title.length > MAX_TITLE || description.length > MAX_DESCRIPTION) {
    throw createError({ statusCode: 400, message: 'Teksnya terlalu panjang: judul paling banyak 600 huruf, deskripsi 6.000 huruf.' })
  }
  const lang = body.lang === 'en' ? 'en' : 'id'
  postOr404(await getPost(id))

  const brand = await readBrand()
  const cfg = aiConfig()
  const plan = planAi(brand, cfg)
  if (!plan) throw createError({ statusCode: 400, message: aiSetupHint(brand.aiProvider) })
  const done = await withFallback(plan, brand, cfg, p => aiTranslate({ title, description }, brand, p, lang)).catch((err: unknown) => {
    throw createError({ statusCode: 502, message: `${providerLabel(plan.provider)} gagal menerjemahkan: ${aiErrorText(err)}` })
  })
  const { copy, from } = done.value
  const by = `${providerLabel(done.plan.provider)} (${done.plan.model})`
  const note = `Diterjemahkan${from ? ` dari bahasa ${from}` : ''} oleh ${by}${done.firstError ? ` (pilihan pertama gagal: ${done.firstError})` : ''}.`
  const pasted = [title, description].filter(Boolean).join('\n\n')

  const post = await updatePost(id, (p) => {
    const next = applyCopy(p, copy)
    return {
      ...next,
      translatedFrom: from || 'bahasa lain',
      source: p.source.text?.trim() ? p.source : { ...p.source, text: pasted },
      notes: [...p.notes.filter(n => !n.startsWith('Diterjemahkan')), note],
    }
  })
  return { post, from, by }
})
