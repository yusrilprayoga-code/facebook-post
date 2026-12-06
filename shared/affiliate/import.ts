// Results files from TikTok: TikTok Studio's "Unduh data" (each video, or the whole account day by day) and TikTok
// Shop's affiliate exports (product clicks, orders, commission). Their columns change with the language and over
// time, so a column is recognised by what its header says, in Indonesian or English. Pure: the server reads the
// file (CSV, or the cells of each XLSX sheet) and hands the rows here.
import { RESULT_FIELDS } from './types'
import type { AccountDay, Baseline, ResultField, VideoResults } from './types'

type Cell = string | number | null | undefined

// ---------- numbers and dates as people write them ----------

const SUFFIX: Record<string, number> = { rb: 1e3, ribu: 1e3, k: 1e3, jt: 1e6, juta: 1e6, m: 1e6, mio: 1e6, mlr: 1e9, miliar: 1e9, b: 1e9 }

/** A number as TikTok or a spreadsheet writes it: 12.345 · 12,345 · 1,2 rb · 12.3K · 2 jt · Rp 12.500 · 1.234,56. */
export function parseNumber(raw: Cell): number | null {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null
  let s = String(raw ?? '').trim().toLowerCase().replace(/[\s ]+/g, '')
  if (!s || /^[-–—]+$/.test(s) || s === 'n/a' || s === 'na') return null
  s = s.replace(/^(rp\.?|idr|usd|\$)/, '').replace(/(rp|idr)$/, '').replace(/%$/, '')
  if (/^-?\d+(\.\d+)?e[+-]?\d+$/.test(s)) return Number(s)
  let mult = 1
  const suf = /(ribu|rb|juta|jt|miliar|mlr|mio|k|m|b)$/.exec(s)
  if (suf) {
    mult = SUFFIX[suf[1] as string] as number
    s = s.slice(0, -(suf[1] as string).length)
  }
  if (!/^-?[\d.,]+$/.test(s) || !/\d/.test(s)) return null
  const dot = s.lastIndexOf('.')
  const comma = s.lastIndexOf(',')
  let n: number
  // both marks: the last one is the decimal mark (1.234,56 · 1,234.56)
  if (dot >= 0 && comma >= 0) n = Number(dot > comma ? s.replace(/,/g, '') : s.replace(/\./g, '').replace(',', '.'))
  // with rb/K/jt the mark is a decimal one: 1,5 rb · 12.3K
  else if (mult !== 1) n = Number(s.replace(',', '.'))
  // one kind of mark: thousands when it splits groups of three (12.300 · 12,300), else decimals
  else if (dot >= 0) n = Number(/^-?\d{1,3}(\.\d{3})+$/.test(s) ? s.replace(/\./g, '') : s)
  else if (comma >= 0) n = Number(/^-?\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, '') : s.replace(',', '.'))
  else n = Number(s)
  return Number.isFinite(n) ? Math.round(n * mult * 100) / 100 : null
}

const MONTHS: Record<string, number> = {
  jan: 1, januari: 1, january: 1, feb: 2, februari: 2, february: 2, mar: 3, maret: 3, march: 3, apr: 4, april: 4,
  mei: 5, may: 5, jun: 6, juni: 6, june: 6, jul: 7, juli: 7, july: 7, agu: 8, agt: 8, agustus: 8, aug: 8, august: 8,
  sep: 9, sept: 9, september: 9, okt: 10, oktober: 10, oct: 10, october: 10, nov: 11, november: 11, nop: 11, nopember: 11,
  des: 12, desember: 12, dec: 12, december: 12,
}

const p2 = (n: number) => String(n).padStart(2, '0')

function ymd(y: number, m: number, d: number): string {
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return ''
  const t = new Date(Date.UTC(y, m - 1, d))
  return t.getUTCMonth() === m - 1 ? `${y}-${p2(m)}-${p2(d)}` : ''
}

/** A date written without its year: this year, unless that is still ahead (then it was last year). */
function yearFor(m: number, d: number, today: Date): number {
  const y = today.getFullYear()
  return Date.UTC(y, m - 1, d) > today.getTime() + 2 * 86400e3 ? y - 1 : y
}

