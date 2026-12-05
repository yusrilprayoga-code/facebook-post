// POST /api/posts/:id/copy { mode: 'offline' | 'ai', part?: 'all' | 'headlines' | 'caption', seed? }
// New headline options and/or caption for the post.
import { rewriteCaption } from '../../../../shared/copy'
import { newSeed } from '../../../../shared/random'

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id') ?? ''
  const body = (await readBody<{ mode?: string; part?: string; seed?: number } | null>(event)) ?? {}
  const post = postOr404(await getPost(id))
  const mode = body.mode === 'ai' ? 'ai' : 'offline'
  const part = body.part === 'caption' || body.part === 'headlines' ? body.part : 'all'
  const seed = typeof body.seed === 'number' && Number.isFinite(body.seed) ? body.seed : newSeed()

  if (mode === 'offline' && !post.source.ocr?.trim() && !post.source.text?.trim()) {
    throw createError({ statusCode: 400, message: 'Belum ada teks sumber. Isi "Teks sumber" dulu, atau pakai AI (bisa membaca gambar).' })
  }
  if (mode === 'offline' && part === 'caption') {
    const { caption, hashtags } = rewriteCaption(post.source, await readBrand(), seed)
    return updatePost(id, p => ({ ...p, caption, hashtags }))
  }

  const { copy } = await recopy(post, mode, seed)
  return updatePost(id, (p) => {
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
