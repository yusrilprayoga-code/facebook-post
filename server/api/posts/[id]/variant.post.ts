// POST /api/posts/:id/variant
//   { mode: 'next' }                       -> the next template by rotation (never the current one or the last post's)
//   { mode: 'knobs' }                      -> same template, another variation (accent, panel size, logo corner...)
//   { mode: 'template', templateId: 'x' } -> a template chosen by hand (keeps the accent and what fits)
import { fitKnobs, planNext, rerollKnobs } from '../../../../shared/rotation'
import { newSeed } from '../../../../shared/random'
import { TEMPLATES } from '../../../../shared/templates'
import type { PostDoc } from '../../../../shared/types'

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id') ?? ''
  const body = (await readBody<{ mode?: string; templateId?: string } | null>(event)) ?? {}
  const brand = await readBrand()
  return withPostsLock(async () => {
    const posts = await readPosts()
    const i = posts.findIndex(p => p.id === id)
    const post = postOr404(posts[i])
    // this post counts as the newest use, so the result differs from what it has now
    const history = [post, ...posts.filter(p => p.id !== id)].map(p => ({ templateId: p.templateId, knobs: p.knobs }))
    const seed = newSeed()
    let { templateId, knobs } = post
    if (body.mode === 'template') {
      if (!TEMPLATES.some(t => t.id === body.templateId)) throw createError({ statusCode: 400, message: 'Template tidak dikenal.' })
      templateId = body.templateId as string
      knobs = templateId === post.templateId ? post.knobs : fitKnobs(templateId, post.knobs, seed)
    } else if (body.mode === 'knobs') {
      knobs = rerollKnobs(post.templateId, history, brand, seed)
    } else {
      const plan = planNext(history, brand, seed)
      templateId = plan.templateId
      knobs = plan.knobs
    }
    // another template or variation is another look: free editing starts over from it
    const next: PostDoc = { ...post, templateId, knobs, design: null, updatedAt: new Date().toISOString() }
    posts[i] = next
    await writePosts(posts)
    return next
  })
})