/** A day as YYYY-MM-DD from 2026-11-28 · 28/11/2026 · 28 Nov 2026 · Nov 28, 2026 · 28 November · an Excel day number. */
export function parseDay(raw: Cell, today = new Date()): string {
  if (typeof raw === 'number' || /^\d{5}(\.\d+)?$/.test(String(raw ?? '').trim())) {
    const serial = Math.floor(Number(raw))
    if (serial < 36500 || serial > 73000) return '' // 1999 … 2099
    return new Date(Date.UTC(1899, 11, 30) + serial * 86400e3).toISOString().slice(0, 10)
  }
  const s = String(raw ?? '').trim().toLowerCase()
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s)
  if (m) return ymd(Number(m[1]), Number(m[2]), Number(m[3]))
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})\b/.exec(s)
  if (m) {
    const a = Number(m[1])
    const b = Number(m[2])
    const y = Number(m[3]) < 100 ? 2000 + Number(m[3]) : Number(m[3])
    // day first, as in Indonesia, unless that cannot be (11/28/2026)
    return b > 12 && a <= 12 ? ymd(y, a, b) : ymd(y, b, a)
  }
  m = /^(\d{1,2})\s+([a-z]+)\.?,?\s*(\d{4})?/.exec(s)
  const mo1 = m ? MONTHS[m[2] as string] : undefined
  if (m && mo1) return ymd(m[3] ? Number(m[3]) : yearFor(mo1, Number(m[1]), today), mo1, Number(m[1]))
  m = /^([a-z]+)\.?\s+(\d{1,2}),?\s*(\d{4})?/.exec(s)
  const mo2 = m ? MONTHS[m[1] as string] : undefined
  if (m && mo2) return ymd(m[3] ? Number(m[3]) : yearFor(mo2, Number(m[2]), today), mo2, Number(m[2]))
  return ''
}

// ---------- what a column is ----------

export type Column = 'link' | 'videoId' | 'title' | 'date' | 'profileViews' | 'followers' | ResultField

export const COLUMN_LABELS: Record<Column, string> = {
  link: 'tautan video', videoId: 'ID video', title: 'judul/caption', date: 'tanggal', profileViews: 'tayangan profil',
  followers: 'pengikut', views: 'view', likes: 'suka', comments: 'komentar', shares: 'dibagikan', clicks: 'klik produk',
  orders: 'pesanan', commission: 'komisi',
}

const headerText = (h: Cell) => ` ${String(h ?? '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9%]+/g, ' ').trim()} `

/** What a column header means, or null. The narrow meanings are tested first ("Profile views" before "views"). */
export function columnOf(header: Cell): Column | null {
  const h = headerText(header)
  const has = (re: RegExp) => re.test(h)
  if (!h.trim()) return null
  // rates and averages are not counts
  if (has(/%| rate | rasio | ratio | persen | persentase | tingkat | ctr | rata | average | avg | tarif /)) return null
  const timeWords = / time | waktu tonton | durasi | duration | detik | seconds | menit | minutes | jam | hours /
  if (has(/ (video )?id | id (video|konten|postingan) | item id | post id /)) return has(/ produk | product | pesanan | order /) ? null : 'videoId'
  if (has(/ link | url | tautan /)) return has(/ produk | product | toko | shop /) ? null : 'link'
  if (has(/ komisi | commission /)) return 'commission'
  if (has(/ klik | click | clicks | ketukan /)) return 'clicks'
  if (has(/ pesanan | order | orders | terjual | sold /)) return 'orders'
  if (has(/ gmv | pendapatan | revenue | penjualan | sales | omzet | harga | price /)) return null
  if (has(/ profil | profile /)) return has(/ view | views | tayangan | kunjungan | visit | visits | dilihat /) ? 'profileViews' : null
  if (has(/ pengikut | follower | followers /)) return 'followers'
  if (has(/ suka | like | likes /)) return 'likes'
  if (has(/ komentar | comment | comments /)) return 'comments'
  if (has(/ bagikan | dibagikan | pembagian | share | shares /)) return 'shares'
  if (has(/ penayangan | tayangan | ditonton | view | views | play | plays | putar | diputar /)) {
    return has(/ produk | product | live /) || has(timeWords) ? null : 'views'
  }
  if (has(/ judul | title | caption | deskripsi | description | keterangan | nama video | video name | nama konten /) || /^ (video|konten|content) $/.test(h)) return 'title'
  if (has(/ tanggal | date | waktu | time | hari | day | diposting | posted | dipublikasikan | published | publish | dibuat | created /) && !has(/ tonton | watch | durasi | duration | lama /)) return 'date'
  return null
}

