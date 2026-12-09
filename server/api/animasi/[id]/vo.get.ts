// GET /api/animasi/:id/vo: the voice-over a production was sent with (byte ranges, for the player).
export default defineEventHandler(async (event) => {
  const { abs, vo } = await sentVoFile(String(getRouterParam(event, 'id') ?? ''))
  return sendFileRanged(event, abs, voType(vo))
})
