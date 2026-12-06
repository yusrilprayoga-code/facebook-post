// POST /api/video/:id/cart-render: the cart video from the creator's footage and the fact cards. Queued behind any
// render already running; answers right away with the job, GET /api/video/job/:job tells the progress and the file.
import type { VideoJobInfo } from '../../../../shared/api'

export default defineEventHandler(async (event): Promise<VideoJobInfo> => {
  const id = getRouterParam(event, 'id') ?? ''
  const { doc } = await loadVideo(id)
  if (!doc.cart.clips.length) throw createError({ statusCode: 400, message: 'Upload rekamanmu dulu.' })
  const job = queueCartRender(id)
  return { id: job.id, postId: job.postId, kind: job.kind, state: job.state, progress: job.progress }
})
