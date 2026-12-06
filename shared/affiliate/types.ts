// The Afiliasi menu: the creator's shelf (products they have, so they can film them) and the weekly plan of cart
// videos. Each plan item points at a post (or sky event); its video lives in that post's plan, data/video/<id>.json.
import type { PostDoc } from '../types'
import type { ShootFormat, ShootPlan, VideoRender } from '../video/types'

/** A product the creator has, or a sample of it. Cart videos are only planned for these. */
export interface ShelfProduct {
  id: string
  name: string // exactly as in the cart
  search: string // what buyers type in TikTok search, e.g. "mainan kucing interaktif"
  keywords: string[] // to find it in TikTok Shop
  topics: string[] // content topics it fits (topic pack ids: kucing, anjing, langit…)
  format: ShootFormat | '' // how to film it; '' = guessed from the name
  why: string // why it fits the content
  bridge: string // the line from the fact to the product
  caution: string // what not to claim
  createdAt: string
}

export type PlanStatus = 'naskah' | 'rekaman' | 'siap' | 'diposting'

/** The numbers a results file or the creator can give for one video; null = not known (yet). */
export const RESULT_FIELDS = ['views', 'likes', 'comments', 'shares', 'clicks', 'orders', 'commission'] as const
export type ResultField = (typeof RESULT_FIELDS)[number]

/**
 * What a posted cart video did: from TikTok Studio (views, likes, comments, shares), from TikTok Shop (product
 * clicks, orders, commission in rupiah), or typed in. Each import fills what its file has and keeps the rest.
 */
export type VideoResults = Record<ResultField, number | null> & {
  updatedAt: string
  source: 'manual' | 'impor'
}

/** One cart video of the plan. */
export interface PlanItem {
  id: string
  postId: string // a post or a sky event (momen-…)
  productId: string
  keyword: string // the search keyword of this video
  format: ShootFormat
  day: string // YYYY-MM-DD: when to post it
  postedAt: string // '' = not posted yet
  createdAt: string
  link: string // the video on TikTok, once posted ('' = not known)
  results: VideoResults | null
}

/** One day of the whole account, from TikTok Studio's overview download. */
export interface AccountDay {
  date: string // YYYY-MM-DD
  views: number | null // video views
  profileViews: number | null
  likes: number | null
  comments: number | null
  shares: number | null
  followers: number | null // net new followers
}

/** The creator's other videos (not in the plan) in the latest per-video download: what a normal video does. */
export interface Baseline {
  videos: number
  medianViews: number
  from: string // YYYY-MM-DD, '' when the file had no dates
  to: string
  updatedAt: string
}

export interface AffiliateData {
  shelf: ShelfProduct[]
  plan: PlanItem[]
  account: AccountDay[]
  baseline: Baseline | null
}

/** A plan item with what the board shows. */
export interface PlanItemView extends PlanItem {
  status: PlanStatus
  title: string // the post's headline, plain
  moment: boolean
  product: string // the shelf product's name ('' when it left the shelf)
  keywords: string[] // TikTok Shop keywords of the product
  shoot: ShootPlan // the filming script
  clips: number
  footage: number // seconds of footage
  render: VideoRender | null // the latest cart video
  caption: string // the cart caption, ready to paste
  job: { id: string; state: 'antri' | 'render' | 'selesai' | 'gagal'; progress: number } | null
  stale: boolean // the post's video plan has another product now (changed in the Video menu)
  missing: boolean // the post is gone
}

export interface AffiliateState {
  shelf: ShelfProduct[]
  plan: PlanItemView[]
  account: AccountDay[]
  baseline: Baseline | null
  posts: PostDoc[] // thumbnails
  suggestions: ShelfProduct[] // products that fit the topics of the creator's posts, not on the shelf yet
  topics: Array<{ id: string; label: string }>
  tools: { ffmpeg: boolean; ai: boolean; aiLabel: string }
}

/** What an imported results file did. */
export interface ImportReport {
  kind: 'video' | 'akun'
  file: string
  sheet: string // the sheet read ('' for CSV)
  rows: number // data rows read
  fields: string[] // the columns recognised, as labels
  matched: Array<{ itemId: string; title: string; how: 'tautan' | 'caption'; views: number | null; marked: boolean }>
  others: number // per-video rows that are not cart videos of the plan
  days: { count: number; from: string; to: string; added: number } | null // account rows
}