/** The header row (a file may open with a title line): among the first rows, the one whose cells mean the most. */
export function findHeader(rows: Cell[][]): { at: number; columns: Array<Column | null> } | null {
  let best: { at: number; columns: Array<Column | null>; known: number } | null = null
  for (let r = 0; r < Math.min(rows.length, 15); r++) {
    const seen = new Set<Column>()
    // a meaning taken by an earlier column stays with it ("Video views", then "Product views")
    const columns = (rows[r] ?? []).map((c) => {
      const col = columnOf(c)
      if (!col || seen.has(col)) return null
      seen.add(col)
      return col
    })
    if (seen.size >= 2 && (!best || seen.size > best.known)) best = { at: r, columns, known: seen.size }
  }
  return best && { at: best.at, columns: best.columns }
}

// ---------- the table ----------

export type ResultValues = Partial<Record<ResultField, number | null>>

/** One video of a per-video file: what identifies it and the numbers the file has. */
export interface VideoRow {
  link: string
  videoId: string
  title: string
  date: string
  values: ResultValues
}

export type Table =
  | { kind: 'video'; columns: Column[]; rows: VideoRow[] }
  | { kind: 'akun'; columns: Column[]; rows: AccountDay[] }

const ACCOUNT_FIELDS = ['views', 'profileViews', 'likes', 'comments', 'shares', 'followers'] as const
const TOTAL_ROW = /^(total|jumlah|grand total|keseluruhan|summary|ringkasan)\b/i

/**
 * What a sheet holds: one video per row (it has a link, an id or a title, and numbers), or the account day by day
 * (dates and numbers only). Null when neither: the headers are not ones TikTok uses.
 */
export function readTable(rows: Cell[][], today = new Date()): Table | null {
  const head = findHeader(rows)
  if (!head) return null
  const at = (c: Column) => head.columns.indexOf(c)
  const columns = head.columns.filter((c): c is Column => !!c)
  const body = rows.slice(head.at + 1).filter(r => r.some(c => String(c ?? '').trim()) && !TOTAL_ROW.test(String(r[0] ?? '').trim()))
  const cell = (r: Cell[], c: Column) => (at(c) >= 0 ? r[at(c)] : undefined)
  const identifies = at('link') >= 0 || at('videoId') >= 0 || at('title') >= 0
  if (identifies && RESULT_FIELDS.some(f => at(f) >= 0)) {
    const out: VideoRow[] = []
    for (const r of body) {
      const values: ResultValues = {}
      for (const f of RESULT_FIELDS) if (at(f) >= 0) values[f] = parseNumber(cell(r, f))
      const row = {
        link: String(cell(r, 'link') ?? '').trim().slice(0, 300),
        videoId: String(cell(r, 'videoId') ?? '').replace(/\.0+$/, '').trim().slice(0, 40),
        title: String(cell(r, 'title') ?? '').trim().slice(0, 2200),
        date: parseDay(cell(r, 'date'), today),
        values,
      }
      if (row.link || row.videoId || row.title) out.push(row)
    }
    return { kind: 'video', columns, rows: out }
  }
  if (!identifies && at('date') >= 0 && ACCOUNT_FIELDS.some(f => at(f) >= 0)) {
    const out: AccountDay[] = []
    for (const r of body) {
      const date = parseDay(cell(r, 'date'), today)
      if (!date) continue
      const day: AccountDay = { date, views: null, profileViews: null, likes: null, comments: null, shares: null, followers: null }
      for (const f of ACCOUNT_FIELDS) if (at(f) >= 0) day[f] = parseNumber(cell(r, f))
      out.push(day)
    }
    return { kind: 'akun', columns, rows: out }
  }
  return null
}

