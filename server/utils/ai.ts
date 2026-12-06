// Headlines and caption written by an AI service (optional), when the brand setting "AI" is on and the service
// has a key:
//   - Claude (Anthropic): `ant auth login` or ANTHROPIC_API_KEY, through the Anthropic SDK
//   - Gemini (Google): GEMINI_API_KEY, REST generateContent with a JSON schema
//   - NVIDIA (build.nvidia.com): NVIDIA_API_KEY, the OpenAI-style chat completions API
// All three get the same instructions, and their answers go through the same clean-up. Only the transport
// differs (askAi). One call writes the copy twice: casual Indonesian and English (the editor switches with ID/EN).
// The same transports write the TikTok video plans (videoAi.ts).
// When the chosen model is busy or down, one more try goes to a fallback; after that the pipeline falls back
// to the offline writer.
import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import Anthropic from '@anthropic-ai/sdk'
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod'
import type { Image } from '@napi-rs/canvas'
import { z } from 'zod'
import { AUTO_ORDER, providerLabel } from '../../shared/ai'
import { normalizeTag } from '../../shared/brand'
import { autoMark } from '../../shared/copy'
import { CATEGORIES } from '../../shared/copy/kamus'
import type { AiProvider, Brand, CopyLang, CopyResult, LangCopy, PostSource } from '../../shared/types'

type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max'

/** The runtime config the AI writer reads (nuxt.config.ts runtimeConfig, overridable with NUXT_* env). */
export interface AiConfig {
  aiModel: string // Claude
  aiEffort: string // Claude
  geminiModel: string
  geminiBaseUrl: string
  nvidiaModel: string
  nvidiaBaseUrl: string
}

/** What one AI call will use. */
export interface AiPlan {
  provider: AiProvider
  model: string
  effort: Effort
  baseUrl: string // Gemini/NVIDIA API root, no trailing slash
}

/** What every service must return (before clean-up): Indonesian, then the same in English. */
interface RawCopy {
  headlines: string[]
  caption: string
  hashtags: string[]
  label: string
  headlines_en: string[]
  caption_en: string
  hashtags_en: string[]
  label_en: string
  category: string
}

const CopySchema = z.object({
  headlines: z.array(z.string()),
  caption: z.string(),
  hashtags: z.array(z.string()),
  label: z.string(),
  headlines_en: z.array(z.string()),
  caption_en: z.string(),
  hashtags_en: z.array(z.string()),
  label_en: z.string(),
  category: z.string(),
})

// ---------- keys ----------

/** The folder `ant auth login` writes its profile to, found the same way the SDK finds it. */
function anthropicConfigDir(): string | null {
  const env = process.env
  if (env.ANTHROPIC_CONFIG_DIR) return env.ANTHROPIC_CONFIG_DIR
  if (process.platform === 'win32') {
    if (env.APPDATA) return join(env.APPDATA, 'Anthropic')
    return env.USERPROFILE ? join(env.USERPROFILE, 'AppData', 'Roaming', 'Anthropic') : null
  }
  if (env.XDG_CONFIG_HOME) return join(env.XDG_CONFIG_HOME, 'anthropic')
  return join(homedir(), '.config', 'anthropic')
}

function claudeReady(): boolean {
  if (process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN) return true
  // a sign-in from `ant auth login`: only check that the active profile's files exist, never read the credentials
  const dir = anthropicConfigDir()
  if (!dir) return false
  let profile = process.env.ANTHROPIC_PROFILE || ''
  if (!profile) {
    try {
      profile = readFileSync(join(dir, 'active_config'), 'utf8').trim()
    } catch {
      // no active_config: the default profile
    }
  }
  profile ||= 'default'
  return existsSync(join(dir, 'credentials', `${profile}.json`)) || existsSync(join(dir, 'configs', `${profile}.json`))
}

function geminiKey(): string {
  return (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '').trim()
}

function nvidiaKey(): string {
  return (process.env.NVIDIA_API_KEY || '').trim()
}

export function providerReady(p: AiProvider): boolean {
  if (p === 'claude') return claudeReady()
  if (p === 'gemini') return !!geminiKey()
  return !!nvidiaKey()
}

// ---------- which service and model ----------

export function aiConfig(): AiConfig {
  const c = useRuntimeConfig()
  return {
    aiModel: String(c.aiModel),
    aiEffort: String(c.aiEffort),
    geminiModel: String(c.geminiModel),
    geminiBaseUrl: String(c.geminiBaseUrl),
    nvidiaModel: String(c.nvidiaModel),
    nvidiaBaseUrl: String(c.nvidiaBaseUrl),
  }
}

export function defaultModels(cfg: AiConfig): Record<AiProvider, string> {
  return { claude: cfg.aiModel, gemini: cfg.geminiModel, nvidia: cfg.nvidiaModel }
}

