// POST /api/posts/:id/lang { lang: 'id' | 'en' }
// Shows the post's headline and caption in the other language. When the AI already wrote that language (it
// writes both), the two simply swap, edits included. Otherwise the AI writes it now from the source and the
// picture: casual Indonesian or catchy English.
import { applyCopy, langName, postLang, swapLang } from '../../../../shared/copy/lang'
import { newSeed } from '../../../../shared/random'

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id') ?? ''
  const body = (await readBody<{ lang?: string } | null>(event)) ?? {}
  if (body.lang !== 'id' && body.lang !== 'en') throw createError({ statusCode: 400, message: 'Pilih bahasa: id atau en.' })
  const lang = body.lang
  const post = postOr404(await getPost(id))
  if (postLang(post) === lang) return post
  if (post.alt?.lang === lang) return updatePost(id, swapLang)

  const { copy } = await recopy(post, 'ai', newSeed(), lang)
  if (copy.lang !== lang) throw createError({ statusCode: 502, message: `AI tidak memberi versi bahasa ${langName(lang)}. Coba sekali lagi.` })
  // copy the AI wrote before may carry the user's edits: it stays as the other language
  return updatePost(id, p => applyCopy(p, copy, p.copyMode === 'ai'))
})
