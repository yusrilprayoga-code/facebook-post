// PUT /api/animasi/vo?post=<id>&name=rekaman.m4a: the creator's voice-over for the post's next animation. The body
// is the file itself (audio, or a video whose sound is used), streamed to data/animasi/_draft/<post>/.
import type { AnimVo } from '../../../shared/animasi'

export default defineEventHandler(async (event): Promise<AnimVo> => {
  const q = getQuery(event)
  return saveDraftVo(event, String(q.post ?? ''), String(q.name ?? ''))
})
