// GET /api/video/:id/frame?scene=2&w=540: one scene of the video with everything in place, as JPEG (the storyboard).
import { createCanvas } from '@napi-rs/canvas'

export default defineEventHandler(async (event) => {
  const { post, doc } = await loadVideo(getRouterParam(event, 'id') ?? '')
  const q = getQuery(event)
  const i = Number(q.scene ?? 0)
  if (!Number.isInteger(i) || i < 0 || i >= doc.scenes.length) throw createError({ statusCode: 400, message: 'Adegan tidak ada.' })
  registerVideoFonts(studioPaths().fonts)
  const inp = await videoInputs(post, doc)
  const v = prepareVideo(inp, i)
  const fc = frameCanvas()
  drawPreview(v, i, fc, inp.seed)
  const w = Math.round(Math.min(VW, Math.max(180, Number(q.w) || 540)))
  const out = createCanvas(w, Math.round((w * VH) / VW))
  const ctx = out.getContext('2d')
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(fc.c, 0, 0, out.width, out.height)
  setResponseHeaders(event, { 'content-type': 'image/jpeg', 'cache-control': 'no-store' })
  return out.toBuffer('image/jpeg', 88)
})
