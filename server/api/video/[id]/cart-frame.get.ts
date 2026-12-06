// GET /api/video/:id/cart-frame?t=12.5&w=540: the cart video at t seconds of its timeline: the footage as it will
// be framed, with the cards and subtitles that are up at that moment, as JPEG. Without footage: a dark frame.
import { normalizeTracks } from '../../../../shared/video/plan'
import { captionsOn, segmentAt, segmentsOf, timelineLength } from '../../../../shared/video/timeline'

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id') ?? ''
  const { doc } = await loadVideo(id)
  const q = getQuery(event)
  const t = Math.max(0, Number(q.t) || 0)
  const w = Math.round(Math.min(1080, Math.max(180, Number(q.w) || 540)))
  registerVideoFonts(studioPaths().fonts)
  const ffmpeg = findFfmpeg()
  const segs = segmentsOf(doc.cart)
  const at = segmentAt(segs, t)
  const clip = at ? doc.cart.clips.find(c => c.id === at.seg.clip) : undefined
  const png = ffmpeg && at && clip ? await clipFrame(ffmpeg, clipPath(id, clip), at.local, clip.hdr, at.seg.flip === true).catch(() => null) : null
  const captions = doc.cart.auto.subs ? captionsOn(segs, doc.cart.clips) : []
  // the cards lane switched off in the editor: the frame shows the footage and subtitles only, like the render
  const cards = normalizeTracks(doc.cart.tracks).textHidden ? [] : doc.cart.cards
  setResponseHeaders(event, { 'content-type': 'image/jpeg', 'cache-control': 'no-store' })
  return cartPreview(png, cards, captions, t, timelineLength(segs), w)
})