/** The service and model the next AI call will use, or null when the chosen service (or, on auto, every one) has no key. */
export function planAi(brand: Brand, cfg: AiConfig, ready: (p: AiProvider) => boolean = providerReady): AiPlan | null {
  const order = brand.aiProvider === 'auto' ? AUTO_ORDER : [brand.aiProvider]
  const provider = order.find(p => ready(p))
  if (!provider) return null
  const effort = (['low', 'medium', 'high', 'xhigh', 'max'] as const).find(e => e === cfg.aiEffort) ?? 'medium'
  const baseUrl = provider === 'gemini' ? cfg.geminiBaseUrl : provider === 'nvidia' ? cfg.nvidiaBaseUrl : ''
  return { provider, model: brand.aiModels[provider] || defaultModels(cfg)[provider], effort, baseUrl: baseUrl.replace(/\/+$/, '') }
}

/** What to tell the user when no service is connected. */
export function aiSetupHint(choice: Brand['aiProvider']): string {
  if (choice === 'claude') return 'Claude belum terhubung: jalankan `ant auth login` atau isi ANTHROPIC_API_KEY di file .env.'
  if (choice === 'gemini') return 'Gemini belum terhubung: isi GEMINI_API_KEY di file .env, lalu jalankan ulang studio.'
  if (choice === 'nvidia') return 'NVIDIA belum terhubung: isi NVIDIA_API_KEY di file .env, lalu jalankan ulang studio.'
  return 'Belum ada layanan AI yang terhubung. Isi GEMINI_API_KEY atau NVIDIA_API_KEY di file .env, atau jalankan `ant auth login` untuk Claude.'
}

// ---------- instructions ----------

// The two voices, the same for writing from a source and for translating.
const ID_VOICE = [
  '- Bahasa santai dan tidak baku, seperti admin halaman viral yang ngobrol dengan pengikutnya. Pakai kata sehari-hari seperti nyari, bikin, banget, nggak, aja, udah, gemes, kece, ternyata, auto. Di caption boleh partikel seperti sih, deh, nih, lho, kok.',
  '- Hindari kata yang kaku dan formal seperti mencari, sangat, tidak, merupakan, tersebut, adalah, sebuah. Tetap sopan dan mudah dibaca: tanpa singkatan alay (yg, bgt, gk) dan tanpa kata kasar.',
  '- Jangan sisakan kalimat bahasa Inggris, kecuali nama atau istilah yang memang biasa dipakai orang Indonesia.',
  '- headlines: 5 judul, 6 sampai 16 kata. Huruf kapital di awal setiap kata, kecuali kata tugas di, ke, dari, dan, yang, untuk, pada, dengan, atau. Tanpa titik di akhir. Contoh kata pembuka: "Gemes Banget!", "Auto Melongo!".',
]
const EN_VOICE = [
  '- Bahasa Inggris yang natural dan catchy seperti judul viral yang ditulis penutur asli, bukan terjemahan kaku dari versi Indonesia.',
  '- headlines_en: 5 judul, 6 sampai 14 kata, Title Case, tanpa titik di akhir.',
]
const idTags = (tags: string) => [
  `- hashtags: 3 sampai 6 hashtag huruf kecil tanpa spasi, selalu termasuk ${tags}.`,
  '- label: satu kata kapital untuk label kategori di gambar, contoh KUCING, WISATA, INFO.',
]
const enTags = (tags: string) => [
  `- hashtags_en: 3 sampai 6 hashtag bahasa Inggris huruf kecil tanpa spasi, selalu termasuk ${tags}.`,
  '- label_en: satu kata kapital bahasa Inggris, contoh CAT, TRAVEL, INFO.',
]

