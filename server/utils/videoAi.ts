// The TikTok video plan written by AI: the scenes of the paper-collage fact video (no product in it), product
// ideas for the separate cart video, and the TikTok caption. Same services, transports and fallback as the post
// copy (ai.ts).
import type { Image } from '@napi-rs/canvas'
import { z } from 'zod'
import { stripMarks } from '../../shared/render/text'
import type { Brand, PostDoc } from '../../shared/types'
import { LIMITS, chooseIdea, indonesianCopy, markOne, normalizeIdea, normalizeScene, plain, stampTag, tiktokHashtags } from '../../shared/video/plan'
import type { PlanFields } from '../../shared/video/plan'
import type { ProductIdea, VideoScene } from '../../shared/video/types'
import { askAi, extractJson, jsonList, jsonStr, jsonTags } from './ai'
import type { AiPlan } from './ai'

const CONTENT_KINDS = ['judul', 'fakta', 'angka', 'zoom', 'tanggal', 'daftar', 'tutup'] as const
const FORMAT_IDS = ['demo', 'coba', 'jawab', 'review', 'momen'] as const
type ContentKind = typeof CONTENT_KINDS[number]

const VideoSchema = z.object({
  topic: z.string(),
  sensitive: z.boolean(),
  tag: z.string(),
  scenes: z.array(z.object({ kind: z.enum(CONTENT_KINDS), text: z.string(), big: z.string(), vo: z.string() })),
  ideas: z.array(z.object({
    product: z.string(),
    keywords: z.array(z.string()),
    bridge: z.string(),
    why: z.string(),
    audience: z.string(),
    caution: z.string(),
    format: z.enum(FORMAT_IDS),
  })),
  caption: z.string(),
  hashtags: z.array(z.string()),
})
export type RawVideo = z.infer<typeof VideoSchema>

// Only keywords every JSON-schema mode supports (type, properties, items, required, enum).
const VIDEO_JSON_SCHEMA = {
  type: 'object',
  properties: {
    topic: { type: 'string' },
    sensitive: { type: 'boolean' },
    tag: { type: 'string' },
    scenes: {
      type: 'array',
      items: {
        type: 'object',
        properties: { kind: { type: 'string', enum: [...CONTENT_KINDS] }, text: { type: 'string' }, big: { type: 'string' }, vo: { type: 'string' } },
        required: ['kind', 'text', 'big', 'vo'],
      },
    },
    ideas: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          product: { type: 'string' },
          keywords: { type: 'array', items: { type: 'string' } },
          bridge: { type: 'string' },
          why: { type: 'string' },
          audience: { type: 'string' },
          caution: { type: 'string' },
          format: { type: 'string', enum: [...FORMAT_IDS] },
        },
        required: ['product', 'keywords', 'bridge', 'why', 'audience', 'caution', 'format'],
      },
    },
    caption: { type: 'string' },
    hashtags: { type: 'array', items: { type: 'string' } },
  },
  required: ['topic', 'sensitive', 'tag', 'scenes', 'ideas', 'caption', 'hashtags'],
}

const VIDEO_EXAMPLE = '{"topic": "…", "sensitive": false, "tag": "…", '
  + '"scenes": [{"kind": "judul", "text": "…", "big": "", "vo": "…"}, {"kind": "angka", "text": "…", "big": "48 tahun", "vo": "…"}, {"kind": "tutup", "text": "…", "big": "", "vo": "…"}], '
  + '"ideas": [{"product": "…", "keywords": ["…", "…"], "bridge": "…", "why": "…", "audience": "…", "caution": "…", "format": "demo"}], "caption": "…", "hashtags": ["#…"]}'

