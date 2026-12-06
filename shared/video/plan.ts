// The video plan without AI: scenes from the post's headline and caption, product ideas from the topic,
// a TikTok caption, and the timing. Also the rules both writers share (product scene, normalising).
import { normalizeTag } from '../brand'
import { autoMark, cleanText, detectLang, sentences } from '../copy'
import { stripMarks } from '../render/text'
import type { Brand, PostDoc } from '../types'
import { SENSITIVE_WORDS, TOPICS } from './topics'
import type { TopicPack } from './topics'
import type { Caption, CartEdit, CartMusic, CartTracks, CartVideo, Clip, OverlayCard, ProductIdea, SceneKind, ShootFormat, ShootPlan, Shot, VideoDoc, VideoScene, VideoStyle } from './types'
import { normalizeEdit, normalizeMarks, segmentsOf, timelineLength } from './timeline'
import { PALETTES, SCENE_KINDS, SHOOT_FORMATS } from './types'

export const FPS = 12 // stop motion: every drawing is held for two frames of the 24 fps file
export const WIPE = 6 // frames of the torn-page cut between two scenes

export const LIMITS = { scenes: 9, text: 180, big: 24, vo: 400, ideas: 5, keywords: 4, caption: 2200, hashtags: 8, shots: 8, see: 240, say: 400, card: 120, cards: 12, clips: 8 }

// ---------- text ----------

/** Emoji have no glyphs in the video fonts (they would print as boxes). */
export function stripEmoji(s: string): string {
  return String(s ?? '')
    .replace(/\p{Extended_Pictographic}/gu, '')
    .replace(/[\u{1F3FB}-\u{1F3FF}‍️⃣]/gu, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/ +([,.!?])/g, '$1')
    .trim()
}

export const plain = (s: string): string => stripMarks(s).replace(/\s+/g, ' ').trim()
export const wordCount = (s: string): number => plain(s).split(' ').filter(Boolean).length

/** The post's copy in Indonesian when it has it (TikTok Shop Indonesia speaks Indonesian). */
export function indonesianCopy(post: PostDoc): { headline: string; options: string[]; caption: string; label: string; lang: 'id' | 'en' } {
  if ((post.lang ?? 'id') === 'en' && post.alt?.lang === 'id') {
    return { headline: post.alt.headline, options: post.alt.headlineOptions, caption: post.alt.caption, label: post.alt.label, lang: 'id' }
  }
  return { headline: post.headline, options: post.headlineOptions, caption: post.caption, label: post.label, lang: post.lang ?? 'id' }
}

function postText(post: PostDoc): string {
  return [post.headline, post.caption, post.alt?.headline, post.alt?.caption, post.source.text, post.source.ocr]
    .filter(Boolean)
    .map(s => stripMarks(String(s)))
    .join(' ')
}

const norm = (s: string) => ` ${s.toLocaleLowerCase('id-ID').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `

// ---------- topic ----------

// words that come up around any animal: they count for half ("kucing liar" is still about a cat)
const WEAK_WORDS = new Set(['hewan', 'binatang', 'liar', 'langka', 'spesies', 'endemik', 'animal', 'animals', 'species', 'wildlife', 'fenomena'])

/** How often a word (or phrase) stands on its own in a normalised text. */
function occurrences(t: string, w: string): number {
  let n = 0
  for (let at = t.indexOf(` ${w} `); at >= 0; at = t.indexOf(` ${w} `, at + w.length + 1)) n++
  return n
}

/**
 * The topic pack whose words the text uses most: a phrase counts double, a word that is everywhere counts half,
 * and a word said again counts again (three times at most), so a post that keeps saying "kucing" is about cats.
 */
export function detectTopic(text: string): TopicPack {
  const t = norm(text)
  let best = TOPICS.find(p => p.id === 'umum') as TopicPack
  let score = 0
  for (const pack of TOPICS) {
    let s = 0
    for (const w of pack.words) {
      const n = occurrences(t, w)
      if (n) s += (w.includes(' ') ? 2 : WEAK_WORDS.has(w) ? 0.5 : 1) * Math.min(3, n)
    }
    if (s > score) {
      score = s
      best = pack
    }
  }
  return best
}

