// The Afiliasi menu on disk: data/affiliate.json holds the creator's shelf and the weekly plan. The videos
// themselves stay in each post's video plan (data/video/<id>.json), so the Video menu shows the same cart video.
import { existsSync } from 'node:fs'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { providerLabel } from '../../shared/ai'
import { normalizeAccountDay, normalizeResults } from '../../shared/affiliate/import'
import { candidateOf, suggestProducts, TOPIC_CHOICES } from '../../shared/affiliate/planner'
import type { AccountDay, AffiliateData, AffiliateState, Baseline, PlanItem, PlanItemView, ShelfProduct } from '../../shared/affiliate/types'
import { stripMarks } from '../../shared/render/text'
import { activeMoments, momentById, momentPost } from '../../shared/video/moments'
import { cartCaption, cartSeconds } from '../../shared/video/plan'
import { SHOOT_FORMATS } from '../../shared/video/types'
import type { ProductIdea, ShootFormat } from '../../shared/video/types'

const ID = /^[a-z0-9]{4,24}$/
const DAY = /^\d{4}-\d{2}-\d{2}$/
const FORMAT_IDS = new Set(SHOOT_FORMATS.map(f => f.id))
const TOPIC_IDS = new Set(TOPIC_CHOICES.map(t => t.id))

export const affiliateId = () => randomBytes(5).toString('hex')

function file(): string {
  return join(studioPaths().data, 'affiliate.json')
}

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

export function normalizeShelfProduct(raw: Partial<ShelfProduct> | null | undefined): ShelfProduct | null {
  if (!raw || typeof raw !== 'object') return null
  const name = str(raw.name, 60)
  if (!name) return null
  return {
    id: ID.test(String(raw.id)) ? String(raw.id) : affiliateId(),
    name,
    search: str(raw.search, 60).toLowerCase(),
    keywords: (Array.isArray(raw.keywords) ? raw.keywords : []).map(k => str(k, 60)).filter(Boolean).slice(0, 4),
    topics: (Array.isArray(raw.topics) ? raw.topics : []).map(t => String(t)).filter(t => TOPIC_IDS.has(t)).slice(0, 6),
    format: FORMAT_IDS.has(raw.format as ShootFormat) ? (raw.format as ShootFormat) : '',
    why: str(raw.why, 240),
    bridge: str(raw.bridge, 180),
    caution: str(raw.caution, 240),
    createdAt: str(raw.createdAt, 40) || new Date().toISOString(),
  }
}

export function normalizePlanItem(raw: Partial<PlanItem> | null | undefined): PlanItem | null {
  if (!raw || typeof raw !== 'object' || !ID.test(String(raw.id)) || !ID.test(String(raw.productId))) return null
  const postId = String(raw.postId ?? '')
  if (!/^(?:[a-z0-9]{6,40}|momen-[a-z0-9-]{3,40})$/.test(postId)) return null
  return {
    id: String(raw.id),
    postId,
    productId: String(raw.productId),
    keyword: str(raw.keyword, 60).toLowerCase(),
    format: FORMAT_IDS.has(raw.format as ShootFormat) ? (raw.format as ShootFormat) : 'demo',
    day: DAY.test(String(raw.day)) ? String(raw.day) : '',
    postedAt: str(raw.postedAt, 40),
    createdAt: str(raw.createdAt, 40) || new Date().toISOString(),
    link: cleanVideoLink(raw.link),
    results: normalizeResults(raw.results),
  }
}

/** A TikTok link as given, or '' for anything else (it is shown as a link on the page). */
export function cleanVideoLink(v: unknown): string {
  const s = typeof v === 'string' ? v.trim().slice(0, 300) : ''
  return /^https:\/\/([a-z0-9-]+\.)?tiktok\.com\/\S+$/i.test(s) ? s : ''
}

function normalizeBaseline(raw: unknown): Baseline | null {
  if (!raw || typeof raw !== 'object') return null
  const b = raw as Partial<Baseline>
  const videos = Math.round(Number(b.videos))
  const medianViews = Math.round(Number(b.medianViews))
  if (!(videos > 0) || !(medianViews >= 0)) return null
  return { videos, medianViews, from: DAY.test(String(b.from)) ? String(b.from) : '', to: DAY.test(String(b.to)) ? String(b.to) : '', updatedAt: str(b.updatedAt, 40) }
}

const EMPTY = (): AffiliateData => ({ shelf: [], plan: [], account: [], baseline: null })

export async function readAffiliate(): Promise<AffiliateData> {
  if (!existsSync(file())) return EMPTY()
  try {
    const raw = JSON.parse(await readFile(file(), 'utf8')) as Partial<AffiliateData>
    return {
      shelf: (Array.isArray(raw.shelf) ? raw.shelf : []).map(normalizeShelfProduct).filter((p): p is ShelfProduct => !!p).slice(0, 60),
      // the plan is also the record of what was posted and what it did: kept for a long while
      plan: (Array.isArray(raw.plan) ? raw.plan : []).map(normalizePlanItem).filter((i): i is PlanItem => !!i).slice(-1500),
      account: (Array.isArray(raw.account) ? raw.account : []).map(normalizeAccountDay).filter((d): d is AccountDay => !!d).slice(-730),
      baseline: normalizeBaseline(raw.baseline),
    }
  } catch {
    return EMPTY()
  }
}

