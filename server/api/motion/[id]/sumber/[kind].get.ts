// GET /api/motion/:id/sumber/video|lagu: the video or song the request was sent with (byte ranges, for the player).
export default defineEventHandler(async (event) => {
  const { abs, media } = await sentMotionFile(String(getRouterParam(event, 'id') ?? ''), motionKind(getRouterParam(event, 'kind')))
  return sendFileRanged(event, abs, motionMediaType(media))
})