function systemPrompt(brand: Brand): string {
  const cats = CATEGORIES.map(c => c.id).join(', ')
  const tags = brand.hashtags.join(' ') || `#${brand.pageName}`
  const emoji = brand.emoji ? 'Boleh 1 sampai 3 emoji.' : 'Tanpa emoji.'
  return [
    `Kamu penulis judul dan caption untuk halaman Facebook "${brand.pageName}" (${brand.pageUrl}), halaman berita ringan, viral, dan info unik.`,
    'Dari gambar dan teks sumber yang diberikan, tulis judul untuk dicetak di atas gambar dan caption postingan, dua kali: dalam bahasa Indonesia dan dalam bahasa Inggris.',
    '',
    'Isi (berlaku untuk kedua bahasa):',
    '- Sumber bisa berbahasa apa saja. Pahami maknanya lalu tulis ulang dengan kata-katamu sendiri; jangan terjemahkan kata per kata dan jangan menyalin kalimat sumber. Fakta tetap sama.',
    '- Jangan menambah fakta, angka, nama, atau klaim yang tidak ada di sumber atau tidak terlihat di gambar. Nama orang, hewan, tempat, dan merek ditulis seperti aslinya.',
    '- Jangan bilang sesuatu viral, heboh, atau ramai dibicarakan kalau sumbernya tidak bilang begitu. Jangan menebak jenis kelamin hewan atau orang yang tidak disebutkan (di bahasa Inggris pakai namanya, "it", atau "they").',
    '- Tulisan logo atau watermark di gambar bukan bagian dari isi berita; jangan jadikan bahan judul.',
    '- Judul menarik dan bikin penasaran, tapi tidak menyesatkan dan tidak clickbait palsu.',
    '- Tandai 1 atau 2 frasa terpenting di tiap judul dengan bintang, contoh: *288 Meter*.',
    '- Buat 5 judul dengan gaya berbeda: lugas, dengan kata pembuka singkat, dengan reaksi di akhir, susunan dibalik, dan versi paling ringkas.',
    '- Ajakan di caption berupa pertanyaan yang wajar. Jangan memancing interaksi seperti "tag temanmu", "ketik AMIN", atau "share kalau setuju" (Facebook menurunkan jangkauan post seperti itu).',
    '',
    'Versi bahasa Indonesia (headlines, caption, hashtags, label):',
    ...ID_VOICE,
    `- caption: 2 sampai 4 kalimat santai yang menjelaskan isi gambar, lalu satu pertanyaan ajakan berkomentar. ${emoji} Pisahkan paragraf dengan baris kosong. Jangan tulis hashtag di dalam caption.`,
    ...idTags(tags),
    '',
    'Versi bahasa Inggris (headlines_en, caption_en, hashtags_en, label_en):',
    ...EN_VOICE,
    `- caption_en: 2 sampai 4 kalimat santai, lalu satu pertanyaan ajakan berkomentar. ${emoji} Tanpa hashtag di dalam caption.`,
    ...enTags(tags),
    '',
    `category: salah satu dari ${cats}.`,
  ].join('\n')
}

/** Instructions for a title and description pasted from another page: a faithful translation, written to be read. */
export function translatePrompt(brand: Brand): string {
  const cats = CATEGORIES.map(c => c.id).join(', ')
  const tags = brand.hashtags.join(' ') || `#${brand.pageName}`
  const emoji = brand.emoji ? 'Boleh 1 sampai 3 emoji.' : 'Tanpa emoji.'
  return [
    `Kamu penerjemah dan penulis judul untuk halaman Facebook "${brand.pageName}" (${brand.pageUrl}), halaman berita ringan, viral, dan info unik.`,
    'Kamu menerima judul dan deskripsi postingan dari halaman lain, dalam bahasa apa saja. Terjemahkan jadi judul untuk dicetak di atas gambar dan caption postingan, dua kali: dalam bahasa Indonesia dan dalam bahasa Inggris.',
    '',
    'Terjemahan (berlaku untuk kedua bahasa):',
    '- Ini terjemahan, bukan tulisan baru. Semua fakta, angka, nama, tempat, waktu, dan urutan cerita di teks asli tetap ada. Jangan menambah fakta, angka, nama, atau klaim yang tidak ada di teks asli, dan jangan membuang informasi penting.',
    '- Terjemahkan maknanya, bukan kata per kata: susun kalimatnya supaya terdengar seperti ditulis langsung dalam bahasa itu, enak dibaca, dan menarik.',
    '- Nama orang, hewan, tempat, dan merek ditulis seperti aslinya; yang aslinya bukan huruf Latin ditulis dalam huruf Latin.',
    '- Buang hashtag, tautan, sapaan untuk pengikut halaman asal, dan ajakan like, follow, share, atau subscribe dari teks asli.',
    '- Jangan bilang sesuatu viral, heboh, atau ramai dibicarakan kalau teks aslinya tidak bilang begitu. Jangan menebak jenis kelamin hewan atau orang yang tidak disebutkan (di bahasa Inggris pakai namanya, "it", atau "they").',
    '- Kalau teks asli sudah dalam bahasa tujuan, tetap tulis ulang sesuai gaya di bawah.',
    '',
    'Judul (headlines dan headlines_en):',
    '- Judul pertama adalah terjemahan judul asli yang paling setia, dibuat menarik. Empat berikutnya variasi gaya dengan isi yang sama: dengan kata pembuka singkat, dengan reaksi di akhir, susunan dibalik, dan versi paling ringkas.',
    '- Kalau judul asli kosong, ambil judul dari inti deskripsi.',
    '- Judul menarik dan bikin penasaran, tapi tidak menyesatkan dan tidak clickbait palsu.',
    '- Tandai 1 atau 2 frasa terpenting di tiap judul dengan bintang, contoh: *288 Meter*.',
    '',
    'Caption (caption dan caption_en):',
    '- Terjemahan lengkap deskripsi asli, dalam paragraf pendek yang dipisahkan baris kosong. Kalau deskripsi asli kosong, tulis 2 sampai 3 kalimat dari judulnya saja, tanpa menambah fakta.',
    `- Kalau teks asli belum punya ajakan, tutup dengan satu pertanyaan wajar yang mengajak berkomentar. Jangan memancing interaksi seperti "tag temanmu", "ketik AMIN", atau "share kalau setuju". ${emoji}`,
    '- Jangan tulis hashtag di dalam caption.',
    '',
    'Versi bahasa Indonesia (headlines, caption, hashtags, label):',
    ...ID_VOICE,
    ...idTags(tags),
    '',
    'Versi bahasa Inggris (headlines_en, caption_en, hashtags_en, label_en):',
    ...EN_VOICE,
    ...enTags(tags),
    '',
    `category: salah satu dari ${cats}.`,
    'source_lang: nama bahasa teks asli, dalam bahasa Indonesia, contoh: Inggris, Mandarin, Korea, Jepang, Spanyol, Indonesia.',
  ].join('\n')
}

