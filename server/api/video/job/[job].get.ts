// GET /api/video/job/:job: progress of a render; at the end the file, or why it failed.
import type { VideoJobInfo } from '../../../../shared/api'

export default defineEventHandler((event): VideoJobInfo => {
  const job = getVideoJob(getRouterParam(event, 'job') ?? '')
  if (!job) throw createError({ statusCode: 404, message: 'Render ini tidak ditemukan (mungkin studio baru dijalankan ulang).' })
  return {
    id: job.id,
    postId: job.postId,
    kind: job.kind,
    state: job.state,
    progress: job.progress,
    ...(job.error ? { error: job.error } : {}),
    ...(job.result ? { result: job.result } : {}),
  }
})
