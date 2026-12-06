// POST /api/posts/:id/copy { mode: 'offline' | 'ai', part?: 'all' | 'headlines' | 'caption', seed? }
// New headline options and/or caption for the post, in the language the post is showing.
import { rewriteCaption, sourceLang } from '../../../../shared/copy'
import { applyCopy, langName, postLang } from '../../../../shared/copy/lang'
import { newSeed } from '../../../../shared/random'
import type { PostDoc } from '../../../../shared/types'

/** Copy written anew is no longer a translation of the source. */
function withoutTranslation(p: PostDoc): PostDoc {
  const { translatedFrom: _, ...rest } = p
  return rest
}

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id') ?? ''
  const body = (await readBody<{ mode?: string; part?: string; seed?: number } | null>(event)) ?? {}
  const post = postOr404(await getPost(id))
  const mode = body.mode === 'ai' ? 'ai' : 'offline'
  const part = body.part === 'caption' || body.part === 'headlines' ? body.part : 'all'
  const seed = typeof body.seed === 'number' && Number.isFinite(body.seed) ? body.seed : newSeed()
  const lang = postLang(post)

  if (mode === 'offline') {
    if (!post.source.ocr?.trim() && !post.source.text?.trim()) {
      throw createError({ statusCode: 400, message: 'Belum ada teks sumber. Isi "Teks sumber" dulu, atau pakai AI (bisa membaca gambar).' })
    }
    // the offline writer keeps the source's language; it cannot translate
    const from = sourceLang(post.source)
    if (from !== lang) {
      throw createError({
        statusCode: 400,
        message: `Penulis offline hanya menulis dalam bahasa sumbernya (${langName(from)}). Untuk judul bahasa ${langName(lang)} yang lain, pakai tombol AI.`,
      })
    }
    if (part === 'caption') {
      const { caption, hashtags } = rewriteCaption(post.source, await readBrand(), seed)
      return updatePost(id, p => ({ ...withoutTranslation(p), caption, hashtags }))
    }
  }

  const { copy } = await recopy(post, mode, seed, lang)
  return updatePost(id, (cur) => {
    const p = withoutTranslation(cur)
    // everything (AI): both languages are new
    if (part === 'all' && mode === 'ai') return applyCopy(p, copy)
    const next = { ...p, copyMode: copy.mode }
    if (part !== 'caption' && copy.headlines.length) {
      next.headlineOptions = copy.headlines
      next.headline = copy.headlines[0] as string
      next.category = copy.category
      next.label = copy.label
    }
    if (part !== 'headlines') {
      next.caption = copy.caption
      next.hashtags = copy.hashtags
    }
    return next
  })
})
