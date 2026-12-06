// POST /api/animasi { postId, options }: queue an animated video of a post (or a sky event) for the secret-animation
// pipeline: hasil-render/_antrian/E0n.json, which the Claude Code chat watching the queue takes and makes.
import type { AnimOptions, AnimView } from '../../../shared/animasi'

export default defineEventHandler(async (event): Promise<AnimView> => {
  const body = (await readBody<{ postId?: string; options?: Partial<AnimOptions> } | null>(event)) ?? {}
  const { post, brand, doc, moment } = await loadVideo(String(body.postId ?? ''))
  return requestAnimation(post, brand, doc, moment, body.options ?? {})
})
