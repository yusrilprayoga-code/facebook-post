// GET /api/video/:id/clip/:clip/media: the clip for the editor's player, as its light H.264 copy (540×960, framed
// 9:16 like the final video). Made on the first request when the upload's background job has not finished yet.
export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id') ?? ''
  const clipId = getRouterParam(event, 'clip') ?? ''
  const { doc } = await loadVideo(id)
  const clip = doc.cart.clips.find(c => c.id === clipId)
  if (!clip) throw createError({ statusCode: 404, message: 'Rekaman tidak ditemukan.' })
  const ffmpeg = findFfmpeg()
  if (!ffmpeg) throw createError({ statusCode: 501, message: 'ffmpeg belum terpasang.' })
  try {
    const file = await ensureProxy(ffmpeg, clipPath(id, clip), proxyPath(id, clip), clip)
    return sendFileRanged(event, file, 'video/mp4')
  } catch (err) {
    throw createError({ statusCode: 500, message: `Pratinjau rekaman gagal dibuat: ${err instanceof Error ? err.message : String(err)}` })
  }
})
