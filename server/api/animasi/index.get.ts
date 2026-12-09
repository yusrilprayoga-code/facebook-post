// GET /api/animasi?post=<id>: a post's animated videos, newest first (all of them without ?post), its voice-over
// waiting in the form, where hasil-render is, whether the Ruang Produksi website runs, and what the studio can do
// with a voice-over here (read it with ffmpeg, have Gemini write what it says).
import { existsSync } from 'node:fs'
import type { AnimList } from '../../../shared/animasi'

export default defineEventHandler(async (event): Promise<AnimList> => {
  const post = String(getQuery(event).post ?? '')
  const [items, ruang, vo] = await Promise.all([animViews(post || undefined), ruangProduksi(), post ? draftVo(post).catch(() => null) : null])
  const dir = animHasilDir()
  return { items, hasil: { dir, ok: existsSync(dir) }, ruang, vo, tools: { ffmpeg: !!findFfmpeg(), transcribe: !!geminiAudioPlan(aiConfig()) } }
})
