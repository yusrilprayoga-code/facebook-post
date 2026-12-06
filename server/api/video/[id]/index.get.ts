// GET /api/video/:id: the post (or sky event), its video plan (a fresh offline one when none is stored), what the
// studio can do here.
import { providerLabel } from '../../../../shared/ai'
import type { VideoState } from '../../../../shared/api'

export default defineEventHandler(async (event): Promise<VideoState> => {
  const { post, brand, doc, saved, moment } = await loadVideo(getRouterParam(event, 'id') ?? '')
  const plan = brand.ai === 'auto' ? planAi(brand, aiConfig()) : null
  const running = pendingVideoJobs(post.id)[0]
  const ffmpeg = findFfmpeg()
  return {
    post,
    video: doc,
    saved,
    moment: moment ? momentInfo(moment) : null,
    tools: { ffmpeg: !!ffmpeg, toneMap: ffmpeg ? canToneMap(ffmpeg) : false, ai: !!plan, aiLabel: plan ? `${providerLabel(plan.provider)} (${plan.model})` : '' },
    job: running ? { id: running.id, postId: running.postId, kind: running.kind, state: running.state, progress: running.progress } : null,
  }
})
