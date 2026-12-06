// POST /api/video/:id/render: draw the whole fact video and encode it with ffmpeg. Queued behind any render
// already running; answers right away with the job, GET /api/video/job/:job tells the progress and the file.
import type { VideoJobInfo } from '../../../../shared/api'

export default defineEventHandler(async (event): Promise<VideoJobInfo> => {
  const id = getRouterParam(event, 'id') ?? ''
  await loadVideo(id) // 404 before queueing anything
  const job = queueFactRender(id)
  return { id: job.id, postId: job.postId, kind: job.kind, state: job.state, progress: job.progress }
})