export function videoSystemPrompt(brand: Brand): string {
  const tags = brand.hashtags.join(' ') || `#${brand.pageName}`
  const emoji = brand.emoji ? 'Boleh 1 atau 2 emoji.' : 'Tanpa emoji.'
  return [
    `Kamu penulis naskah video TikTok untuk akun "${brand.pageName}", akun info unik dunia: alam, hewan, tempat, dan fenomena langka.`,
    'Dari post foto yang diberikan (gambar, judul, caption, dan teks sumber), tulis rencana satu video pendek 9:16 bergaya kolase kertas: foto dicetak di kertas, potongan kertas sobek, tulisan di atas sobekan kertas, gerak stop motion.',
    '',
    'Adegan (scenes), 4 sampai 6:',
    '- Urutan: "judul" dulu (hook yang bikin penasaran dalam 2 detik pertama), lalu 2 sampai 4 adegan isi, lalu "tutup" (satu pertanyaan ringan yang mengajak komentar).',
    '- Adegan isi memakai kind "fakta" (satu fakta), "angka" (ada angka penting; isi big dengan angka dan satuan singkat seperti "48 tahun" atau "23 kiloton", maksimal 12 karakter), "zoom" (mengajak melihat detail di foto), "tanggal" (hanya kalau sumber menyebut tanggal kejadian; isi big dengan tanggal singkat seperti "13–14 DES"), atau "daftar" (3 sampai 5 poin pendek, satu poin per baris, dipisah \\n).',
    '- Video ini video fakta tanpa produk dan tanpa keranjang kuning. Jangan menyebut, menawarkan, atau mengarahkan ke produk di adegan mana pun.',
    '- text: tulisan di layar. Judul maksimal 12 kata, adegan lain maksimal 20 kata. Tandai 1 frasa terpenting dengan bintang, contoh: *48 tahun*. Tanpa emoji dan tanpa hashtag.',
    '- vo: kalimat yang diucapkan kreator di adegan itu, 1 sampai 2 kalimat lisan yang natural. Boleh sedikit lebih panjang dari text, tapi isinya sama.',
    '- big: hanya untuk "angka"; untuk kind lain isi string kosong.',
    '',
    'Isi dan bahasa:',
    '- Fakta hanya dari gambar dan teks yang diberikan. Jangan menambah angka, nama, tempat, tanggal, atau klaim yang tidak ada. Jangan bilang viral kalau sumbernya tidak bilang begitu. Jangan menebak jenis kelamin hewan atau orang.',
    '- Tulisan logo atau watermark di gambar bukan bagian dari isi.',
    '- Bahasa Indonesia santai dan tidak baku, seperti kreator TikTok yang ngobrol: nyari, bikin, banget, nggak, aja, udah, ternyata, lho, sih. Hindari kata kaku seperti merupakan, tersebut, sangat, tidak. Tanpa singkatan alay dan tanpa kata kasar.',
    '- Ajakan di "tutup" berupa pertanyaan yang wajar, bukan "tag temanmu" atau "ketik AMIN".',
    '',
    'Ide produk afiliasi (ideas), 3 ide, untuk video keranjang terpisah yang direkam kreator sendiri dengan produk asli:',
    '- Jenis produk (bukan merek) yang wajar dijual di TikTok Shop Indonesia dan benar-benar nyambung dengan isi video: alat untuk melihat atau merasakan topiknya sendiri, buku atau mainan edukasi, dekorasi bertema, perlengkapan hewan, perlengkapan outdoor atau traveling.',
    '- Jangan sarankan obat, suplemen, produk kesehatan atau kecantikan dengan klaim, makanan dengan klaim khasiat, senjata, atau hewan hidup.',
    '- product: nama jenis produk, maksimal 5 kata. keywords: 2 sampai 3 kata kunci pencarian di TikTok Shop. bridge: satu kalimat transisi dari fakta ke produk, santai dan jujur, maksimal 22 kata, tanpa harga, tanpa diskon, tanpa "stok terbatas", tanpa janji hasil. why: satu kalimat kenapa nyambung. audience: siapa yang biasanya beli. caution: klaim yang tidak boleh diucapkan tentang produk ini.',
    '- format: cara merekam video keranjangnya: "demo" (memakai produk untuk membuktikan fakta), "coba" (eksperimen atau kit, proses lalu hasil), "jawab" (menjawab pertanyaan penonton sambil memakai produk), "review" (hasil asli di rumah, review jujur), atau "momen" (persiapan menonton fenomena alam).',
    '- sensitive: true kalau topiknya bencana, perang, kematian, kecelakaan, korban, atau hal sedih lain yang tidak pantas untuk jualan; selain itu false.',
    '',
    'Lainnya:',
    '- topic: topik video dalam 2 sampai 4 kata.',
    '- tag: satu atau dua kata kapital untuk stempel kecil di adegan pertama, contoh FAKTA UNIK, SATWA LANGKA, LANGIT MALAM.',
    `- caption: caption TikTok 1 sampai 2 kalimat santai lalu satu pertanyaan. ${emoji} Tanpa hashtag di dalam caption.`,
    `- hashtags: 3 sampai 5 hashtag huruf kecil tanpa spasi, termasuk ${tags}.`,
  ].join('\n')
}

export function videoUserText(post: PostDoc): string {
  const copy = indonesianCopy(post)
  return [
    copy.headline ? `Judul post: ${stripMarks(copy.headline)}` : '',
    copy.caption ? `Caption post:\n${copy.caption}` : '',
    post.source.ocr ? `Teks yang terbaca di gambar sumber:\n${post.source.ocr}` : '',
    post.source.text ? `Teks postingan sumber:\n${post.source.text}` : '',
    !copy.headline && !copy.caption && !post.source.ocr && !post.source.text ? 'Tidak ada teks; tulis berdasarkan isi gambar saja.' : '',
  ].filter(Boolean).join('\n\n')
}