/** Gemini and NVIDIA models get the answer format spelled out (Claude gets it as a schema through the SDK). */
export function jsonFormat(example: string): string {
  return ['', 'Jawab HANYA dengan satu objek JSON, tanpa teks lain dan tanpa ```, dengan kunci persis seperti ini:', example].join('\n')
}

const COPY_EXAMPLE = '{"headlines": ["judul 1", "judul 2", "judul 3", "judul 4", "judul 5"], "caption": "…", "hashtags": ["#…"], "label": "…", '
  + '"headlines_en": ["title 1", "title 2", "title 3", "title 4", "title 5"], "caption_en": "…", "hashtags_en": ["#…"], "label_en": "…", "category": "…"}'

function userText(source: Pick<PostSource, 'ocr' | 'text'>): string {
  return [
    source.ocr ? `Teks yang terbaca di gambar sumber:\n${source.ocr}` : '',
    source.text ? `Teks postingan sumber:\n${source.text}` : '',
    !source.ocr && !source.text ? 'Tidak ada teks sumber; tulis berdasarkan isi gambar saja.' : '',
  ].filter(Boolean).join('\n\n')
}

// Only keywords every JSON-schema mode supports (type, properties, items, required, enum).
const COPY_JSON_SCHEMA = {
  type: 'object',
  properties: {
    headlines: { type: 'array', items: { type: 'string' } },
    caption: { type: 'string' },
    hashtags: { type: 'array', items: { type: 'string' } },
    label: { type: 'string' },
    headlines_en: { type: 'array', items: { type: 'string' } },
    caption_en: { type: 'string' },
    hashtags_en: { type: 'array', items: { type: 'string' } },
    label_en: { type: 'string' },
    category: { type: 'string', enum: CATEGORIES.map(c => c.id) },
  },
  required: ['headlines', 'caption', 'hashtags', 'label', 'headlines_en', 'caption_en', 'hashtags_en', 'label_en', 'category'],
}

// A translation answers with the same copy plus the language it read.
const TranslationSchema = CopySchema.extend({ source_lang: z.string() })

const TRANSLATION_JSON_SCHEMA = {
  ...COPY_JSON_SCHEMA,
  properties: { source_lang: { type: 'string' }, ...COPY_JSON_SCHEMA.properties },
  required: ['source_lang', ...COPY_JSON_SCHEMA.required],
}

const TRANSLATION_EXAMPLE = `{"source_lang": "Mandarin", ${COPY_EXAMPLE.slice(1)}`

/** The pasted title and description as the model reads them; an empty one says so. */
export function translationText(title: string, description: string): string {
  return [`Judul asli:\n${title.trim() || '(kosong)'}`, `Deskripsi asli:\n${description.trim() || '(kosong)'}`].join('\n\n')
}

// ---------- answers ----------

