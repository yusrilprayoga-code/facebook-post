// What the results say: totals, which products, ways of filming and search keywords sell, whether the account's
// daily views changed once cart videos started, and which products the next plan should favour. Pure: the page
// shows it, the planner uses productBonus.
import { median } from './import'
import type { AccountDay, Baseline, PlanItem, VideoResults } from './types'

/** A posted video as the results see it. */
export interface ResultItem {
  id: string
  productId: string
  product: string
  format: string
  keyword: string
  title: string
  day: string
  postedAt: string
  results: VideoResults | null
}

export interface Totals {
  posted: number
  withResults: number
  views: number
  likes: number
  comments: number
  shares: number
  clicks: number
  orders: number
  commission: number
  known: { views: boolean; clicks: boolean; orders: boolean; commission: boolean } // any video has the number at all
}

const sum = (items: ResultItem[], f: keyof Omit<VideoResults, 'updatedAt' | 'source'>) => items.reduce((a, i) => a + (i.results?.[f] ?? 0), 0)
const knows = (items: ResultItem[], f: keyof Omit<VideoResults, 'updatedAt' | 'source'>) => items.some(i => i.results?.[f] !== null && i.results?.[f] !== undefined)

export function totals(items: ResultItem[]): Totals {
  const posted = items.filter(i => i.postedAt)
  const r = posted.filter(i => i.results)
  return {
    posted: posted.length,
    withResults: r.length,
    views: sum(r, 'views'),
    likes: sum(r, 'likes'),
    comments: sum(r, 'comments'),
    shares: sum(r, 'shares'),
    clicks: sum(r, 'clicks'),
    orders: sum(r, 'orders'),
    commission: Math.round(sum(r, 'commission')),
    known: { views: knows(r, 'views'), clicks: knows(r, 'clicks'), orders: knows(r, 'orders'), commission: knows(r, 'commission') },
  }
}

export type BoardBy = 'product' | 'format' | 'keyword'

export interface BoardRow {
  key: string
  label: string
  videos: number
  views: number
  medianViews: number
  clicks: number
  orders: number
  commission: number
}

/** Posted videos with results grouped by product, way of filming or keyword: what sold first, then what was seen. */
export function leaderboard(items: ResultItem[], by: BoardBy, label?: (key: string) => string): BoardRow[] {
  const groups = new Map<string, ResultItem[]>()
  for (const i of items) {
    if (!i.postedAt || !i.results) continue
    const key = by === 'product' ? i.productId : by === 'format' ? i.format : i.keyword
    groups.set(key, [...(groups.get(key) ?? []), i])
  }
  return [...groups.entries()].map(([key, g]) => ({
    key,
    label: label?.(key) || (by === 'product' ? (g[0]?.product || 'produk dihapus') : key),
    videos: g.length,
    views: sum(g, 'views'),
    medianViews: median(g.map(i => i.results?.views).filter((v): v is number => typeof v === 'number')),
    clicks: sum(g, 'clicks'),
    orders: sum(g, 'orders'),
    commission: Math.round(sum(g, 'commission')),
  })).sort((a, b) => b.commission - a.commission || b.orders - a.orders || b.clicks - a.clicks || b.medianViews - a.medianViews)
}

export interface TrendDay {
  date: string
  views: number | null
  posts: number // cart videos posted that day
}

export interface Trend {
  days: TrendDay[]
  first: string // the first cart video's day, '' when none was posted
  before: number | null // average daily views in the weeks before it
  after: number | null // average daily views since
  beforeDays: number
  afterDays: number
}

const day = (iso: string) => iso.slice(0, 10)
const minusDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) - n * 86400e3).toISOString().slice(0, 10)
const mean = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null)

/**
 * The account's daily views (the last `span` days of the data) with the days cart videos went out, and the average
 * before the first one (up to `window` days back) against the average since.
 */
export function trend(account: AccountDay[], postDays: string[], window = 28, span = 120): Trend | null {
  const all = [...account].sort((a, b) => a.date.localeCompare(b.date))
  if (all.length < 2) return null
  const posts = new Map<string, number>()
  for (const d of postDays.map(day)) posts.set(d, (posts.get(d) ?? 0) + 1)
  // the very first cart video: when it is older than the data, there is no "before" to compare with
  const first = [...posts.keys()].sort()[0] ?? ''
  const views = (from: string, to: string) => all.filter(d => d.date >= from && d.date < to && d.views !== null).map(d => d.views as number)
  const before = first ? views(minusDays(first, window), first) : []
  const after = first ? views(first, '9999-12-31') : []
  return {
    days: all.slice(-span).map(d => ({ date: d.date, views: d.views, posts: posts.get(d.date) ?? 0 })),
    first,
    before: mean(before),
    after: mean(after),
    beforeDays: before.length,
    afterDays: after.length,
  }
}

