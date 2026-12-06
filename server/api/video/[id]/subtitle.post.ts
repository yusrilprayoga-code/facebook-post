// POST /api/video/:id/subtitle { transcribe?, force?, sync? }: Gemini listens to each clip and writes what is said
// (the subtitles), then the fact cards move to the moment their words are said. With transcribe: false only the
// cards move. Clips that already have a transcript are skipped unless force.
import { syncCards } from '../../../../shared/video/edit'
import { captionsOn, segmentsOf } from '../../../../shared/video/timeline'
import type { Caption, VideoDoc } from '../../../../shared/video/types'

export default defineEventHandler(async (event): Promise<VideoDoc> => {
  const id = getRouterParam(event, 'id') ?? ''
  const body = (await readBody<{ transcribe?: boolean; force?: boolean; sync?: boolean } | null>(event)) ?? {}
  const { doc } = await loadVideo(id)
  if (!doc.cart.clips.length) throw createError({ statusCode: 400, message: 'Upload rekamanmu dulu.' })
  const words = new Map<string, Caption[]>()
  if (body.transcribe !== false) {
    const ffmpeg = findFfmpeg()
    if (!ffmpeg) throw createError({ statusCode: 501, message: 'ffmpeg belum terpasang. Pasang dengan "winget install ffmpeg", lalu jalankan ulang studio.' })
    const plan = geminiAudioPlan(aiConfig())
    if (!plan) {
      throw createError({ statusCode: 400, message: 'Subtitle otomatis butuh Gemini (satu-satunya layanan yang bisa mendengar audio): isi GEMINI_API_KEY, lalu jalankan ulang studio. Tanpa itu, nyalakan teks otomatis di TikTok.' })
    }
    for (const c of doc.cart.clips) {
      if (c.words && !body.force) continue
      if (!c.audio) {
        words.set(c.id, [])
        continue
      }
      try {
        words.set(c.id, await transcribeClip(ffmpeg, clipPath(id, c), c.seconds, plan))
      } catch (err) {
        throw createError({ statusCode: 502, message: `Gemini gagal mendengar "${c.name}": ${aiErrorText(err)}` })
      }
    }
  }
  return withVideoLock(async () => {
    const { doc: cur } = await loadVideo(id)
    const clips = cur.cart.clips.map(c => (words.has(c.id) ? { ...c, words: words.get(c.id) } : c))
    const cards = body.sync === false ? cur.cart.cards : syncCards(cur.cart.cards, captionsOn(segmentsOf({ ...cur.cart, clips }), clips))
    return writeVideo({ ...cur, cart: { ...cur.cart, clips, cards } })
  })
})
