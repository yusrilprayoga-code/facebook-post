// GET /api/animasi/:id/proses: the newest finished frame, small, while the video is being rendered (the pipeline's
// frames_progress.py writes hasil-render/<id>/data/pratinjau/proses.jpg and removes it when the render ends).
import { readFile } from 'node:fs/promises'
import { animRecord, progressPreview } from '../../../utils/animasi'

export default defineEventHandler(async (event) => {
  const rec = await animRecord(String(getRouterParam(event, 'id') ?? ''))
  const buf = await readFile(progressPreview(rec.id)).catch(() => null)
  if (!buf) throw createError({ statusCode: 404, message: 'Belum ada frame yang bisa ditampilkan.' })
  setResponseHeader(event, 'content-type', 'image/jpeg')
  setResponseHeader(event, 'cache-control', 'no-store')
  return buf
})