/** The JSON object in a model's answer: drops <think> blocks and ``` fences, tolerates text around it. */
export function extractJson(text: string): Record<string, unknown> {
  let t = text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim()
  const fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(t)
  if (fence?.[1]) t = fence[1]
  const a = t.indexOf('{')
  const b = t.lastIndexOf('}')
  if (a < 0 || b <= a) throw new Error('jawaban AI bukan JSON')
  let raw: unknown
  try {
    raw = JSON.parse(t.slice(a, b + 1))
  } catch {
    throw new Error('JSON dari AI rusak')
  }
  return (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
}

/** Loose readers for answers: a list may come as one string, text may be missing. */
export const jsonList = (v: unknown): string[] => (Array.isArray(v) ? v : typeof v === 'string' && v ? [v] : []).map(x => String(x ?? '').trim()).filter(Boolean)
export const jsonStr = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')
// "#a #b" as one string is common too
export const jsonTags = (v: unknown): string[] => jsonList(v).flatMap(s => s.split(/[\s,]+/)).filter(Boolean)

/** Reads the copy out of a model's answer. */
export function parseCopyJson(text: string): RawCopy {
  const o = extractJson(text)
  const list = jsonList
  const str = jsonStr
  const tags = jsonTags
  const out: RawCopy = {
    headlines: list(o.headlines),
    caption: str(o.caption),
    hashtags: tags(o.hashtags),
    label: str(o.label),
    headlines_en: list(o.headlines_en),
    caption_en: str(o.caption_en),
    hashtags_en: tags(o.hashtags_en),
    label_en: str(o.label_en),
    category: str(o.category),
  }
  if (!out.headlines.length) throw new Error('Jawaban AI kosong.')
  return out
}

function tidy(lang: CopyLang, headlines: string[], caption: string, hashtags: string[], label: string, brand: Brand): LangCopy {
  return {
    lang,
    headlines: headlines.map(h => autoMark(h.trim().replace(/[.]$/, ''))).filter(Boolean).slice(0, 6),
    // hashtags live in their own field; drop any the model still put at the end of the caption
    caption: caption.trim().replace(/(\s*#[\p{L}\p{N}_]+)+\s*$/u, '').trim(),
    hashtags: [...new Set([...brand.hashtags, ...hashtags].map(normalizeTag).filter(Boolean))].slice(0, 6),
    label: (label || 'INFO').trim().toUpperCase().slice(0, 18),
  }
}

/** The answer as the post's copy: `lang` in front (when the model wrote it), the other language kept aside. */
export function finishCopy(out: RawCopy, brand: Brand, lang: CopyLang): CopyResult {
  const id = tidy('id', out.headlines, out.caption, out.hashtags, out.label, brand)
  const en = out.headlines_en.length ? tidy('en', out.headlines_en, out.caption_en, out.hashtags_en, out.label_en, brand) : null
  const [main, other] = lang === 'en' && en ? [en, id] : [id, en]
  const { lang: mainLang, ...fields } = main
  return {
    ...fields,
    category: CATEGORIES.some(c => c.id === out.category) ? out.category : 'umum',
    mode: 'ai',
    lang: mainLang,
    ...(other ? { other } : {}),
  }
}

// ---------- transports ----------

/** An error answer from Gemini or NVIDIA. */
export class AiHttpError extends Error {
  constructor(readonly provider: AiProvider, readonly status: number, readonly detail: string) {
    super(`${providerLabel(provider)} HTTP ${status}${detail ? `: ${detail}` : ''}`)
  }
}

function errorDetail(text: string): string {
  try {
    const j = JSON.parse(text) as { error?: unknown; detail?: unknown; message?: unknown; title?: unknown }
    const e = j.error as { message?: unknown; details?: { reason?: unknown }[] } | string | undefined
    const reason = typeof e === 'object' && Array.isArray(e.details) ? e.details.find(d => typeof d?.reason === 'string')?.reason : undefined
    const msg = typeof e === 'string' ? e : typeof e?.message === 'string' ? e.message : [j.detail, j.message, j.title].find(v => typeof v === 'string')
    return [reason, msg].filter(Boolean).join(': ').slice(0, 200)
  } catch {
    return text.trim().slice(0, 200)
  }
}

async function postJson(provider: AiProvider, url: string, headers: Record<string, string>, body: unknown, timeoutMs: number): Promise<unknown> {
  let res: Response
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'accept': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    })
  } catch (err) {
    if (err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError')) throw new Error(`${providerLabel(provider)} terlalu lama menjawab`)
    throw new Error(`tidak bisa terhubung ke ${providerLabel(provider)}`)
  }
  const text = await res.text()
  if (!res.ok) throw new AiHttpError(provider, res.status, errorDetail(text))
  try {
    return JSON.parse(text)
  } catch {
    throw new Error(`jawaban ${providerLabel(provider)} bukan JSON`)
  }
}

let client: Anthropic | null = null
function getClient(): Anthropic {
  client ??= new Anthropic()
  return client
}

async function askClaude<S extends z.ZodType>(plan: AiPlan, system: string, user: string, jpeg: Buffer | null, schema: S): Promise<z.infer<S>> {
  const content: Anthropic.Beta.BetaContentBlockParam[] = []
  if (jpeg) content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: jpeg.toString('base64') } })
  content.push({ type: 'text', text: user })
  const res = await getClient().beta.messages.parse({
    model: plan.model,
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: plan.effort, format: betaZodOutputFormat(schema) },
    system,
    messages: [{ role: 'user', content }],
  })
  if (res.stop_reason === 'refusal') throw new Error('Claude menolak permintaan ini.')
  const out = res.parsed_output as z.infer<S> | null | undefined
  if (out === null || out === undefined) throw new Error('Jawaban AI kosong.')
  return out
}

