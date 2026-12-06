// The cart video's filming script written by AI: shots with the real product, lines in the creator's own voice,
// short on-screen texts. The rules TikTok Shop Indonesia sets for cart content are part of the instructions:
// filmed live, the real product, no claims beyond the product page, no buying outside TikTok Shop.
import { z } from 'zod'
import { normalizeShot, plain } from '../../shared/video/plan'
import { cardText } from '../../shared/video/shoot'
import type { Brand } from '../../shared/types'
import type { ProductIdea, ShootFormat, ShootPlan, Shot, VideoDoc } from '../../shared/video/types'
import { SHOOT_FORMATS } from '../../shared/video/types'
import { askAi, extractJson, jsonStr } from './ai'
import type { AiPlan } from './ai'

const ShootSchema = z.object({
  question: z.string(),
  shots: z.array(z.object({ title: z.string(), seconds: z.number(), see: z.string(), say: z.string(), text: z.string() })),
  caption: z.string(),
})
export type RawShoot = z.infer<typeof ShootSchema>

const SHOOT_JSON_SCHEMA = {
  type: 'object',
  properties: {
    question: { type: 'string' },
    shots: {
      type: 'array',
      items: {
        type: 'object',
        properties: { title: { type: 'string' }, seconds: { type: 'number' }, see: { type: 'string' }, say: { type: 'string' }, text: { type: 'string' } },
        required: ['title', 'seconds', 'see', 'say', 'text'],
      },
    },
    caption: { type: 'string' },
  },
  required: ['question', 'shots', 'caption'],
}

const SHOOT_EXAMPLE = '{"question": "", "shots": [{"title": "Hook", "seconds": 3, "see": "…", "say": "…", "text": "…"}, {"title": "…", "seconds": 8, "see": "…", "say": "…", "text": ""}], "caption": "…"}'

const FORMAT_GUIDE: Record<ShootFormat, string> = {
  demo: 'Buktikan sendiri: kreator memakai produknya untuk melihat atau merasakan fakta tadi secara langsung, lalu menunjukkan hasilnya apa adanya.',
  coba: 'Coba di rumah: eksperimen atau kit. Hasil jadi sekilas di awal, buka isi kit, proses (boleh dipercepat), sebelum dan sesudah.',
  jawab: 'Jawab pertanyaan penonton: pakai fitur balas komentar dengan video; jawab singkat dengan fakta, lalu tunjukkan produknya sebagai cara melihat atau belajar sendiri.',
  review: 'Hasil asli di kamarku: review jujur di rumah kreator, yang bagus dan yang kurang, tanpa filter.',
  momen: 'Momen fenomena: persiapan menonton fenomena alam; tanggal dan cara melihatnya, lalu perlengkapan yang benar-benar membantu.',
}

export function shootSystemPrompt(brand: Brand): string {
  return [
    `Kamu penulis naskah rekam untuk video keranjang kuning TikTok akun "${brand.pageName}", akun info unik dunia (alam, hewan, tempat, fenomena).`,
    'Video ini direkam sendiri oleh kreator dengan HP, memakai produk asli yang sama persis dengan di keranjang. Tulis daftar shot: apa yang direkam (see), kalimat yang diucapkan kreator dengan suaranya sendiri (say), dan teks pendek di layar (text).',
    '',
    'Aturan TikTok Shop yang wajib dipatuhi naskah:',
    '- Konten direkam langsung oleh kreator; tidak ada gambar diam, slideshow, animasi, atau potongan video orang lain.',
    '- Produk fisik terlihat jelas dan dipakai, sesuai halaman produknya. Teks di layar tidak boleh menutupi produk.',
    '- Ada interaksi verbal yang nyata: kreator bicara sendiri sepanjang video. Wajah boleh terlihat, sangat disarankan.',
    '- Tidak ada klaim berlebihan, janji hasil, harga, diskon, "stok terbatas", atau ajakan membeli di luar TikTok Shop.',
    '- Satu shot khusus menyebut batas atau kekurangan produk dengan jujur.',
    '',
    'Isi dan bahasa:',
    '- Fakta hanya dari data yang diberikan. Jangan menambah angka, nama, atau klaim baru.',
    '- Pendapat dan pengalaman pribadi kreator (apa yang terlihat, yang disuka, yang kurang) jangan dikarang: tulis sebagai "(isi sendiri: …)" dengan petunjuk singkat.',
    '- Sebut nama produk persis seperti yang diberikan.',
    '- Bahasa Indonesia santai dan tidak baku, seperti kreator TikTok yang ngobrol: nyari, bikin, banget, nggak, aja, ternyata. Tanpa kata kasar dan tanpa singkatan alay.',
    '- 4 sampai 7 shot, total sekitar 25 sampai 45 detik. Shot pertama hook 2 sampai 3 detik. Shot terakhir pertanyaan ringan untuk komentar plus satu kali menyebut keranjang kuning.',
    '- text: maksimal 10 kata, boleh kosong. Tandai 1 frasa penting dengan bintang, contoh: *sabit tipis*. Tanpa emoji dan tanpa hashtag.',
    '- see: arahan rekam yang konkret (sudut, jarak, apa yang dipegang), maksimal 30 kata.',
    '- question: untuk format "jawab", pertanyaan penonton yang dijawab; selain itu string kosong.',
    '- caption: caption TikTok 1 sampai 2 kalimat santai lalu satu pertanyaan. Tanpa hashtag dan tanpa emoji.',
  ].join('\n')
}

