// DELETE /api/motion/media?post=<id>&kind=video|lagu: take the video (or the song) out of the post's form.
export default defineEventHandler(async (event) => {
  const q = getQuery(event)
  await removeMotionMedia(String(q.post ?? ''), motionKind(q.kind))
  return { ok: true }
})