interface GeminiResponse {
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[]
  promptFeedback?: { blockReason?: string }
}

async function askGemini(plan: AiPlan, system: string, user: string, jpeg: Buffer | null, jsonSchema: Record<string, unknown>): Promise<string> {
  const model = plan.model.replace(/^models\//, '')
  if (!/^[\w.-]+$/.test(model)) throw new Error(`nama model Gemini tidak valid: ${model}`)
  const parts: Record<string, unknown>[] = []
  if (jpeg) parts.push({ inlineData: { mimeType: 'image/jpeg', data: jpeg.toString('base64') } })
  parts.push({ text: user })
  // Gemini 3.x Flash thinks at "medium" by default (about 45 s with a picture); "low" is plenty for headlines.
  // Flash-Lite already defaults to "minimal", and models before 3 reject thinkingLevel, so only 3.x Flash gets it.
  const thinking = /^gemini-3(\.\d+)?-flash$/.test(model) ? { thinkingConfig: { thinkingLevel: 'LOW' } } : {}
  const data = await postJson('gemini', `${plan.baseUrl}/models/${model}:generateContent`, { 'x-goog-api-key': geminiKey() }, {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: 'user', parts }],
    // thinking tokens count toward maxOutputTokens, so leave room
    generationConfig: { responseMimeType: 'application/json', responseJsonSchema: jsonSchema, maxOutputTokens: 16384, ...thinking },
  }, 90_000) as GeminiResponse
  if (data.promptFeedback?.blockReason) throw new Error(`Gemini menolak permintaan ini (${data.promptFeedback.blockReason})`)
  const cand = data.candidates?.[0]
  const text = (cand?.content?.parts ?? []).filter(p => !p.thought && typeof p.text === 'string').map(p => p.text).join('')
  if (!text.trim()) throw new Error(`Gemini tidak memberi jawaban${cand?.finishReason ? ` (${cand.finishReason})` : ''}`)
  return text
}

/** Gemini is the connected service that can listen: its default (fast) model, when GEMINI_API_KEY is there. */
export function geminiAudioPlan(cfg: AiConfig, ready: (p: AiProvider) => boolean = providerReady): AiPlan | null {
  if (!ready('gemini')) return null
  return { provider: 'gemini', model: cfg.geminiModel || defaultModels(cfg).gemini, effort: 'low', baseUrl: cfg.geminiBaseUrl.replace(/\/+$/, '') }
}

/** Gemini hears an audio file and answers in JSON (a transcript). */
export async function askGeminiAudio(plan: AiPlan, system: string, user: string, audio: Buffer, mime: string, jsonSchema: Record<string, unknown>): Promise<string> {
  const model = plan.model.replace(/^models\//, '')
  if (!/^[\w.-]+$/.test(model)) throw new Error(`nama model Gemini tidak valid: ${model}`)
  const thinking = /^gemini-3(\.\d+)?-flash$/.test(model) ? { thinkingConfig: { thinkingLevel: 'LOW' } } : {}
  const data = await postJson('gemini', `${plan.baseUrl}/models/${model}:generateContent`, { 'x-goog-api-key': geminiKey() }, {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: 'user', parts: [{ inlineData: { mimeType: mime, data: audio.toString('base64') } }, { text: user }] }],
    generationConfig: { responseMimeType: 'application/json', responseJsonSchema: jsonSchema, maxOutputTokens: 16384, ...thinking },
  }, 120_000) as GeminiResponse
  if (data.promptFeedback?.blockReason) throw new Error(`Gemini menolak permintaan ini (${data.promptFeedback.blockReason})`)
  const cand = data.candidates?.[0]
  const text = (cand?.content?.parts ?? []).filter(p => !p.thought && typeof p.text === 'string').map(p => p.text).join('')
  if (!text.trim()) throw new Error(`Gemini tidak memberi jawaban${cand?.finishReason ? ` (${cand.finishReason})` : ''}`)
  return text
}

/**
 * Per-model settings on NVIDIA's API, from each model's page on build.nvidia.com (5 Dec 2026):
 * reasoning_effort "none" turns thinking off where a model allows it; Kimi K3 always thinks, so it gets more room.
 * Models not listed get the plain request.
 */
const NVIDIA_TUNING: Record<string, { extra?: Record<string, unknown>; json?: boolean; maxTokens?: number; timeoutMs?: number }> = {
  'mistralai/mistral-large-4-1t-a52b': { extra: { reasoning_effort: 'none' } },
  'nvidia/nemotron-3.5-super-vl-120b-a12b': { extra: { reasoning_effort: 'none' }, json: true },
  'moonshotai/kimi-k3.1-pro': { maxTokens: 16000, timeoutMs: 240_000 },
  'z-ai/glm-5.3-flash': { extra: { reasoning_effort: 'low' }, maxTokens: 8000 },
}

