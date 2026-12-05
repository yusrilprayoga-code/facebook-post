// Headlines and caption written by an AI service (optional), when the brand setting "AI" is on and the service
// has a key:
//   - Claude (Anthropic): `ant auth login` or ANTHROPIC_API_KEY, through the Anthropic SDK
//   - Gemini (Google): GEMINI_API_KEY, REST generateContent with a JSON schema
//   - NVIDIA (build.nvidia.com): NVIDIA_API_KEY, the OpenAI-style chat completions API
// All three get the same instructions, and their answers go through the same clean-up. Only the transport
// differs. On any problem the pipeline falls back to the offline writer.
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
import type { AiProvider, Brand, CopyResult, PostSource } from '../../shared/types'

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

/** What every service must return (before clean-up). */
interface RawCopy {
  headlines: string[]
  caption: string
  hashtags: string[]
  category: string
  label: string
}

const CopySchema = z.object({
  headlines: z.array(z.string()),
  caption: z.string(),
  hashtags: z.array(z.string()),
  category: z.string(),
  label: z.string(),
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

function systemPrompt(brand: Brand): string {
  const cats = CATEGORIES.map(c => c.id).join(', ')
  return [
    `Kamu penulis judul dan caption untuk halaman Facebook "${brand.pageName}" (${brand.pageUrl}), halaman berita ringan, viral, dan info unik berbahasa Indonesia.`,
    'Dari gambar dan teks sumber yang diberikan, tulis judul untuk dicetak di atas gambar dan caption postingan.',
    '',
    'Aturan:',
    '- Tulis dengan kata-katamu sendiri. Jangan menyalin kalimat sumber kata per kata; ubah susunan dan pilihan kata, tapi fakta tetap sama.',
    '- Jangan menambah fakta, angka, nama, atau klaim yang tidak ada di sumber atau tidak terlihat di gambar.',
    '- Judul: 6 sampai 16 kata, gaya judul berita viral Indonesia yang menarik tapi tidak menyesatkan. Huruf kapital di awal setiap kata, kecuali kata tugas di, ke, dari, dan, yang, untuk, pada, dengan, atau. Tanpa titik di akhir.',
    '- Tandai 1 atau 2 frasa terpenting di tiap judul dengan bintang, contoh: *288 Meter*.',
    '- Buat 5 judul dengan gaya berbeda: lugas, dengan kata pembuka singkat (contoh "Gemas!"), dengan reaksi di akhir, susunan dibalik, dan versi paling ringkas.',
    `- Caption: 2 sampai 4 kalimat santai yang menjelaskan isi gambar, lalu satu ajakan berkomentar. ${brand.emoji ? 'Boleh 1 sampai 3 emoji.' : 'Tanpa emoji.'} Pisahkan paragraf dengan baris kosong. Jangan tulis hashtag di dalam caption.`,
    `- hashtags: 3 sampai 6 hashtag huruf kecil tanpa spasi, selalu termasuk ${brand.hashtags.join(' ') || '#' + brand.pageName}.`,
    `- category: salah satu dari ${cats}.`,
    '- label: satu kata kapital untuk label kategori di gambar, contoh KUCING, WISATA, INFO.',
    '- Tulisan logo atau watermark di gambar bukan bagian dari isi berita; jangan jadikan bahan judul.',
  ].join('\n')
}

/** Gemini and NVIDIA models get the answer format spelled out (Claude gets it as a schema through the SDK). */
function jsonFormat(): string {
  return [
    '',
    'Jawab HANYA dengan satu objek JSON, tanpa teks lain dan tanpa ```, dengan kunci persis seperti ini:',
    '{"headlines": ["judul 1", "judul 2", "judul 3", "judul 4", "judul 5"], "caption": "…", "hashtags": ["#…"], "category": "…", "label": "…"}',
  ].join('\n')
}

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
    category: { type: 'string', enum: CATEGORIES.map(c => c.id) },
    label: { type: 'string' },
  },
  required: ['headlines', 'caption', 'hashtags', 'category', 'label'],
}

// ---------- answers ----------

