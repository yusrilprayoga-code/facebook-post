// POST /api/animasi { postId, options }: queue an animated video of a post (or a sky event, or none: postId
// "mandiri" from Video animasi baru) for the secret-animation pipeline: hasil-render/_antrian/E0n.json, which the
// Claude Code chat watching the queue takes and makes.
import { SOLO_ID } from '../../../shared/animasi'
import type { AnimOptions, AnimView } from '../../../shared/animasi'
import { soloPost } from '../../utils/animasi'

export default defineEventHandler(async (event): Promise<AnimView> => {
  const body = (await readBody<{ postId?: string; options?: Partial<AnimOptions> } | null>(event)) ?? {}
  if (body.postId === SOLO_ID) {
    const brand = await readBrand()
    return requestAnimation(soloPost(brand), brand, null, null, body.options ?? {})
  }
  const { post, brand, doc, moment } = await loadVideo(String(body.postId ?? ''))
  return requestAnimation(post, brand, doc, moment, body.options ?? {})
})
