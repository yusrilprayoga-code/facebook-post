// GET /api/motion?post=<id>: a post's motion videos, newest first (all of them without ?post), the video and song
// waiting in its form, where hasil-render is, whether the Ruang Produksi website runs, and whether ffmpeg can read
// the uploads.
import { existsSync } from 'node:fs'
import type { MotionList } from '../../../shared/motion'

export default defineEventHandler(async (event): Promise<MotionList> => {
  const post = String(getQuery(event).post ?? '')
  const [items, ruang, draft] = await Promise.all([
    motionViews(post || undefined),
    ruangProduksi(),
    post ? draftMotionMedia(post) : Promise.resolve({ video: null, lagu: null }),
  ])
  const dir = animHasilDir()
  return { items, hasil: { dir, ok: existsSync(dir) }, ruang, draft, tools: { ffmpeg: !!findFfmpeg() } }
})