interface ChatResponse {
  choices?: { message?: { content?: string | { text?: string }[] | null }; finish_reason?: string }[]
}

async function askNvidia(plan: AiPlan, system: string, user: string, jpeg: Buffer | null): Promise<string> {
  const tune = NVIDIA_TUNING[plan.model] ?? {}
  const ask = async (withImage: boolean) => {
    const content = withImage && jpeg
      ? [{ type: 'image_url', image_url: { url: `data:image/jpeg;base64,${jpeg.toString('base64')}` } }, { type: 'text', text: user }]
      : user
    return await postJson('nvidia', `${plan.baseUrl}/chat/completions`, { authorization: `Bearer ${nvidiaKey()}` }, {
      model: plan.model,
      messages: [{ role: 'system', content: system }, { role: 'user', content }],
      max_tokens: tune.maxTokens ?? 4096,
      stream: false,
      ...(tune.json ? { response_format: { type: 'json_object' } } : {}),
      ...tune.extra,
    }, tune.timeoutMs ?? 120_000) as ChatResponse
  }
  let data: ChatResponse
  try {
    data = await ask(true)
  } catch (err) {
    // a model without vision, or a picture over its size limit, refuses the request: try once with the text only
    if (jpeg && err instanceof AiHttpError && [400, 413, 415, 422].includes(err.status)) data = await ask(false)
    else throw err
  }
  const choice = data.choices?.[0]
  const c = choice?.message?.content
  const text = typeof c === 'string' ? c : Array.isArray(c) ? c.map(p => p?.text ?? '').join('') : ''
  if (!text.trim()) throw new Error(`model tidak memberi jawaban${choice?.finish_reason ? ` (${choice.finish_reason})` : ''}`)
  return text
}

/** The picture as a JPEG for the AI: smaller for NVIDIA, whose inline image limits are not documented. */
async function jpegFor(img: Image, maxSide: number, quality: number): Promise<Buffer> {
  const { createCanvas } = await import('@napi-rs/canvas')
  const k = Math.min(1, maxSide / Math.max(img.width, img.height))
  const c = createCanvas(Math.round(img.width * k), Math.round(img.height * k))
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
  return c.toBuffer('image/jpeg', quality)
}

// ---------- entry points ----------

/** One request to a service: instructions, the user's text, an optional picture, and the shape of the answer. */
export interface AiAsk<S extends z.ZodType> {
  system: string
  user: string
  img: Image | null
  schema: S // Claude reads the answer into this through the SDK
  jsonSchema: Record<string, unknown> // Gemini's responseJsonSchema (type, properties, items, required, enum only)
  example: string // the answer format spelled out for Gemini and NVIDIA
  parse: (text: string) => z.infer<S> // reads a Gemini or NVIDIA answer
}

/** Ask the planned service; the transport differs, the instructions and the answer's shape do not. */
export async function askAi<S extends z.ZodType>(plan: AiPlan, ask: AiAsk<S>): Promise<z.infer<S>> {
  if (plan.provider === 'claude') return askClaude(plan, ask.system, ask.user, ask.img ? await jpegFor(ask.img, 1280, 88) : null, ask.schema)
  const system = ask.system + jsonFormat(ask.example)
  if (plan.provider === 'gemini') return ask.parse(await askGemini(plan, system, ask.user, ask.img ? await jpegFor(ask.img, 1280, 85) : null, ask.jsonSchema))
  return ask.parse(await askNvidia(plan, system, ask.user, ask.img ? await jpegFor(ask.img, 896, 80) : null))
}

export async function aiCopy(source: Pick<PostSource, 'ocr' | 'text'>, brand: Brand, img: Image | null, plan: AiPlan, lang: CopyLang = brand.copyLang): Promise<CopyResult> {
  const raw = await askAi(plan, {
    system: systemPrompt(brand),
    user: userText(source),
    img,
    schema: CopySchema,
    jsonSchema: COPY_JSON_SCHEMA,
    example: COPY_EXAMPLE,
    parse: parseCopyJson,
  })
  if (!raw.headlines.length) throw new Error('Jawaban AI kosong.')
  return finishCopy(raw, brand, lang)
}

/** Reads a translation out of a model's answer: the copy, and the language of the original. */
export function parseTranslationJson(text: string): RawCopy & { source_lang: string } {
  return { ...parseCopyJson(text), source_lang: jsonStr(extractJson(text).source_lang) }
}

export interface Translation {
  copy: CopyResult
  from: string // the original's language, in Indonesian ("Mandarin"); '' when the model did not say
}

/**
 * A title and description from another page, in any language, translated into the post's copy: headline
 * options (the first one closest to the original title) and caption, in both languages with `lang` in front.
 */
