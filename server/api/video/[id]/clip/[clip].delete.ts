// DELETE /api/video/:id/clip/:clip: take a piece of footage out of the cart video (and delete its file).
import type { VideoDoc } from '../../../../../shared/video/types'

export default defineEventHandler(async (event): Promise<VideoDoc> => {
  const id = getRouterParam(event, 'id') ?? ''
  const clipId = getRouterParam(event, 'clip') ?? ''
  return withVideoLock(async () => {
    const { doc } = await loadVideo(id)
    const clip = doc.cart.clips.find(c => c.id === clipId)
    if (!clip) throw createError({ statusCode: 404, message: 'Rekaman ini tidak ditemukan.' })
    await removeClipFile(id, clip)
    return writeVideo({ ...doc, cart: { ...doc.cart, clips: doc.cart.clips.filter(c => c.id !== clipId) } })
  })
})
