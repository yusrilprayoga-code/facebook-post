// PUT /api/motion/media?post=<id>&kind=video|lagu&name=rekaman.mp4: the video (or the song) for the post's next
// motion video. The body is the file itself, streamed to data/motion/_draft/<post>/.
import type { MotionMedia } from '../../../shared/motion'

export default defineEventHandler(async (event): Promise<MotionMedia> => {
  const q = getQuery(event)
  return saveMotionMedia(event, String(q.post ?? ''), motionKind(q.kind), String(q.name ?? ''))
})
