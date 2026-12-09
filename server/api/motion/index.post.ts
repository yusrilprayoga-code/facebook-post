// POST /api/motion { postId, options }: queue a motion video (the creator's video with UI motion graphics on it) for
// the Claude Code chat watching hasil-render/_antrian: M0n.json, first pass (the state list on the beat grid). With
// postId "mandiri" (Video motion baru) it belongs to no post.
import { SOLO_ID } from '../../../shared/animasi'
import type { MotionOptions, MotionView } from '../../../shared/motion'
import { stripMarks } from '../../../shared/render/text'

export default defineEventHandler(async (event): Promise<MotionView> => {
  const body = (await readBody<{ postId?: string; options?: Partial<MotionOptions> } | null>(event)) ?? {}
  const postId = String(body.postId ?? '')
  if (postId === SOLO_ID) {
    const brand = await readBrand()
    return requestMotion({ id: SOLO_ID, headline: '' }, brand.pageName, body.options ?? {})
  }
  const { post, brand, moment } = await loadVideo(postId)
  const headline = (moment?.title ?? stripMarks(post.headline)).replace(/\s+/g, ' ').trim()
  return requestMotion({ id: post.id, headline }, brand.pageName, body.options ?? {})
})