export interface Bonus {
  score: number // added to how well the product fits a post when the week is planned
  why: string
}

/**
 * What the results teach the planner, per product: one that sold comes first, one whose viewers click comes
 * sooner, one seen by many but clicked by nobody (twice or more) later. Products without results are left as they are.
 */
export function productBonus(items: Array<Pick<PlanItem, 'productId' | 'postedAt' | 'results'>>): Record<string, Bonus> {
  const by = new Map<string, VideoResults[]>()
  for (const i of items) if (i.postedAt && i.results) by.set(i.productId, [...(by.get(i.productId) ?? []), i.results])
  const out: Record<string, Bonus> = {}
  for (const [id, rs] of by) {
    const views = rs.reduce((a, r) => a + (r.views ?? 0), 0)
    const clicks = rs.reduce((a, r) => a + (r.clicks ?? 0), 0)
    const orders = rs.reduce((a, r) => a + (r.orders ?? 0), 0)
    const clicksKnown = rs.some(r => r.clicks !== null || r.orders !== null)
    if (orders > 0) out[id] = { score: 2, why: `sudah ${orders} pesanan` }
    else if (views >= 300 && clicks / views >= 0.01) out[id] = { score: 1, why: `${String(Math.round((clicks / views) * 1000) / 10).replace('.', ',')}% penonton klik produknya` }
    else if (clicksKnown && rs.length >= 2 && views >= 1000 && clicks === 0) out[id] = { score: -1, why: `${rs.length} video, belum ada yang klik` }
  }
  return out
}

const nf = (n: number) => new Intl.NumberFormat('id-ID').format(Math.round(n))

/** A few plain sentences on what the results say, most useful first. */
export function advice(items: ResultItem[], t: Trend | null, baseline: Baseline | null, bonus: Record<string, Bonus>, productName: (id: string) => string): string[] {
  const out: string[] = []
  const posted = items.filter(i => i.postedAt)
  const withResults = posted.filter(i => i.results)
  if (!posted.length) return ['Belum ada video yang ditandai diposting. Tandai di Papan setelah videonya tayang, lalu hasilnya bisa dicatat di sini.']
  if (!withResults.length) {
    out.push('Belum ada angka. Tunggu 2–3 hari setelah tayang, lalu unduh data dari TikTok Studio (Analitik → Konten → Unduh data) dan seret ke sini, atau ketik angkanya di tabel bawah.')
  }
  const ranked = Object.entries(bonus).sort((a, b) => b[1].score - a[1].score)
  for (const [id, b] of ranked.filter(([, b]) => b.score > 0).slice(0, 2)) {
    out.push(`${productName(id) || 'Produk ini'}: ${b.why}. Rencana berikutnya mendahulukan produk ini.`)
  }
  for (const [id, b] of ranked.filter(([, b]) => b.score < 0).slice(0, 2)) {
    out.push(`${productName(id) || 'Produk ini'}: ${b.why}. Rencana berikutnya mengurangi produk ini; coba kata kunci lain atau produk lain.`)
  }
  const cartViews = withResults.map(i => i.results?.views).filter((v): v is number => typeof v === 'number')
  if (baseline && cartViews.length >= 2) {
    const m = median(cartViews)
    const ratio = baseline.medianViews ? m / baseline.medianViews : 1
    out.push(ratio >= 0.8
      ? `Video keranjang median ${nf(m)} view, video lainmu ${nf(baseline.medianViews)}: penonton tidak kabur karena ada produk.`
      : `Video keranjang median ${nf(m)} view, video lainmu ${nf(baseline.medianViews)}. Selang-seling dengan video fakta biasa, dan buka video keranjang dengan faktanya dulu.`)
  }
  if (t?.first && t.before !== null && t.after !== null) {
    const change = t.before ? Math.round(((t.after - t.before) / t.before) * 100) : 0
    const few = t.afterDays < 7 ? ` Datanya baru ${t.afterDays} hari; tunggu seminggu sebelum menyimpulkan.` : ''
    out.push(`View harian sejak video keranjang pertama: rata-rata ${nf(t.after)} per hari, sebelumnya ${nf(t.before)} (${change >= 0 ? '+' : ''}${change}%).${few}`)
  } else if (!t) {
    out.push('Untuk melihat apakah view akun berubah sejak ada video keranjang, unduh data harian dari TikTok Studio (Analitik → Ikhtisar → Unduh data) dan seret ke sini.')
  }
  return out
}
