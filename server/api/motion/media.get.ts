// GET /api/motion/media?post=<id>&kind=video|lagu: the video or song waiting in the post's form, to play it (byte
// ranges, so the player can seek).
export default defineEventHandler(async (event) => {
  const q = getQuery(event)
  const { abs, media } = await draftMotionFile(String(q.post ?? ''), motionKind(q.kind))
  return sendFileRanged(event, abs, motionMediaType(media))
})