export function topicById(id: string): TopicPack | undefined {
  return TOPICS.find(p => p.id === id)
}

export function isSensitive(text: string): boolean {
  const t = norm(text)
  return SENSITIVE_WORDS.some(w => t.includes(` ${w} `))
}

// ---------- scenes ----------

const NUMBER = /(\d[\d.,]*)\s?(%|°\s?C\b|(?:meter|km|kilometer|cm|mm|kg|ton|kiloton|megaton|gram|tahun|bulan|minggu|hari|jam|menit|detik|persen|juta|ribu|miliar|triliun|derajat|spesies|ekor|orang|kali|lantai|mil)\b)/i

/** The first "number + unit" in a sentence, for the big stamp: "48 tahun", "23 kiloton". */
export function bigNumber(s: string): string {
  const m = NUMBER.exec(stripMarks(s))
  if (!m) return ''
  const unit = (m[2] ?? '').replace(/\s+/g, '')
  return unit === '%' || /°/.test(unit) ? `${m[1]}${unit.replace('c', 'C')}` : `${m[1]} ${unit.toLowerCase()}`
}

function shorten(s: string, maxWords: number): string {
  const words = s.split(/\s+/).filter(Boolean)
  if (words.length <= maxWords) return s
  // end at a comma when there is one late enough, otherwise after maxWords words
  const head = words.slice(0, maxWords).join(' ')
  const comma = head.lastIndexOf(',')
  if (comma > head.length * 0.55) return `${head.slice(0, comma)}.`
  return `${head.replace(/[,;:]$/, '')}…`
}

const scene = (kind: SceneKind, text: string, vo = plain(text), big = ''): VideoScene => ({ kind, text, big, vo, seconds: 0 })

const TRAIL = /[.,!?:;…]+$/

/**
 * One highlighted phrase for a strip of text: what autoMark picks (a number, a strong word, a known subject),
 * else the subject in front of "ini"/"itu" ("*Bayi Gajah* Ini ..."), else the longest word.
 */
export function markOne(text: string): string {
  if (text.includes('*')) return text
  const auto = autoMark(text, 1)
  if (auto.includes('*')) return auto
  const words = text.split(' ')
  const at = words.findIndex((w, i) => i > 0 && i <= 3 && /^(ini|itu)$/i.test(w.replace(TRAIL, '')))
  if (at > 0 && !TRAIL.test(words[at - 1] ?? '')) return [`*${words.slice(0, at).join(' ')}*`, ...words.slice(at)].join(' ')
  const len = (w: string) => w.replace(/[^\p{L}\p{N}]/gu, '').length
  let best = -1
  words.forEach((w, i) => {
    if (len(w) >= 5 && (best < 0 || len(w) > len(words[best] ?? ''))) best = i
  })
  if (best < 0) return text
  return words.map((w, i) => {
    if (i !== best) return w
    const tail = TRAIL.exec(w)?.[0] ?? ''
    return `*${w.slice(0, w.length - tail.length)}*${tail}`
  }).join(' ')
}