/** Reads the JSON object out of a model's answer: drops <think> blocks and ``` fences, tolerates text around it. */
export function parseCopyJson(text: string): RawCopy {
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
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const list = (v: unknown): string[] => (Array.isArray(v) ? v : typeof v === 'string' && v ? [v] : []).map(x => String(x ?? '').trim()).filter(Boolean)
  const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')
  const out: RawCopy = {
    headlines: list(o.headlines),
    caption: str(o.caption),
    // "#a #b" as one string is common too
    hashtags: list(o.hashtags).flatMap(s => s.split(/[\s,]+/)).filter(Boolean),
    category: str(o.category),
    label: str(o.label),
  }
  if (!out.headlines.length) throw new Error('Jawaban AI kosong.')
  return out
}

function finishCopy(out: RawCopy, brand: Brand): CopyResult {
  const tags = [...new Set([...brand.hashtags, ...out.hashtags].map(normalizeTag).filter(Boolean))].slice(0, 6)
  // hashtags live in their own field; drop any the model still put at the end of the caption
  const caption = out.caption.trim().replace(/(\s*#[\p{L}\p{N}_]+)+\s*$/u, '').trim()
  const category = CATEGORIES.some(c => c.id === out.category) ? out.category : 'umum'
  return {
    headlines: out.headlines.map(h => autoMark(h.trim().replace(/[.]$/, ''))).filter(Boolean).slice(0, 6),
    caption,
    hashtags: tags,
    category,
    label: (out.label || 'INFO').trim().toUpperCase().slice(0, 18),
    mode: 'ai',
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

async function writeWithClaude(plan: AiPlan, system: string, user: string, jpeg: Buffer | null): Promise<RawCopy> {
  const content: Anthropic.Beta.BetaContentBlockParam[] = []
  if (jpeg) content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: jpeg.toString('base64') } })
  content.push({ type: 'text', text: user })
  const res = await getClient().beta.messages.parse({
    model: plan.model,
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: plan.effort, format: betaZodOutputFormat(CopySchema) },
    system,
    messages: [{ role: 'user', content }],
  })
  if (res.stop_reason === 'refusal') throw new Error('Claude menolak permintaan ini.')
  const out = res.parsed_output
  if (!out || !out.headlines.length) throw new Error('Jawaban AI kosong.')
  return out
}

interface GeminiResponse {
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[]
  promptFeedback?: { blockReason?: string }
}

async function writeWithGemini(plan: AiPlan, system: string, user: string, jpeg: Buffer | null): Promise<RawCopy> {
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
    generationConfig: { responseMimeType: 'application/json', responseJsonSchema: COPY_JSON_SCHEMA, maxOutputTokens: 16384, ...thinking },
  }, 90_000) as GeminiResponse
  if (data.promptFeedback?.blockReason) throw new Error(`Gemini menolak permintaan ini (${data.promptFeedback.blockReason})`)
  const cand = data.candidates?.[0]
  const text = (cand?.content?.parts ?? []).filter(p => !p.thought && typeof p.text === 'string').map(p => p.text).join('')
  if (!text.trim()) throw new Error(`Gemini tidak memberi jawaban${cand?.finishReason ? ` (${cand.finishReason})` : ''}`)
  return parseCopyJson(text)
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

async function writeWithNvidia(plan: AiPlan, system: string, user: string, jpeg: Buffer | null): Promise<RawCopy> {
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
  return parseCopyJson(text)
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

export async function aiCopy(source: Pick<PostSource, 'ocr' | 'text'>, brand: Brand, img: Image | null, plan: AiPlan): Promise<CopyResult> {
  const system = systemPrompt(brand)
  const user = userText(source)
  let raw: RawCopy
  if (plan.provider === 'claude') raw = await writeWithClaude(plan, system, user, img ? await jpegFor(img, 1280, 88) : null)
  else if (plan.provider === 'gemini') raw = await writeWithGemini(plan, system + jsonFormat(), user, img ? await jpegFor(img, 1280, 85) : null)
  else raw = await writeWithNvidia(plan, system + jsonFormat(), user, img ? await jpegFor(img, 896, 80) : null)
  return finishCopy(raw, brand)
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
