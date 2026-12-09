// GET /api/animasi/vo/audio?post=<id>: the voice-over waiting in the post's form, for the player (byte ranges).
export default defineEventHandler(async (event) => {
  const { abs, vo } = await draftVoFile(String(getQuery(event).post ?? ''))
  return sendFileRanged(event, abs, voType(vo))
})