/** Scenes from the post: the shortest strong headline, up to three facts from the caption, the caption's question. */
export function offlineScenes(post: PostDoc): { scenes: VideoScene[]; question: string; facts: string[] } {
  const copy = indonesianCopy(post)
  const options = [copy.headline, ...copy.options].map(stripEmoji).filter(Boolean)
  const strong = options.filter(h => wordCount(h) >= 5).sort((a, b) => wordCount(a) - wordCount(b))
  const title0 = strong[0] ?? options[0] ?? 'Fakta unik hari ini'
  const title = markOne(title0)

  const body = stripEmoji(copy.caption.replace(/(^|\s)#[\p{L}\p{N}_]+/gu, ' ')).replace(/\s*\n\s*/g, ' ')
  const all = sentences(body)
  const question = [...all].reverse().find(s => /\?$/.test(s)) ?? ''
  let facts = all.filter(s => !/\?$/.test(s) && wordCount(s) >= 4)
  if (facts.length < 2) {
    // a thin caption: add sentences from the source, when it is in the same language
    const src = cleanText([post.source.text, post.source.ocr].filter(Boolean).join('. '))
    if (src && detectLang(src) === copy.lang) {
      for (const s of sentences(src)) if (wordCount(s) >= 5 && !facts.some(f => norm(f) === norm(s))) facts.push(s)
    }
  }
  facts = facts.slice(0, 3).map(f => shorten(f, 20))

  const scenes: VideoScene[] = [scene('judul', title)]
  let numbered = false
  for (const f of facts) {
    const big = numbered ? '' : bigNumber(f)
    if (big) {
      numbered = true
      scenes.push(scene('angka', f, f, big))
    } else {
      scenes.push(scene('fakta', markOne(f), f))
    }
  }
  if (scenes.length === 1) scenes.push(scene('zoom', 'Coba lihat *detailnya* baik-baik.'))
  const close = question || 'Kamu baru tahu juga nggak?'
  scenes.push(scene('tutup', close, question ? `${question} Tulis di komentar, ya.` : 'Kamu baru tahu juga nggak? Tulis di komentar, ya.'))
  return { scenes, question, facts }
}

/** Pick the product of the cart video, or none (-1). The fact video never changes with it. */
export function chooseIdea<T extends Pick<VideoDoc, 'ideas' | 'chosen' | 'product'>>(doc: T, index: number): T {
  const i = Number.isInteger(index) && index >= 0 && index < doc.ideas.length ? index : -1
  if (i < 0) return { ...doc, chosen: -1 }
  const idea = doc.ideas[i] as ProductIdea
  // the same idea again keeps a name the creator edited
  const name = doc.chosen === i && doc.product.name ? doc.product.name : idea.product
  return { ...doc, chosen: i, product: { name } }
}

// ---------- captions ----------

export function tiktokHashtags(tags: string[], brand: Brand): string[] {
  return [...new Set([...tags, ...brand.hashtags].map(normalizeTag).filter(Boolean))].slice(0, 5)
}

/** The fact video's caption to paste in TikTok: text, photo credit, hashtags. No cart: this video has none. */
export function fullTiktokCaption(doc: Pick<VideoDoc, 'caption' | 'hashtags'> & { style?: Pick<VideoStyle, 'credit'> }): string {
  return [doc.caption.trim(), doc.style?.credit ?? '', doc.hashtags.join(' ')].filter(Boolean).join('\n\n')
}

/** The cart video's caption: the script's caption, a pointer to the cart, hashtags. */
export function cartCaption(doc: Pick<VideoDoc, 'shoot' | 'hashtags'>, emoji = true): string {
  return [doc.shoot.caption.trim(), `${emoji ? '🛒 ' : ''}Produknya ada di keranjang kuning.`, doc.hashtags.join(' ')].filter(Boolean).join('\n\n')
}

// ---------- timing ----------

const MIN_SECONDS: Record<SceneKind, number> = { judul: 2.6, fakta: 3, angka: 2.8, zoom: 2.8, tanggal: 2.8, daftar: 3.4, tutup: 2.6 }

/** Long enough to read the text (about 3 words a second) and to say the voice-over line (a bit slower). */
export function autoSeconds(s: VideoScene): number {
  const read = wordCount(s.text) / 3.2 + (s.big ? 0.4 : 0) + 0.9
  const speak = wordCount(s.vo) / 2.8 + 0.4
  return Math.round(Math.min(7, Math.max(read, speak, MIN_SECONDS[s.kind])) * 10) / 10
}

export function sceneSeconds(s: VideoScene): number {
  return s.seconds > 0 ? Math.min(12, Math.max(1.5, s.seconds)) : autoSeconds(s)
}

export interface TimedScene { index: number; start: number; frames: number }

/**
 * Frames per scene at FPS. Each cut is a torn-page wipe of WIPE frames: the next scene starts under the page
 * that is pulled away, so scenes after the first get WIPE extra frames and the total stays the sum of the seconds.
 */
export function timeline(scenes: VideoScene[]): { items: TimedScene[]; frames: number; seconds: number } {
  const items: TimedScene[] = []
  let start = 0
  scenes.forEach((s, index) => {
    const frames = Math.max(WIPE + 6, Math.round(sceneSeconds(s) * FPS)) + (index > 0 ? WIPE : 0)
    items.push({ index, start, frames })
    start += frames - WIPE
  })
  const last = items[items.length - 1]
  const frames = last ? last.start + last.frames : 0
  return { items, frames, seconds: frames / FPS }
}

export function clock(sec: number): string {
  const s = Math.max(0, Math.round(sec))
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

/** The voice-over script with times, for the .txt next to the video. */
export function voScript(scenes: VideoScene[]): string {
  const { items } = timeline(scenes)
  return items.map(({ index, start, frames }) => {
    const s = scenes[index] as VideoScene
    const from = (start + (index > 0 ? WIPE / 2 : 0)) / FPS
    const label = SCENE_KINDS.find(k => k.id === s.kind)?.label ?? s.kind
    return `${clock(from)}–${clock((start + frames) / FPS)}  [${label}] ${s.vo || plain(s.text)}`
  }).join('\n')
}

// ---------- the whole plan ----------

export function defaultStyle(post: PostDoc, brand: Brand): VideoStyle {
  return { palette: 'kertas', photo: 'warna', sfx: true, handle: `@${brand.pageName}`, credit: post.credit || '' }
}

export type PlanFields = Pick<VideoDoc, 'mode' | 'topic' | 'topicId' | 'sensitive' | 'tag' | 'scenes' | 'ideas' | 'chosen' | 'caption' | 'hashtags' | 'notes'>

export function stampTag(label: string): string {
  const l = stripEmoji(label).toUpperCase().trim()
  return !l || l === 'INFO' || l === 'UMUM' ? 'FAKTA UNIK' : l.slice(0, 18)
}

/** Everything without AI. A sensitive topic gets no product. */
export function offlinePlan(post: PostDoc, brand: Brand): PlanFields {
  const text = postText(post)
  const topic = detectTopic(text)
  const sensitive = isSensitive(text)
  const copy = indonesianCopy(post)
  const { scenes, question, facts } = offlineScenes(post)
  const notes: string[] = []
  if (copy.lang === 'en') notes.push('Post ini belum punya versi bahasa Indonesia, jadi naskah offline ikut bahasa Inggris. Tulis dengan AI untuk naskah bahasa Indonesia yang santai.')
  if (sensitive) notes.push('Topiknya sensitif (bencana, perang, atau korban), jadi tidak ada produk untuk video keranjang. Pilih produk hanya kalau memang pantas.')
  const lead = facts[0] ?? plain(scenes[0]?.text ?? '')
  const caption = [lead, question || 'Kamu baru tahu juga nggak?'].filter(Boolean).join(' ')
  return {
    mode: 'offline',
    topic: topic.label,
    topicId: topic.id,
    sensitive,
    tag: stampTag(copy.label),
    scenes,
    ideas: topic.ideas.slice(0, 4),
    chosen: sensitive ? -1 : 0,
    caption,
    hashtags: tiktokHashtags(topic.tags, brand),
    notes,
  }
}

export function emptyShoot(): ShootPlan {
  return { format: 'demo', mode: 'offline', product: '', keyword: '', question: '', shots: [], caption: '', createdAt: '' }
}

export function emptyCart(): CartVideo {
  return { clips: [], cards: [], renders: [], auto: { trim: true, loud: true, subs: true } }
}

/** A plan's fields as a whole document (no script yet: the server writes one for the chosen product). */
export function docFromPlan(id: string, plan: PlanFields, style: VideoStyle, now = new Date().toISOString()): VideoDoc {
  const name = plan.chosen >= 0 ? plan.ideas[plan.chosen]?.product ?? '' : ''
  return { postId: id, createdAt: now, updatedAt: now, ...plan, product: { name }, style, renders: [], shoot: emptyShoot(), cart: emptyCart() }
}

export function newVideoDoc(post: PostDoc, brand: Brand, now = new Date().toISOString()): VideoDoc {
  return docFromPlan(post.id, offlinePlan(post, brand), defaultStyle(post, brand), now)
}

// ---------- normalising (stored files and edits) ----------

const KINDS = new Set(SCENE_KINDS.map(k => k.id))
const FORMATS = new Set(SHOOT_FORMATS.map(f => f.id))
const str = (v: unknown, max: number) => (typeof v === 'string' ? v : '').slice(0, max)
const num = (v: unknown, lo: number, hi: number, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d)

export function normalizeScene(raw: Partial<VideoScene> | null | undefined): VideoScene | null {
  if (!raw || typeof raw !== 'object') return null
  const kind = KINDS.has(raw.kind as SceneKind) ? (raw.kind as SceneKind) : 'fakta'
  let text = stripEmoji(str(raw.text, LIMITS.text))
  // a list keeps its lines (at most six), the other kinds are one paragraph with forced breaks allowed
  if (kind === 'daftar') text = text.split('\n').map(l => l.replace(/^\s*[-•*✓✔]\s*/, '').trim()).filter(Boolean).slice(0, 6).join('\n')
  const big = kind === 'angka' || kind === 'tanggal' ? stripEmoji(str(raw.big, LIMITS.big)) : ''
  if (!text && !big) return null
  const seconds = Math.round(num(raw.seconds, 0, 12) * 10) / 10
  return { kind, text, big, vo: str(raw.vo, LIMITS.vo).trim(), seconds }
}

export function normalizeIdea(raw: Partial<ProductIdea> | null | undefined): ProductIdea | null {
  if (!raw || typeof raw !== 'object') return null
  const product = stripEmoji(str(raw.product, 60))
  if (!product) return null
  const keywords = (Array.isArray(raw.keywords) ? raw.keywords : []).map(k => str(k, 60).trim()).filter(Boolean).slice(0, LIMITS.keywords)
  return {
    product,
    keywords,
    bridge: stripEmoji(str(raw.bridge, LIMITS.text)) || `Ada ${product.toLowerCase()} yang nyambung banget sama ini.`,
    why: str(raw.why, 240).trim(),
    audience: str(raw.audience, 160).trim(),
    caution: str(raw.caution, 240).trim(),
    ...(FORMATS.has(raw.format as ShootFormat) ? { format: raw.format as ShootFormat } : {}),
    ...(typeof raw.fromShelf === 'string' && /^[a-z0-9]{4,24}$/.test(raw.fromShelf) ? { fromShelf: raw.fromShelf } : {}),
  }
}

export function normalizeStyle(raw: Partial<VideoStyle> | null | undefined, fallback: VideoStyle): VideoStyle {
  const r = raw ?? {}
  return {
    palette: PALETTES.some(p => p.id === r.palette) ? (r.palette as VideoStyle['palette']) : fallback.palette,
    photo: r.photo === 'cetak' || r.photo === 'warna' ? r.photo : fallback.photo,
    sfx: typeof r.sfx === 'boolean' ? r.sfx : fallback.sfx,
    handle: stripEmoji(str(r.handle ?? fallback.handle, 40)),
    credit: stripEmoji(str(r.credit ?? fallback.credit, 80)),
  }
}

export function normalizeShot(raw: Partial<Shot> | null | undefined): Shot | null {
  if (!raw || typeof raw !== 'object') return null
  const shot: Shot = {
    title: stripEmoji(str(raw.title, 60)) || 'Shot',
    seconds: Math.round(num(raw.seconds, 1, 30, 5) * 10) / 10,
    see: str(raw.see, LIMITS.see).trim(),
    say: str(raw.say, LIMITS.say).trim(),
    text: stripEmoji(str(raw.text, LIMITS.card)),
  }
  return shot.see || shot.say || shot.text ? shot : null
}

export function normalizeShoot(raw: Partial<ShootPlan> | null | undefined): ShootPlan {
  const r = raw && typeof raw === 'object' ? raw : {}
  return {
    format: FORMATS.has(r.format as ShootFormat) ? (r.format as ShootFormat) : 'demo',
    mode: r.mode === 'ai' ? 'ai' : 'offline',
    product: str(r.product, 60),
    keyword: stripEmoji(str(r.keyword, 60)).trim(),
    question: stripEmoji(str(r.question, 200)),
    shots: (Array.isArray(r.shots) ? r.shots : []).map(normalizeShot).filter((s): s is Shot => !!s).slice(0, LIMITS.shots),
    caption: str(r.caption, LIMITS.caption),
    createdAt: str(r.createdAt, 40),
  }
}

export function normalizeCard(raw: Partial<OverlayCard> | null | undefined): OverlayCard | null {
  if (!raw || typeof raw !== 'object') return null
  const text = stripEmoji(str(raw.text, LIMITS.card)).trim()
  if (!text) return null
  return {
    text,
    start: Math.round(num(raw.start, 0, 600) * 10) / 10,
    seconds: Math.round(num(raw.seconds, 0.5, 30, 3) * 10) / 10,
    place: raw.place === 'bawah' ? 'bawah' : 'atas',
  }
}

const CLIP_ID = /^[a-f0-9]{8,24}$/
export const CLIP_EXTS = ['mp4', 'mov', 'm4v', 'webm', 'mkv']

/** Time ranges inside 0..max, sorted, at least 0.1 s each. */
function normalizeRanges(raw: unknown, max: number): Array<[number, number]> | undefined {
  if (!Array.isArray(raw)) return undefined
  const out = raw
    .filter((r): r is [number, number] => Array.isArray(r) && typeof r[0] === 'number' && typeof r[1] === 'number')
    .map(([a, b]) => [Math.max(0, Math.min(max, a)), Math.max(0, Math.min(max, b))] as [number, number])
    .filter(([a, b]) => b - a >= 0.1)
    .sort((x, y) => x[0] - y[0])
    .slice(0, 400)
  return out.length ? out : undefined
}

export function normalizeCaptions(raw: unknown, max: number): Caption[] | undefined {
  if (!Array.isArray(raw)) return undefined
  const out = raw
    .filter((c): c is Caption => !!c && typeof c === 'object' && typeof (c as Caption).start === 'number' && typeof (c as Caption).end === 'number')
    .map(c => ({ start: Math.max(0, Math.min(max, c.start)), end: Math.max(0, Math.min(max, c.end)), text: stripEmoji(str(c.text, 120)).trim() }))
    .filter(c => c.text && c.end > c.start)
    .sort((a, b) => a.start - b.start)
    .slice(0, 600)
  return out
}

export function normalizeClip(raw: Partial<Clip> | null | undefined): Clip | null {
  if (!raw || typeof raw !== 'object' || !CLIP_ID.test(String(raw.id)) || !CLIP_EXTS.includes(String(raw.ext))) return null
  const seconds = num(raw.seconds, 0, 3600)
  const keep = normalizeRanges(raw.keep, seconds)
  const words = normalizeCaptions(raw.words, seconds)
  return {
    ...(keep ? { keep } : {}),
    ...(words ? { words } : {}),
    id: String(raw.id),
    ext: String(raw.ext),
    name: str(raw.name, 120) || `klip.${raw.ext}`,
    seconds,
    width: Math.round(num(raw.width, 0, 10000)),
    height: Math.round(num(raw.height, 0, 10000)),
    audio: raw.audio === true,
    hdr: raw.hdr === true,
    bytes: Math.round(num(raw.bytes, 0, 1e11)),
  }
}

export function normalizeCart(raw: Partial<CartVideo> | null | undefined): CartVideo {
  const r = raw && typeof raw === 'object' ? raw : {}
  const auto = r.auto && typeof r.auto === 'object' ? r.auto : ({} as Partial<CartVideo['auto']>)
  const clips = (Array.isArray(r.clips) ? r.clips : []).map(normalizeClip).filter((c): c is Clip => !!c).slice(0, LIMITS.clips)
  return {
    clips,
    cards: (Array.isArray(r.cards) ? r.cards : []).map(normalizeCard).filter((c): c is OverlayCard => !!c).slice(0, LIMITS.cards),
    renders: (Array.isArray(r.renders) ? r.renders : []).filter(x => x && typeof x.file === 'string').slice(0, 20),
    auto: { trim: auto.trim !== false, loud: auto.loud !== false, subs: auto.subs !== false },
    edit: normalizeEdit(r.edit, clips),
    music: normalizeMusic(r.music),
    tracks: normalizeTracks(r.tracks),
    marks: normalizeMarks(r.marks),
  }
}

/** The lanes switched off as a whole: all on unless stored otherwise. */
export function normalizeTracks(raw: unknown): CartTracks {
  const t = raw && typeof raw === 'object' ? (raw as Partial<CartTracks>) : {}
  return { videoMuted: t.videoMuted === true, musicMuted: t.musicMuted === true, textHidden: t.textHidden === true }
}

export const MUSIC_EXTS = ['mp3', 'm4a', 'aac', 'wav', 'ogg']

export function normalizeMusic(raw: unknown): CartMusic | null {
  if (!raw || typeof raw !== 'object') return null
  const m = raw as Partial<CartMusic>
  if (typeof m.id !== 'string' || !/^[a-f0-9]{8,24}$/.test(m.id) || !MUSIC_EXTS.includes(String(m.ext))) return null
  const seconds = num(m.seconds, 0, 3600)
  if (seconds <= 0) return null
  return { id: m.id, ext: String(m.ext), name: str(m.name, 120) || `musik.${m.ext}`, seconds, volume: typeof m.volume === 'number' && Number.isFinite(m.volume) ? Math.max(0, Math.min(1.5, m.volume)) : 0.25 }
}

/** Seconds of the cart video: its timeline (the edited one, else the clips one after another, silences cut when trimming is on). */
export function cartSeconds(cart: Pick<CartVideo, 'clips'> & { auto?: Pick<CartVideo['auto'], 'trim'>; edit?: CartEdit | null }): number {
  return timelineLength(segmentsOf(cart))
}

/**
 * The script's on-screen texts as cards, spread over the footage: each shot's share of the script's time,
 * scaled to how long the footage really is (or to the script when nothing is uploaded yet).
 */
export function cardsFromShots(shots: Shot[], total = 0): OverlayCard[] {
  const planned = shots.reduce((a, s) => a + s.seconds, 0) || 1
  const k = total > 0 ? total / planned : 1
  const out: OverlayCard[] = []
  let t = 0
  shots.forEach((s, i) => {
    const len = s.seconds * k
    if (s.text.trim()) {
      out.push({
        text: s.text.trim(),
        start: Math.round((t + Math.min(0.3, len * 0.1)) * 10) / 10,
        seconds: Math.round(Math.max(1.2, Math.min(len * 0.85, 6)) * 10) / 10,
        // the hook and the closing line sit high; the rest low, so the product in the middle stays clear
        place: i === 0 || i === shots.length - 1 ? 'atas' : 'bawah',
      })
    }
    t += len
  })
  return out.slice(0, LIMITS.cards)
}