// ---------- which plan video a row is ----------

/** The video's id in a TikTok link (…/video/7442…) or an id cell. */
export function videoIdOf(s: string): string {
  const m = /\/(?:video|photo)\/(\d{8,})/.exec(s) ?? /^(\d{8,})$/.exec(s.trim())
  return m?.[1] ?? ''
}

// words every caption has, which say nothing about which video it is
const STOP = new Set(['yang', 'ini', 'itu', 'ada', 'dan', 'atau', 'dari', 'untuk', 'buat', 'aku', 'kamu', 'kita', 'dia', 'sama', 'juga',
  'bisa', 'lagi', 'jadi', 'kalau', 'karena', 'tapi', 'nggak', 'gak', 'tidak', 'sudah', 'udah', 'banget', 'kok', 'deh', 'dong', 'nih',
  'the', 'and', 'for', 'you', 'this', 'that', 'with', 'are'])

// hashtags are shared by every video of a topic: they say nothing about which one either
const words = (s: string) => new Set(s.toLocaleLowerCase('id-ID').replace(/#[\p{L}\p{N}_]+/gu, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').split(' ').filter(w => w.length >= 3 && !STOP.has(w)))

/** How much of the shorter text is in the other, 0 to 1 (TikTok cuts long captions short); 0 when too short to say. */
export function overlap(a: string, b: string): number {
  const A = words(a)
  const B = words(b)
  const small = Math.min(A.size, B.size)
  if (small < 3) return 0
  let shared = 0
  for (const w of A) if (B.has(w)) shared++
  return shared / small
}

const dayGap = (a: string, b: string) => Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86400e3

/**
 * A plan video as matching sees it: its link, the cart caption the studio wrote (what was pasted into TikTok), and
 * when it was (to be) posted. Not the post's headline: the fact video of the same post repeats it.
 */
export interface MatchItem {
  id: string
  link: string
  caption: string
  day: string
  postedAt: string
}

/**
 * Which plan video each row is. The same link or id first; then the caption, best pairs first: most of the
 * shorter caption's words, or nearly half of them when it was also posted within a day. A date alone is never
 * enough: the fact video of the same post often goes out the same day.
 */
export function matchRows(rows: VideoRow[], items: MatchItem[]): Array<{ row: number; itemId: string; how: 'tautan' | 'caption' }> {
  const out: Array<{ row: number; itemId: string; how: 'tautan' | 'caption' }> = []
  const usedRows = new Set<number>()
  const usedItems = new Set<string>()
  rows.forEach((r, k) => {
    const id = videoIdOf(r.link) || videoIdOf(r.videoId)
    const item = id ? items.find(i => !usedItems.has(i.id) && videoIdOf(i.link) === id) : undefined
    if (!item) return
    out.push({ row: k, itemId: item.id, how: 'tautan' })
    usedRows.add(k)
    usedItems.add(item.id)
  })
  const pairs: Array<{ k: number; id: string; score: number }> = []
  rows.forEach((r, k) => {
    if (usedRows.has(k) || !r.title) return
    const rowId = videoIdOf(r.link) || videoIdOf(r.videoId)
    for (const i of items) {
      if (usedItems.has(i.id)) continue
      if (rowId && videoIdOf(i.link)) continue // both known and not the same video
      const score = overlap(r.title, i.caption)
      const when = (i.postedAt || i.day).slice(0, 10)
      const near = !!r.date && !!when && dayGap(r.date, when) <= 1
      if (score >= 0.6 || (score >= 0.4 && near)) pairs.push({ k, id: i.id, score: score + (near ? 0.2 : 0) })
    }
  })
  pairs.sort((a, b) => b.score - a.score)
  for (const p of pairs) {
    if (usedRows.has(p.k) || usedItems.has(p.id)) continue
    out.push({ row: p.k, itemId: p.id, how: 'caption' })
    usedRows.add(p.k)
    usedItems.add(p.id)
  }
  return out.sort((a, b) => a.row - b.row)
}

// ---------- keeping the numbers ----------

export function emptyResults(): VideoResults {
  return { views: null, likes: null, comments: null, shares: null, clicks: null, orders: null, commission: null, updatedAt: '', source: 'impor' }
}

/** A clean count: whole and not below zero (commission keeps its cents); anything else is unknown. */
export function cleanValue(f: ResultField, v: unknown): number | null {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? parseNumber(v) : null
  if (n === null || !Number.isFinite(n) || n < 0) return null
  return f === 'commission' ? Math.round(Math.min(n, 1e12) * 100) / 100 : Math.round(Math.min(n, 1e12))
}

/**
 * New numbers over the old ones. An import fills what its file has and keeps the rest (a TikTok Studio file has no
 * orders, a TikTok Shop file no likes); typing in replaces every field, an empty one included.
 */
export function mergeResults(old: VideoResults | null, values: ResultValues, source: VideoResults['source'], now: string): VideoResults {
  const out: VideoResults = { ...(old ?? emptyResults()), updatedAt: now, source }
  for (const f of RESULT_FIELDS) {
    if (!(f in values)) continue
    const v = cleanValue(f, values[f])
    if (v !== null || source === 'manual') out[f] = v
  }
  return out
}

export function normalizeResults(raw: unknown): VideoResults | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const out = emptyResults()
  for (const f of RESULT_FIELDS) out[f] = cleanValue(f, r[f])
  out.updatedAt = typeof r.updatedAt === 'string' ? r.updatedAt.slice(0, 40) : ''
  out.source = r.source === 'manual' ? 'manual' : 'impor'
  return RESULT_FIELDS.some(f => out[f] !== null) ? out : null
}

export function normalizeAccountDay(raw: unknown): AccountDay | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const date = typeof r.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.date) ? r.date : ''
  if (!date) return null
  const n = (v: unknown, signed = false) => (typeof v === 'number' && Number.isFinite(v) && (signed || v >= 0) ? Math.round(v) : null)
  return { date, views: n(r.views), profileViews: n(r.profileViews), likes: n(r.likes), comments: n(r.comments), shares: n(r.shares), followers: n(r.followers, true) }
}

