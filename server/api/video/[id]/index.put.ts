// PUT /api/video/:id: edits from the page (scenes, chosen product idea, product name, caption, look).
import type { VideoDoc } from '../../../../shared/video/types'

export default defineEventHandler(async (event): Promise<VideoDoc> => {
  const id = getRouterParam(event, 'id') ?? ''
  const patch = parseVideoPatch(await readBody(event))
  return withVideoLock(async () => {
    const { doc } = await loadVideo(id)
    return writeVideo(applyVideoPatch(doc, patch))
  })
})