export interface ShootAsk {
  name: string // the product as it is called in the cart
  format: ShootFormat
  question: string // "jawab"
  keyword: string // the search keyword ('' = none)
  facts?: string // more facts the AI may use (a sky event's sheet, the source text)
}

export function shootUserText(doc: Pick<VideoDoc, 'scenes' | 'topic'>, idea: ProductIdea, ask: ShootAsk): string {
  const { name, format, question, keyword, facts = '' } = ask
  const label = SHOOT_FORMATS.find(f => f.id === format)?.label ?? format
  const lines = doc.scenes.map(s => `- ${plain(s.text)}${s.big ? ` (${s.big})` : ''}`).join('\n')
  return [
    `Topik: ${doc.topic}`,
    `Format: ${format} (${label}). ${FORMAT_GUIDE[format]}`,
    `Produk di keranjang: ${name}`,
    idea.why ? `Kenapa nyambung: ${idea.why}` : '',
    idea.bridge ? `Kalimat jembatan dari fakta ke produk: ${idea.bridge}` : '',
    idea.caution ? `Jangan diklaim: ${idea.caution}` : '',
    format === 'jawab' && question ? `Pertanyaan penonton: ${question}` : '',
    keyword ? `Kata kunci pencarian: ${keyword}. Ucapkan di kalimat pertama, tulis di text shot pertama, dan awali caption dengannya.` : '',
    `Fakta yang boleh dipakai (dari video fakta):\n${lines}`,
    facts ? `Catatan fakta lain:\n${facts}` : '',
  ].filter(Boolean).join('\n\n')
}

export function parseShootJson(text: string): RawShoot {
  const o = extractJson(text)
  const rec = (v: unknown) => (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  const out: RawShoot = {
    question: jsonStr(o.question),
    shots: (Array.isArray(o.shots) ? o.shots : []).map(rec).map(s => ({
      title: jsonStr(s.title),
      seconds: typeof s.seconds === 'number' ? s.seconds : Number(s.seconds) || 5,
      see: jsonStr(s.see),
      say: jsonStr(s.say),
      text: jsonStr(s.text),
    })),
    caption: jsonStr(o.caption),
  }
  if (!out.shots.length) throw new Error('Jawaban AI tidak berisi shot.')
  return out
}

export function finishShoot(raw: RawShoot, ask: ShootAsk, now = new Date().toISOString()): ShootPlan {
  const { name, format, question, keyword } = ask
  const shots = raw.shots
    .map(s => normalizeShot({ ...s, text: cardText(s.text, 12) }))
    .filter((s): s is Shot => !!s)
    .slice(0, 8)
  if (!shots.length) throw new Error('Jawaban AI tidak berisi shot.')
  return {
    format,
    mode: 'ai',
    product: name,
    keyword: keyword.trim(),
    question: format === 'jawab' ? raw.question || question : '',
    shots,
    caption: raw.caption.replace(/(\s*#[\p{L}\p{N}_]+)+\s*$/u, '').trim(),
    createdAt: now,
  }
}

export async function aiShootPlan(doc: Pick<VideoDoc, 'scenes' | 'topic'>, idea: ProductIdea, ask: ShootAsk, brand: Brand, plan: AiPlan): Promise<ShootPlan> {
  const raw = await askAi(plan, {
    system: shootSystemPrompt(brand),
    user: shootUserText(doc, idea, ask),
    img: null,
    schema: ShootSchema,
    jsonSchema: SHOOT_JSON_SCHEMA,
    example: SHOOT_EXAMPLE,
    parse: parseShootJson,
  })
  return finishShoot(raw, ask)
}