/** Reads the plan out of a Gemini or NVIDIA answer. */
export function parseVideoJson(text: string): RawVideo {
  const o = extractJson(text)
  const rec = (v: unknown) => (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  const isKind = (k: unknown): k is ContentKind => CONTENT_KINDS.includes(k as ContentKind)
  const out: RawVideo = {
    topic: jsonStr(o.topic),
    sensitive: o.sensitive === true || o.sensitive === 'true',
    tag: jsonStr(o.tag),
    scenes: (Array.isArray(o.scenes) ? o.scenes : []).map(rec).map(s => ({
      kind: isKind(s.kind) ? s.kind : 'fakta',
      text: jsonStr(s.text),
      big: jsonStr(s.big),
      vo: jsonStr(s.vo),
    })),
    ideas: (Array.isArray(o.ideas) ? o.ideas : []).map(rec).map(i => ({
      product: jsonStr(i.product),
      keywords: jsonList(i.keywords),
      bridge: jsonStr(i.bridge),
      why: jsonStr(i.why),
      audience: jsonStr(i.audience),
      caution: jsonStr(i.caution),
      format: (FORMAT_IDS as readonly string[]).includes(jsonStr(i.format)) ? (jsonStr(i.format) as typeof FORMAT_IDS[number]) : 'demo',
    })),
    caption: jsonStr(o.caption),
    hashtags: jsonTags(o.hashtags),
  }
  if (!out.scenes.length) throw new Error('Jawaban AI tidak berisi adegan.')
  return out
}

/** The answer as plan fields: a title first and a question last, clean ideas, the first idea picked for the cart video. */
export function finishVideoPlan(raw: RawVideo, brand: Brand, post: PostDoc): PlanFields {
  let scenes = raw.scenes
    .map(s => normalizeScene({ ...s, seconds: 0 }))
    .filter((s): s is VideoScene => !!s)
    .map(s => ({
      ...s,
      kind: (s.kind === 'angka' || s.kind === 'tanggal') && !s.big ? 'fakta' as const : s.kind,
      text: s.kind === 'daftar' ? s.text : markOne(s.text),
      vo: s.vo || plain(s.text),
    }))
  // exactly one title, first; exactly one closing question, last
  const titleAt = scenes.findIndex(s => s.kind === 'judul')
  const first = titleAt >= 0 ? (scenes[titleAt] as VideoScene) : scenes[0]
  const closes = scenes.filter(s => s.kind === 'tutup' && s !== first)
  const close = closes[closes.length - 1]
  const middle = scenes.filter(s => s !== first && s !== close).map(s => (s.kind === 'judul' || s.kind === 'tutup' ? { ...s, kind: 'fakta' as const } : s))
  scenes = [
    ...(first ? [{ ...first, kind: 'judul' as const, big: '' }] : []),
    ...middle.slice(0, LIMITS.scenes - 3),
    close ?? { kind: 'tutup', text: 'Kamu baru tahu juga nggak?', big: '', vo: 'Kamu baru tahu juga nggak? Tulis di komentar, ya.', seconds: 0 },
  ]
  const ideas = raw.ideas.map(normalizeIdea).filter((i): i is ProductIdea => !!i).slice(0, LIMITS.ideas)
  const copy = indonesianCopy(post)
  const base = {
    mode: 'ai' as const,
    topic: raw.topic.slice(0, 60) || 'Fakta unik',
    topicId: '',
    sensitive: raw.sensitive,
    tag: stampTag(raw.tag || copy.label),
    scenes,
    ideas,
    chosen: -1,
    // hashtags live in their own field; drop any the model still put at the end
    caption: raw.caption.replace(/(\s*#[\p{L}\p{N}_]+)+\s*$/u, '').trim().slice(0, LIMITS.caption),
    hashtags: tiktokHashtags(raw.hashtags, brand),
    notes: [] as string[],
    product: { name: '' },
  }
  if (raw.sensitive) base.notes.push('AI menilai topiknya sensitif (bencana, perang, atau korban), jadi tidak ada produk untuk video keranjang. Pilih produk hanya kalau memang pantas.')
  const { product: _product, ...plan } = raw.sensitive || !ideas.length ? base : chooseIdea(base, 0)
  return plan
}

export async function aiVideoPlan(post: PostDoc, brand: Brand, img: Image | null, plan: AiPlan): Promise<PlanFields> {
  const raw = await askAi(plan, {
    system: videoSystemPrompt(brand),
    user: videoUserText(post),
    img,
    schema: VideoSchema,
    jsonSchema: VIDEO_JSON_SCHEMA,
    example: VIDEO_EXAMPLE,
    parse: parseVideoJson,
  })
  if (!raw.scenes.length) throw new Error('Jawaban AI tidak berisi adegan.')
  return finishVideoPlan(raw, brand, post)
}