export async function aiTranslate(input: { title: string; description: string }, brand: Brand, plan: AiPlan, lang: CopyLang): Promise<Translation> {
  const raw = await askAi(plan, {
    system: translatePrompt(brand),
    user: translationText(input.title, input.description),
    img: null,
    schema: TranslationSchema,
    jsonSchema: TRANSLATION_JSON_SCHEMA,
    example: TRANSLATION_EXAMPLE,
    parse: parseTranslationJson,
  })
  if (!raw.headlines.length) throw new Error('Jawaban AI kosong.')
  return { copy: finishCopy(raw, brand, lang), from: raw.source_lang.trim().replace(/^bahasa\s+/i, '').slice(0, 30) }
}

/** A failure worth one more try on another model: busy, rate-limited, timed out, or a server error. */
export function isPassingError(err: unknown): boolean {
  if (err instanceof AiHttpError) return err.status === 408 || err.status === 429 || err.status >= 500
  if (err instanceof Anthropic.RateLimitError || err instanceof Anthropic.InternalServerError || err instanceof Anthropic.APIConnectionError) return true
  return err instanceof Error && /terlalu lama menjawab|tidak bisa terhubung/.test(err.message)
}

/** What to try after a passing failure: the service's default model, or (on auto) the next service with a key. */
export function fallbackPlan(plan: AiPlan, brand: Brand, cfg: AiConfig, ready: (p: AiProvider) => boolean = providerReady): AiPlan | null {
  const def = defaultModels(cfg)[plan.provider]
  if (def && def !== plan.model) return { ...plan, model: def }
  if (brand.aiProvider !== 'auto') return null
  const rest = AUTO_ORDER.slice(AUTO_ORDER.indexOf(plan.provider) + 1)
  return planAi(brand, cfg, p => rest.includes(p) && ready(p))
}

export interface AiWrite {
  copy: CopyResult
  plan: AiPlan // the one that wrote it
  firstError?: string // why the first choice did not
}

/** Any AI call with one more try on a fallback model when the chosen one is busy or down. */
export async function withFallback<T>(
  plan: AiPlan, brand: Brand, cfg: AiConfig, run: (p: AiPlan) => Promise<T>, ready: (p: AiProvider) => boolean = providerReady,
): Promise<{ value: T; plan: AiPlan; firstError?: string }> {
  try {
    return { value: await run(plan), plan }
  } catch (err) {
    const next = isPassingError(err) ? fallbackPlan(plan, brand, cfg, ready) : null
    if (!next) throw err
    try {
      return { value: await run(next), plan: next, firstError: aiErrorText(err) }
    } catch (err2) {
      throw new Error(`${aiErrorText(err)}; cadangan ${providerLabel(next.provider)} (${next.model}) juga gagal: ${aiErrorText(err2)}`)
    }
  }
}

/** aiCopy with one more try on a fallback model when the chosen one is busy or down. */
export async function aiCopyWithFallback(
  source: Pick<PostSource, 'ocr' | 'text'>, brand: Brand, img: Image | null, plan: AiPlan, cfg: AiConfig, lang: CopyLang = brand.copyLang,
): Promise<AiWrite> {
  const w = await withFallback(plan, brand, cfg, p => aiCopy(source, brand, img, p, lang))
  return { copy: w.value, plan: w.plan, ...(w.firstError ? { firstError: w.firstError } : {}) }
}

/** A short reason for the notes when the AI call fails. */
export function aiErrorText(err: unknown): string {
  if (err instanceof AiHttpError) {
    const who = providerLabel(err.provider)
    const keyName = err.provider === 'gemini' ? 'GEMINI_API_KEY' : 'NVIDIA_API_KEY'
    if (err.status === 401 || /API_KEY_INVALID|API key not valid/i.test(err.detail)) return `kunci ${keyName} tidak valid`
    if (err.status === 402) return `kredit ${who} habis`
    if (err.status === 403) return `kunci ${who} tidak punya akses ke model ini`
    if (err.status === 404) return `model tidak ditemukan di ${who} (cek nama model di Pengaturan)`
    if (err.status === 429) return `batas pemakaian ${who} tercapai, coba lagi nanti`
    if (err.status >= 500) return `server ${who} sedang bermasalah (HTTP ${err.status})`
    return `${who} menolak permintaan (HTTP ${err.status}${err.detail ? `: ${err.detail}` : ''})`
  }
  if (err instanceof Anthropic.AuthenticationError) return 'kunci/akun Anthropic tidak valid'
  if (err instanceof Anthropic.PermissionDeniedError) return 'akun tidak punya akses ke model ini'
  if (err instanceof Anthropic.RateLimitError) return 'batas pemakaian tercapai, coba lagi nanti'
  if (err instanceof Anthropic.APIConnectionError) return 'tidak bisa terhubung ke API'
  if (err instanceof Anthropic.APIError) return `API error ${err.status ?? ''}`.trim()
  return err instanceof Error ? err.message : String(err)
}
