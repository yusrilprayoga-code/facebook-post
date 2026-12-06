// The weekly plan: which post goes with which product from the shelf. A product fits a post when it is made for
// the post's topic, or when its words are in the post. Each post once, each product at most twice a week, one
// video a day. Also: product suggestions from the topics of the creator's own posts.
import { stripMarks } from '../render/text'
import type { PostDoc } from '../types'
import { TOPICS } from '../video/topics'
import { detectTopic, isSensitive } from '../video/plan'
import { guessFormat } from '../video/shoot'
import type { PlanItem, ShelfProduct } from './types'

export interface Candidate {
  postId: string
  text: string // headline and caption, plain
  createdAt: string
  topic: string // topic pack id
  sensitive: boolean
  busy: boolean // already planned, or already has footage or a cart video
  until?: string // YYYY-MM-DD: a sky event's last day; such videos are posted first
}

const norm = (s: string) => ` ${s.toLocaleLowerCase('id-ID').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `

export function candidateOf(post: Pick<PostDoc, 'id' | 'headline' | 'caption' | 'createdAt' | 'source'>, busy = false): Candidate {
  const text = [post.headline, post.caption, post.source?.text ?? ''].map(t => stripMarks(String(t ?? ''))).join(' ')
  return { postId: post.id, text, createdAt: post.createdAt, topic: detectTopic(text).id, sensitive: isSensitive(text), busy }
}

// words too common to say anything about a fit
const STOP = new Set(['yang', 'untuk', 'dengan', 'dari', 'atau', 'buat', 'anak', 'kecil', 'besar', 'murah', 'mini', 'set', 'paket', 'baru', 'bagus', 'lucu'])

/** How well a product fits a post: 3 for its topic, plus 1 for each of its own words found in the post (at most 3). */
export function fitScore(c: Candidate, p: Pick<ShelfProduct, 'name' | 'search' | 'keywords' | 'topics'>): { score: number; hits: string[]; topic: boolean } {
  const topic = p.topics.includes(c.topic)
  const text = norm(c.text)
  const words = [...new Set(norm([p.name, p.search, ...p.keywords].join(' ')).trim().split(' ').filter(w => w.length >= 4 && !STOP.has(w)))]
  const hits = words.filter(w => text.includes(` ${w} `))
  return { score: (topic ? 3 : 0) + Math.min(3, hits.length), hits, topic }
}

const p2 = (n: number) => String(n).padStart(2, '0')
export const isoDay = (d: Date) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`

export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number)
  return isoDay(new Date(y as number, (m as number) - 1, (d as number) + n))
}

export interface PlanOptions {
  count: number // videos to plan
  start: string // YYYY-MM-DD: the first posting day
  perProduct?: number // at most this many videos per product
  bonus?: Record<string, { score: number }> // per product, from the results so far (stats.ts productBonus)
  now?: Date
}

/**
 * The new items of a week, best fits first; fewer than asked when the shelf does not fit enough posts. Results so
 * far move a product up (it sold, its viewers click) or down (seen, never clicked), never past whether it fits.
 */
export function planWeek(candidates: Candidate[], shelf: ShelfProduct[], opts: PlanOptions): Array<Omit<PlanItem, 'id' | 'createdAt'>> {
  const now = opts.now ?? new Date()
  const perProduct = opts.perProduct ?? 2
  const recent = (iso: string) => now.getTime() - new Date(iso).getTime() < 21 * 86400e3
  const pairs: Array<{ c: Candidate; p: ShelfProduct; score: number }> = []
  for (const c of candidates) {
    if (c.sensitive || c.busy) continue
    for (const p of shelf) {
      const fit = fitScore(c, p)
      // its topic, or at least two of its own words in the post
      if (!fit.topic && fit.hits.length < 2) continue
      pairs.push({ c, p, score: fit.score + (recent(c.createdAt) ? 0.5 : 0) + (opts.bonus?.[p.id]?.score ?? 0) })
    }
  }
  pairs.sort((a, b) => b.score - a.score || b.c.createdAt.localeCompare(a.c.createdAt))
  const usedPosts = new Set<string>()
  const perUse = new Map<string, number>()
  const picks: Array<{ c: Candidate; p: ShelfProduct }> = []
  for (const { c, p } of pairs) {
    if (picks.length >= opts.count) break
    if (usedPosts.has(c.postId) || (perUse.get(p.id) ?? 0) >= perProduct) continue
    usedPosts.add(c.postId)
    perUse.set(p.id, (perUse.get(p.id) ?? 0) + 1)
    picks.push({ c, p })
  }
  // a sky event cannot wait: those go out first, the rest in order of fit
  picks.sort((a, b) => (a.c.until ?? '9999-12-31').localeCompare(b.c.until ?? '9999-12-31'))
  return picks.map(({ c, p }, n) => ({
    postId: c.postId,
    productId: p.id,
    keyword: (p.search || p.keywords[0] || p.name).toLowerCase().trim(),
    format: p.format || guessFormat(p.name),
    // one a day; more than seven a week doubles up
    day: addDays(opts.start, Math.floor((n * 7) / Math.max(7, opts.count))),
    postedAt: '',
    link: '',
    results: null,
  }))
}

/** Products that fit the topics of the creator's posts (most common topic first), not on the shelf yet. */
export function suggestProducts(candidates: Candidate[], shelf: ShelfProduct[], limit = 8): ShelfProduct[] {
  const have = new Set(shelf.map(p => p.name.toLowerCase()))
  const count = new Map<string, number>()
  for (const c of candidates) if (!c.sensitive) count.set(c.topic, (count.get(c.topic) ?? 0) + 1)
  const order = [...count.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id)
  const out: ShelfProduct[] = []
  for (const id of order) {
    const pack = TOPICS.find(t => t.id === id)
    for (const idea of pack?.ideas ?? []) {
      if (out.length >= limit) return out
      if (have.has(idea.product.toLowerCase())) continue
      have.add(idea.product.toLowerCase())
      out.push({
        id: '',
        name: idea.product,
        search: idea.keywords[0] ?? idea.product.toLowerCase(),
        keywords: idea.keywords,
        topics: [id],
        format: idea.format ?? '',
        why: idea.why,
        bridge: idea.bridge,
        caution: idea.caution,
        createdAt: '',
      })
    }
  }
  return out
}

export const TOPIC_CHOICES = TOPICS.filter(t => t.id !== 'umum').map(t => ({ id: t.id, label: t.label }))