/** Days of the account merged by date: a newer file wins where it has a number. At most two years. */
export function mergeAccount(old: AccountDay[], rows: AccountDay[]): { days: AccountDay[]; added: number } {
  const map = new Map(old.map(d => [d.date, d]))
  let added = 0
  for (const r of rows) {
    const cur = map.get(r.date)
    if (!cur) added++
    const next: AccountDay = { ...(cur ?? r) }
    for (const f of ACCOUNT_FIELDS) if (r[f] !== null) next[f] = r[f]
    map.set(r.date, normalizeAccountDay(next) as AccountDay)
  }
  const days = [...map.values()].sort((a, b) => a.date.localeCompare(b.date)).slice(-730)
  return { days, added }
}

export function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b)
  if (!s.length) return 0
  const mid = Math.floor(s.length / 2)
  return s.length % 2 ? (s[mid] as number) : Math.round(((s[mid - 1] as number) + (s[mid] as number)) / 2)
}

/** What the creator's other videos in a per-video file did; null for too few, or a shop file (all cart videos). */
export function baselineOf(rows: VideoRow[], columns: Column[], now: string): Baseline | null {
  if (columns.some(c => c === 'clicks' || c === 'orders' || c === 'commission')) return null
  const views = rows.map(r => r.values.views).filter((v): v is number => typeof v === 'number')
  if (views.length < 3) return null
  const dates = rows.map(r => r.date).filter(Boolean).sort()
  return { videos: views.length, medianViews: median(views), from: dates[0] ?? '', to: dates[dates.length - 1] ?? '', updatedAt: now }
}
