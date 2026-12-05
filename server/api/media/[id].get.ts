// GET /api/media/:id: a stored picture (imported photos, the logo). Ids never change, so cache forever.
import { readFile } from 'node:fs/promises'

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id') ?? ''
  const file = mediaFile(id)
  if (!file) throw createError({ statusCode: 404, message: 'Gambar tidak ditemukan.' })
  const ext = id.slice(id.lastIndexOf('.') + 1)
  setResponseHeaders(event, {
    'content-type': MIME[ext] ?? 'application/octet-stream',
    'cache-control': 'private, max-age=31536000, immutable',
  })
  return readFile(file)
})
