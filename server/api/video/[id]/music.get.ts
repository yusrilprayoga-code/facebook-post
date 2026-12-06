// GET /api/video/:id/music: the cart video's music, for the editor's player (with byte ranges).
const TYPES: Record<string, string> = { mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', ogg: 'audio/ogg' }

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id') ?? ''
  const { doc } = await loadVideo(id)
  const m = doc.cart.music
  if (!m) throw createError({ statusCode: 404, message: 'Belum ada musik.' })
  return sendFileRanged(event, musicPath(id, m), TYPES[m.ext] ?? 'application/octet-stream')
})
