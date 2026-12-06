// DELETE /api/video/:id/music: the cart video without music again (the file goes too).
import { rm } from 'node:fs/promises'
import type { VideoDoc } from '../../../../shared/video/types'

export default defineEventHandler(async (event): Promise<VideoDoc> => {
  const id = getRouterParam(event, 'id') ?? ''
  return withVideoLock(async () => {
    const { doc } = await loadVideo(id)
    if (doc.cart.music) await rm(musicPath(id, doc.cart.music), { force: true })
    return writeVideo({ ...doc, cart: { ...doc.cart, music: null } })
  })
})
