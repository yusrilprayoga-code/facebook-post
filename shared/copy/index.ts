// Offline copy writer: turns the source text (headline read from the picture, or the post text) into
// several headline options in our own wording, a caption with a call to action, and hashtags.
// No API needed. The AI writer (server/utils/ai.ts) returns the same shape when credentials exist.
import { normalizeTag } from '../brand'
import { chance, hashString, mulberry32, pick, shuffle } from '../random'
import type { Rng } from '../random'
import { stripMarks } from '../render/text'
import type { Brand, CopyLang, CopyResult, PostSource } from '../types'
import {
  ACRONYMS, CATEGORIES, MOMEN_SUBJECTS, POWER_WORDS, PROPER, PURPOSE_WORDS, SINONIM, SITUATIONAL, SMALL_WORDS, STOPWORDS, SUBJECTS,
} from './kamus'
import type { CategoryPack } from './kamus'

// ---------- text clean-up ----------

/** Removes links, hashtags, emoji, page suffixes and OCR crumbs; ALL CAPS becomes lower case. */
export function cleanText(raw: string): string {
  let t = String(raw ?? '')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[#@][\p{L}\p{N}_]+/gu, ' ')
    .replace(/\p{Extended_Pictographic}/gu, ' ')
    .replace(/[‍️]/g, '')
    .replace(/\s*[|·]\s*facebook\s*$/i, '')
    .replace(/(baca selengkapnya|lihat selengkapnya|see more|selengkapnya)\W*$/i, '')
    .replace(/[“”«»„]/g, '"')
    .replace(/[‘’`]/g, '\'')
    .replace(/[—–]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
  // OCR crumbs: tokens with no letter/digit, stray single letters
  t = t.split(' ').filter(w => /[\p{L}\p{N}]/u.test(w) && !(/^[\p{L}]$/u.test(w))).join(' ')
  const letters = t.replace(/[^\p{L}]/gu, '')
  const upper = letters.replace(/[^\p{Lu}]/gu, '')
  if (letters.length > 8 && upper.length / letters.length > 0.7) t = t.toLocaleLowerCase('id-ID')
  return t.replace(/\s+([,.!?;:])/g, '$1').trim()
}

export function sentences(text: string): string[] {
  return text.split(/(?<=[.!?])\s+/).map(s => s.trim()).filter(s => s.length > 2)
}

/** The text to rewrite (main) and more context for the caption (extra). */
export function chooseSourceText(source: Pick<PostSource, 'ocr' | 'text'>): { main: string; extra: string } {
  const ocr = cleanText(source.ocr ?? '')
  const post = cleanText(source.text ?? '')
  const ocrOk = ocr.split(' ').length >= 4
  if (ocrOk) return { main: ocr, extra: post && similarity(post, ocr) < 0.6 ? post : '' }
  const ss = sentences(post)
  const main = ss[0] ?? post
  return { main: main.length > 180 ? `${main.slice(0, 177).replace(/\s+\S*$/, '')}` : main, extra: ss.slice(1, 3).join(' ') }
}

// ---------- words ----------

export function tokenize(s: string): string[] {
  return s.toLocaleLowerCase('id-ID').match(/[\p{L}\p{N}]+(?:[-'.,][\p{L}\p{N}]+)*|[.,!?;:()]/gu) ?? []
}

export function joinTokens(tokens: string[]): string {
  let out = ''
  for (const t of tokens) {
    if (/^[.,!?;:)]$/.test(t)) out += t
    else if (!out || out.endsWith('(')) out += t
    else out += ` ${t}`
  }
  return out.trim()
}

function contentWords(s: string): Set<string> {
  return new Set(tokenize(stripMarks(s)).filter(t => /\p{L}/u.test(t) && !STOPWORDS.has(t)))
}

/** Word overlap 0..1 (Jaccard on content words). */
export function similarity(a: string, b: string): number {
  const A = contentWords(a)
  const B = contentWords(b)
  if (!A.size && !B.size) return 1
  let inter = 0
  for (const w of A) if (B.has(w)) inter++
  return inter / (A.size + B.size - inter || 1)
}

const MAX_PHRASE = 4

/** Swap words/phrases for synonyms with probability p (at least one swap when possible). */
export function substitute(tokens: string[], rng: Rng, p: number): string[] {
  const out: string[] = []
  let swaps = 0
  let i = 0
  const spots: number[] = []
  while (i < tokens.length) {
    let matched = false
    for (let n = Math.min(MAX_PHRASE, tokens.length - i); n >= 1; n--) {
      const phrase = tokens.slice(i, i + n).join(' ')
      const alts = SINONIM[phrase]?.filter(a => a.toLocaleLowerCase('id-ID') !== phrase)
      if (SINONIM[phrase]) {
        if (alts?.length && chance(rng, p)) {
          out.push(...pick(rng, alts).split(' '))
          swaps++
        } else {
          if (alts?.length) spots.push(out.length)
          out.push(...tokens.slice(i, i + n))
        }
        i += n
        matched = true
        break
      }
    }
    if (!matched) out.push(tokens[i++] as string)
  }
  // nothing swapped but something could be: swap one
  if (!swaps && spots.length) {
    const at = pick(rng, spots)
    for (let n = MAX_PHRASE; n >= 1; n--) {
      const phrase = out.slice(at, at + n).join(' ')
      const alts = SINONIM[phrase]?.filter(a => a.toLocaleLowerCase('id-ID') !== phrase)
      if (alts?.length) {
        out.splice(at, n, ...pick(rng, alts).split(' '))
        break
      }
    }
  }
  return out
}

function restoreProper(s: string): string {
  let t = s
  const keys = Object.keys(PROPER).sort((a, b) => b.length - a.length)
  for (const k of keys) {
    const re = new RegExp(`(^|[^\\p{L}])${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=$|[^\\p{L}])`, 'giu')
    t = t.replace(re, (_m, pre: string) => `${pre}${PROPER[k]}`)
  }
  t = t.replace(/[\p{L}\p{N}]+/gu, w => (ACRONYMS.has(w.toLocaleLowerCase('id-ID')) ? w.toUpperCase() : w))
  return t
}

function capFirst(w: string): string {
  return w.replace(/^(\P{L}*)(\p{L})/u, (_m, a: string, b: string) => a + b.toLocaleUpperCase('id-ID'))
}

/** "Sadar kamera, kucing oren ini..." -> "Sadar Kamera, Kucing Oren Ini..." (PUEBI title case). */
export function titleCase(s: string): string {
  const words = s.trim().split(/\s+/)
  let prevEndsSentence = true
  const out = words.map((w) => {
    const bare = w.toLocaleLowerCase('id-ID').replace(/[^\p{L}\p{N}-]/gu, '')
    let r: string
    if (ACRONYMS.has(bare)) r = w.toUpperCase()
    else if (!prevEndsSentence && SMALL_WORDS.has(bare)) r = w.toLocaleLowerCase('id-ID')
    else {
      const lower = w.toLocaleLowerCase('id-ID')
      const parts = lower.split('-')
      // reduplication (senyum-senyum) capitalises both halves; other hyphens only the first
      r = parts.length === 2 && parts[0] === parts[1] ? parts.map(capFirst).join('-') : capFirst(lower)
    }
    prevEndsSentence = /[.!?:]$/.test(w)
    return r
  })
  return restoreProperTitle(out.join(' '))
}

function restoreProperTitle(s: string): string {
  // brand-style words (iPhone, TikTok...) keep their own casing even in a title
  let t = s
  for (const [k, v] of Object.entries(PROPER)) {
    if (/^\p{Lu}/u.test(v) && v.slice(1) === v.slice(1).toLocaleLowerCase('id-ID') && !v.includes(' ')) continue
    const re = new RegExp(`(^|[^\\p{L}])${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=$|[^\\p{L}])`, 'giu')
    t = t.replace(re, (_m, pre: string) => `${pre}${v}`)
  }
  return t
}

export function sentenceCase(s: string): string {
  const lower = s.toLocaleLowerCase('id-ID')
  const capped = lower.replace(/(^\s*|[.!?]\s+)(\p{L})/gu, (_m, a: string, b: string) => a + b.toLocaleUpperCase('id-ID'))
  return restoreProper(capped)
}

// ---------- category ----------

export function detectCategory(text: string): CategoryPack {
  const lower = ` ${tokenize(text).join(' ')} `
  let best = CATEGORIES[CATEGORIES.length - 1] as CategoryPack
  let bestScore = 0
  for (const c of CATEGORIES) {
    let score = 0
    for (const k of c.keywords) if (lower.includes(` ${k} `)) score += k.includes(' ') ? 2 : 1
    if (score > bestScore) {
      best = c
      bestScore = score
    }
  }
  return best
}

function labelFor(text: string, cat: CategoryPack): string {
  const lower = ` ${tokenize(text).join(' ')} `
  if (cat.id === 'hewan') {
    if (lower.includes(' kucing ') || lower.includes(' oren ')) return 'KUCING'
    if (lower.includes(' anjing ')) return 'ANJING'
  }
  return cat.label
}

// ---------- headlines ----------

function stripEndPunct(tokens: string[]): string[] {
  const t = tokens.slice()
  while (t.length && /^[.,;:]$/.test(t[t.length - 1] as string)) t.pop()
  return t
}

/** "Sadar kamera, X ..." -> "X ... saat sadar kamera". */
function reorder(tokens: string[]): string[] | null {
  const comma = tokens.indexOf(',')
  if (comma <= 0 || comma > 4) return null
  const first = tokens.slice(0, comma)
  const rest = stripEndPunct(tokens.slice(comma + 1)).filter(t => t !== '!' && t !== '?')
  if (rest.length < 4) return null
  const w0 = first[0] as string
  if (!(w0 in SITUATIONAL)) return null
  const conn = SITUATIONAL[w0]
  return [...rest, ...(conn ? [conn] : []), ...first]
}

/** Cut a purpose/result tail ("..., biar hasil fotonya estetik") for a punchier variant. */
function trimTail(tokens: string[]): string[] | null {
  for (let i = 6; i < tokens.length; i++) {
    if (PURPOSE_WORDS.has(tokens[i] as string) && i >= 6) return stripEndPunct(tokens.slice(0, i))
  }
  return null
}

/** For long texts: only the first clause ("X bangun Y di Z, ..." -> "X bangun Y di Z"). */
function firstClause(tokens: string[]): string[] | null {
  const comma = tokens.indexOf(',')
  if (comma < 5 || tokens.length - comma < 5 || joinTokens(tokens).length < 90) return null
  return tokens.slice(0, comma)
}

function momen(tokens: string[]): string[] | null {
  const r = reorder(tokens) ?? tokens
  if (!MOMEN_SUBJECTS.has(r[0] as string)) return null
  return ['momen', ...stripEndPunct(r)]
}

function finish(tokens: string[], endBang: boolean): string {
  let s = joinTokens(stripEndPunct(tokens))
  s = s.replace(/\s*[.]$/, '')
  if (endBang && !/[!?]$/.test(s)) s += '!'
  return titleCase(s)
}

function scoreHeadline(h: string, source: string): number {
  const d = 1 - similarity(h, source)
  const dScore = 1 - Math.min(1, Math.abs(d - 0.45) * 2.2)
  const len = stripMarks(h).length
  const lScore = len < 30 ? len / 30 : len > 110 ? Math.max(0, 1 - (len - 110) / 60) : 1
  const words = tokenize(h).filter(t => /\p{L}/u.test(t))
  const repeats = words.length - new Set(words).size
  return dScore * 0.6 + lScore * 0.4 - repeats * 0.08 - (d < 0.12 ? 1 : 0)
}

export function headlineVariants(text: string, seed: number, cat: CategoryPack, n = 6): string[] {
  const base = tokenize(text)
  if (!base.length) return []
  const rng = mulberry32(seed ^ hashString(text))
  const endBang = /!\s*$/.test(text)
  const gens: Array<() => string | null> = [
    () => finish(substitute(base, rng, 0.55), endBang),
    () => finish(substitute(base, rng, 0.85), endBang),
    () => `${pick(rng, cat.prefixes)} ${finish(substitute(base, rng, 0.5), false)}`,
    () => {
      const core = stripEndPunct(substitute(base, rng, 0.6)).filter(t => t !== '!' && t !== '?')
      return joinTokens(core).length > 80 ? null : `${finish(core, false)}, ${pick(rng, cat.suffixes)}`
    },
    () => {
      const r = reorder(base)
      return r ? finish(substitute(r, rng, 0.5), endBang) : null
    },
    () => {
      const t = trimTail(base)
      return t ? finish(substitute(t, rng, 0.6), endBang) : null
    },
    () => {
      const t = trimTail(base)
      return t ? `${pick(rng, cat.prefixes)} ${finish(substitute(t, rng, 0.6), false)}` : null
    },
    () => {
      const f = firstClause(base)
      return f ? `${pick(rng, cat.prefixes)} ${finish(substitute(f, rng, 0.6), false)}` : null
    },
    () => {
      if (cat.id !== 'hewan' && cat.id !== 'kisah') return null
      const m = momen(trimTail(base) ?? base)
      return m ? finish(substitute(m, rng, 0.5), false) : null
    },
  ]
  const seen = new Set<string>()
  const cands: Array<{ h: string; s: number }> = []
  for (let round = 0; round < 3; round++) {
    for (const g of gens) {
      const h = g()
      if (!h) continue
      const key = h.toLocaleLowerCase('id-ID')
      if (seen.has(key)) continue
      seen.add(key)
      cands.push({ h, s: scoreHeadline(h, text) + rng() * 0.04 })
    }
  }
  // best first, then keep picks different from each other (MMR)
  const picked: string[] = []
  const pool = cands.sort((a, b) => b.s - a.s)
  while (picked.length < n && pool.length) {
    let bi = 0
    let bv = -Infinity
    pool.forEach((c, i) => {
      const sim = picked.length ? Math.max(...picked.map(p => similarity(p, c.h))) : 0
      const v = c.s - sim * 0.5
      if (v > bv) {
        bv = v
        bi = i
      }
    })
    picked.push((pool.splice(bi, 1)[0] as { h: string }).h)
  }
  return picked.map(h => autoMark(h))
}

const UNIT = /^(meter|m|km|kilometer|cm|menit|jam|detik|hari|tahun|bulan|minggu|kg|ton|gram|juta|miliar|triliun|ribu|persen|lantai|orang|kali|lapis)[!?.,]*$/i

/** Wrap up to two strong phrases in *...* (numbers with units, power words, the subject). */
export function autoMark(headline: string, max = 2): string {
  if (headline.includes('*')) return headline
  const words = headline.split(' ')
  const bare = words.map(w => w.toLocaleLowerCase('id-ID').replace(/[^\p{L}\p{N}-]/gu, ''))
  const ranges: Array<[number, number]> = []
  const free = (a: number, b: number) => ranges.every(([x, y]) => b < x || a > y)
  const add = (a: number, b: number) => {
    if (ranges.length < max && free(a, b)) ranges.push([a, b])
  }
  bare.forEach((w, i) => {
    if (/^\d/.test(w)) add(i, UNIT.test(words[i + 1] ?? '') ? i + 1 : i)
  })
  bare.forEach((w, i) => {
    // a hook in front ("Gemas! ...") is already loud: mark the content instead
    if (POWER_WORDS.has(w) && !(i === 0 && /!$/.test(words[0] ?? ''))) add(i, i)
  })
  if (!ranges.length) {
    for (const [phrase] of SUBJECTS) {
      const pw = phrase.split(' ')
      for (let i = 0; i + pw.length <= bare.length; i++) {
        if (pw.every((p, k) => bare[i + k] === p)) {
          add(i, i + pw.length - 1)
          break
        }
      }
      if (ranges.length) break
    }
  }
  if (!ranges.length) return headline
  const out = words.slice()
  for (const [a, b] of ranges) {
    out[a] = `*${out[a]}`
    const last = out[b] as string
    const m = last.match(/^(.*?)([!?.,:;]*)$/)
    out[b] = m ? `${m[1]}*${m[2]}` : `${last}*`
  }
  return out.join(' ')
}

// ---------- caption ----------

export function makeHashtags(text: string, cat: CategoryPack, brand: Brand, limit = 6): string[] {
  const lower = ` ${tokenize(text).join(' ')} `
  const tags: string[] = [...brand.hashtags.map(normalizeTag)]
  for (const [phrase, tag] of SUBJECTS) if (lower.includes(` ${phrase} `)) tags.push(tag)
  tags.push(...cat.hashtags)
  return [...new Set(tags.filter(Boolean))].slice(0, limit)
}

function asSentence(s: string): string {
  const t = s.trim()
  return /[.!?]$/.test(t) ? t : `${t}.`
}

export function buildCaption(main: string, extra: string, cat: CategoryPack, brand: Brand, rng: Rng): { caption: string; hashtags: string[] } {
  const emoji = brand.emoji
  const opener = pick(rng, cat.openers) + (emoji ? ` ${pick(rng, cat.emojis)}` : '')
  const body = [asSentence(sentenceCase(joinTokens(substitute(tokenize(main), rng, 0.5))))]
  if (extra) {
    const ex = sentences(extra).slice(0, 2).join(' ')
    if (ex && similarity(ex, main) < 0.6) body.push(asSentence(sentenceCase(joinTokens(substitute(tokenize(ex), rng, 0.45)))))
  }
  const cta = pick(rng, shuffle(rng, [...brand.ctas, ...cat.ctas])) + (emoji ? ' 👇' : '')
  const hashtags = makeHashtags(`${main} ${extra}`, cat, brand)
  return { caption: [opener, body.join(' '), cta].join('\n\n'), hashtags }
}

// ---------- English sources ----------
// The offline writer cannot translate: an English source gets clean English copy (no Indonesian hooks glued
// onto English sentences). The AI writes both languages; the editor switches with ID/EN.

// short words that are common in one language and rare in the other
const EN_HINTS = new Set([
  'the', 'a', 'an', 'of', 'and', 'to', 'is', 'are', 'was', 'were', 'with', 'for', 'this', 'that', 'these', 'those', 'his', 'her',
  'their', 'its', 'it', 'in', 'on', 'at', 'from', 'by', 'just', 'like', 'who', 'whose', 'when', 'after', 'before', 'into', 'over',
  'about', 'meet', 'has', 'have', 'had', 'be', 'been', 'will', 'can', 'you', 'your', 'we', 'our', 'they', 'he', 'she', 'what',
  'why', 'how', 'not', 'but', 'or', 'than', 'out', 'all', 'look', 'looks', 'world', 'little', 'first', 'new', 'more', 'most',
])
const ID_HINTS = new Set([
  'yang', 'dan', 'di', 'ke', 'dari', 'ini', 'itu', 'dengan', 'untuk', 'pada', 'adalah', 'akan', 'tidak', 'nggak', 'gak', 'sudah',
  'udah', 'karena', 'saat', 'hanya', 'bisa', 'juga', 'ada', 'oleh', 'para', 'sang', 'si', 'kini', 'langsung', 'biar', 'agar',
  'supaya', 'seekor', 'sebuah', 'seorang', 'jadi', 'lagi', 'sedang', 'masih', 'belum', 'banyak', 'orang', 'tahun', 'kita', 'kamu',
  'mereka', 'dia', 'saya', 'tapi', 'atau', 'kalau', 'jika', 'bikin', 'banget', 'ternyata', 'setelah', 'warga', 'sampai',
])

/** 'en' when the text reads as English, otherwise 'id'. */
export function detectLang(text: string): CopyLang {
  let en = 0
  let id = 0
  for (const w of tokenize(text)) {
    if (EN_HINTS.has(w)) en++
    else if (ID_HINTS.has(w)) id++
  }
  return en >= 2 && en > id * 1.5 ? 'en' : 'id'
}

const EN_SMALL = new Set(['a', 'an', 'the', 'and', 'but', 'or', 'nor', 'for', 'so', 'yet', 'as', 'at', 'by', 'in', 'of', 'off', 'on', 'per', 'to', 'up', 'via', 'vs'])

/** English title case: small words stay lower case inside the title; iPhone, NASA, McDonald keep their capitals. */
export function titleCaseEn(s: string): string {
  const words = s.trim().split(/\s+/).filter(Boolean)
  return words
    .map((w, i) => {
      if (/\p{Lu}/u.test(w.slice(1))) return w
      const bare = w.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')
      const opensPhrase = i === 0 || /[:!?.]$/.test(words[i - 1] ?? '')
      if (!opensPhrase && i < words.length - 1 && EN_SMALL.has(bare)) return w.toLowerCase()
      return w.replace(/\p{L}/u, c => c.toUpperCase())
    })
    .join(' ')
}

function headlinesEn(main: string): string[] {
  const full = titleCaseEn(main.replace(/[.\s]+$/, ''))
  const out = [full]
  // a shorter one: the first clause, when it still says something
  const clause = full.split(/(?<=[,;:])\s+|\s+[-–]\s+/)[0]?.replace(/[,;:]$/, '')
  if (clause && clause !== full && clause.split(' ').length >= 5) out.push(clause)
  return out.map(h => autoMark(h))
}

const EN_CTAS = ['What do you think about this?', 'Have you ever seen anything like this?', 'Would you like to see this in person?']

function captionEn(main: string, extra: string, cat: CategoryPack, brand: Brand, rng: Rng): { caption: string; hashtags: string[] } {
  const first = (t: string) => asSentence(capFirst(t))
  const body = [first(main)]
  if (extra) {
    const ex = sentences(extra).slice(0, 2).join(' ')
    if (ex && similarity(ex, main) < 0.6) body.push(first(ex))
  }
  const cta = pick(rng, EN_CTAS) + (brand.emoji ? ' 👇' : '')
  return { caption: [body.join(' '), cta].join('\n\n'), hashtags: makeHashtags(`${main} ${extra}`, cat, brand) }
}

/** The text to paste on Facebook: caption, a blank line, hashtags. */
export function fullCaption(p: { caption: string; hashtags: string[] }): string {
  const tags = p.hashtags.filter(Boolean).join(' ')
  return [p.caption.trim(), tags].filter(Boolean).join('\n\n')
}

/** The language the offline writer would write this source in (it keeps the source's language). */
export function sourceLang(source: Pick<PostSource, 'ocr' | 'text'>): CopyLang {
  const { main, extra } = chooseSourceText(source)
  return detectLang(`${main} ${extra}`)
}

/** Everything for a post, offline. */
export function writeCopy(source: Pick<PostSource, 'ocr' | 'text'>, brand: Brand, seed: number): CopyResult {
  const { main, extra } = chooseSourceText(source)
  const cat = detectCategory(`${main} ${extra}`)
  if (!main) {
    return { headlines: [], caption: '', hashtags: makeHashtags('', cat, brand), category: cat.id, label: cat.label, mode: 'offline', lang: brand.copyLang }
  }
  if (detectLang(`${main} ${extra}`) === 'en') {
    const { caption, hashtags } = captionEn(main, extra, cat, brand, mulberry32(seed + 1))
    return { headlines: headlinesEn(main), caption, hashtags, category: cat.id, label: 'INFO', mode: 'offline', lang: 'en' }
  }
  const headlines = headlineVariants(main, seed, cat)
  const { caption, hashtags } = buildCaption(main, extra, cat, brand, mulberry32(seed + 1))
  return { headlines, caption, hashtags, category: cat.id, label: labelFor(main, cat), mode: 'offline', lang: 'id' }
}

/** A fresh caption only (button "Caption baru"). */
export function rewriteCaption(source: Pick<PostSource, 'ocr' | 'text'>, brand: Brand, seed: number): { caption: string; hashtags: string[] } {
  const { main, extra } = chooseSourceText(source)
  const cat = detectCategory(`${main} ${extra}`)
  if (detectLang(`${main} ${extra}`) === 'en') return captionEn(main || ' ', extra, cat, brand, mulberry32(seed))
  return buildCaption(main || ' ', extra, cat, brand, mulberry32(seed))
}
