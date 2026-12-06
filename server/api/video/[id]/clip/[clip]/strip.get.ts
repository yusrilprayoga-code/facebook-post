// GET /api/video/:id/clip/:clip/strip: the clip's small frames in one row (STRIP_W×STRIP_H each, one every
// stripStep seconds), for the editor's timeline.
import { readFile } from 'node:fs/promises'

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id') ?? ''
  const clipId = getRouterParam(event, 'clip') ?? ''
  const { doc } = await loadVideo(id)
  const clip = doc.cart.clips.find(c => c.id === clipId)
  if (!clip) throw createError({ statusCode: 404, message: 'Rekaman tidak ditemukan.' })
  const ffmpeg = findFfmpeg()
  if (!ffmpeg) throw createError({ statusCode: 501, message: 'ffmpeg belum terpasang.' })
  const file = await ensureStrip(ffmpeg, clipPath(id, clip), stripPath(id, clip), clip).catch(() => null)
  if (!file) throw createError({ statusCode: 500, message: 'Gambar kecil rekaman gagal dibuat.' })
  setResponseHeaders(event, { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=86400' })
  return readFile(file)
})