export async function writeAffiliate(d: AffiliateData): Promise<AffiliateData> {
  await mkdir(studioPaths().data, { recursive: true })
  const tmp = `${file()}.${randomBytes(3).toString('hex')}.tmp`
  await writeFile(tmp, `${JSON.stringify(d, null, 2)}\n`, 'utf8')
  await rename(tmp, file())
  return d
}

let chain: Promise<unknown> = Promise.resolve()
export function withAffiliateLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = chain.then(fn, fn)
  chain = run.catch(() => undefined)
  return run
}

/** A shelf product as an idea in a post's video plan (marked, so rewriting the fact video keeps it). */
export function shelfIdea(p: ShelfProduct, format: ShootFormat): ProductIdea {
  return {
    product: p.name,
    keywords: p.keywords.length ? p.keywords : [p.search || p.name.toLowerCase()],
    bridge: p.bridge || `Ada ${p.name.toLowerCase()} yang nyambung banget sama ini.`,
    why: p.why,
    audience: '',
    caution: p.caution,
    format,
    fromShelf: p.id,
  }
}

/** Posts and the sky events still ahead, as the planner sees them; `busy` marks the ones already in use. */
export async function plannerCandidates(plan: PlanItem[]) {
  const posts = await readPosts()
  const planned = new Set(plan.map(i => i.postId))
  const cands = []
  const moments = new Map(activeMoments().map(m => [m.id, m.until]))
  for (const p of [...posts, ...activeMoments().map(momentPost)]) {
    const f = join(studioPaths().data, 'video', `${p.id}.json`)
    let used = planned.has(p.id)
    if (!used && existsSync(f)) {
      try {
        const d = JSON.parse(await readFile(f, 'utf8')) as { cart?: { clips?: unknown[]; renders?: unknown[] } }
        used = (d.cart?.clips?.length ?? 0) > 0 || (d.cart?.renders?.length ?? 0) > 0
      } catch {}
    }
    const until = moments.get(p.id)
    cands.push(until ? { ...candidateOf(p, used), until } : candidateOf(p, used))
  }
  return { posts, cands }
}

async function viewOf(item: PlanItem, shelf: ShelfProduct[], emoji: boolean): Promise<PlanItemView> {
  const product = shelf.find(p => p.id === item.productId)
  const job = pendingVideoJobs(item.postId).find(j => j.kind === 'keranjang')
  const base = { ...item, product: product?.name ?? '', keywords: product?.keywords ?? [], job: job ? { id: job.id, state: job.state, progress: job.progress } : null }
  try {
    const { post, doc } = await loadVideo(item.postId)
    const m = momentById(item.postId)
    const status = item.postedAt ? 'diposting' : doc.cart.renders.length ? 'siap' : doc.cart.clips.length ? 'rekaman' : 'naskah'
    return {
      ...base,
      status,
      title: m ? m.title : stripMarks(post.headline).replace(/\s+/g, ' ').trim(),
      moment: !!m,
      shoot: doc.shoot,
      clips: doc.cart.clips.length,
      footage: cartSeconds(doc.cart),
      render: doc.cart.renders[0] ?? null,
      caption: cartCaption(doc, emoji),
      stale: doc.chosen < 0 || doc.ideas[doc.chosen]?.fromShelf !== item.productId,
      missing: false,
    }
  } catch {
    return {
      ...base, status: item.postedAt ? 'diposting' : 'naskah', title: '(post sudah dihapus)', moment: false,
      shoot: { format: item.format, mode: 'offline', product: '', keyword: item.keyword, question: '', shots: [], caption: '', createdAt: '' },
      clips: 0, footage: 0, render: null, caption: '', stale: true, missing: true,
    }
  }
}

export async function affiliateState(): Promise<AffiliateState> {
  const data = await readAffiliate()
  const brand = await readBrand()
  const { posts, cands } = await plannerCandidates(data.plan)
  const plan: PlanItemView[] = []
  for (const item of data.plan) plan.push(await viewOf(item, data.shelf, brand.emoji))
  plan.sort((a, b) => (a.day || '9').localeCompare(b.day || '9') || a.createdAt.localeCompare(b.createdAt))
  const ai = brand.ai === 'auto' ? planAi(brand, aiConfig()) : null
  return {
    shelf: data.shelf,
    plan,
    account: data.account,
    baseline: data.baseline,
    posts,
    suggestions: suggestProducts(cands, data.shelf),
    topics: TOPIC_CHOICES,
    tools: { ffmpeg: !!findFfmpeg(), ai: !!ai, aiLabel: ai ? `${providerLabel(ai.provider)} (${ai.model})` : '' },
  }
}
