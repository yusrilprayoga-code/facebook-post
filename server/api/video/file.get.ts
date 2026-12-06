// GET /api/video/file?f=tiktok/2026-12-05/x.mp4[&dl=1]: a finished video (with byte ranges, so the player can seek)
// or its script. Only files under output/tiktok.
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { basename } from 'node:path'

export default defineEventHandler(async (event) => {
  const q = getQuery(event)
  const f = String(q.f ?? '')
  const abs = outputFile(f)
  if (!abs) throw createError({ statusCode: 404, message: 'File video tidak ditemukan.' })
  const size = (await stat(abs)).size
  setResponseHeaders(event, {
    'accept-ranges': 'bytes',
    'content-type': f.endsWith('.mp4') ? 'video/mp4' : 'text/plain; charset=utf-8',
    'cache-control': 'no-store',
  })
  if (q.dl) setResponseHeader(event, 'content-disposition', `attachment; filename="${basename(abs)}"`)
  const range = /^bytes=(\d*)-(\d*)$/.exec(getRequestHeader(event, 'range') ?? '')
  if (range && (range[1] || range[2])) {
    let start = range[1] ? Number(range[1]) : size - Number(range[2])
    let end = range[1] && range[2] ? Number(range[2]) : size - 1
    start = Math.max(0, start)
    end = Math.min(end, size - 1)
    if (start > end || start >= size) {
      setResponseStatus(event, 416)
      setResponseHeader(event, 'content-range', `bytes */${size}`)
      return ''
    }
    setResponseStatus(event, 206)
    setResponseHeaders(event, { 'content-range': `bytes ${start}-${end}/${size}`, 'content-length': end - start + 1 })
    return sendStream(event, createReadStream(abs, { start, end }))
  }
  setResponseHeader(event, 'content-length', size)
  return sendStream(event, createReadStream(abs))
})
