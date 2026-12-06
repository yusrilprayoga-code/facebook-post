import { stripMarks } from '~~/shared/render/text'
import { getTemplate } from '~~/shared/templates'
import type { PostDoc, PostStatus } from '~~/shared/types'

export const STATUS_LABEL: Record<PostStatus, string> = {
  draft: 'Draf',
  siap: 'Siap',
  diekspor: 'Diekspor',
  diunggah: 'Diunggah',
}

export function timeAgo(iso: string): string {
  const s = (Date.now() - new Date(iso).getTime()) / 1000
  if (s < 45) return 'baru saja'
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} mnt lalu`
  if (s < 86400) return `${Math.round(s / 3600)} jam lalu`
  if (s < 86400 * 7) return `${Math.round(s / 86400)} hari lalu`
  return new Date(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })
}

export function hostOf(url?: string): string {
  if (!url) return ''
  try {
    return new URL(url).hostname.replace(/^(www|m|web)\./, '')
  } catch {
    return ''
  }
}

export function templateName(id: string): string {
  return getTemplate(id).name
}

export function plainHeadline(post: Pick<PostDoc, 'headline'>): string {
  return stripMarks(post.headline).replace(/\s+/g, ' ').trim()
}

export function sourceLabel(post: PostDoc): string {
  if (post.source.kind === 'paste') return 'tempel'
  if (post.source.kind === 'upload') return hostOf(post.source.url) || 'upload'
  return post.source.author || hostOf(post.source.url) || 'link'
}

const NUM = new Intl.NumberFormat('id-ID')
const COMPACT = new Intl.NumberFormat('id-ID', { notation: 'compact', maximumFractionDigits: 1 })
const RUPIAH = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 })

/** 12.345 · '–' for unknown */
export const fmtNum = (n: number | null | undefined) => (n === null || n === undefined ? '–' : NUM.format(Math.round(n)))
/** 12,3 rb · 1,2 jt */
export const fmtCompact = (n: number | null | undefined) => (n === null || n === undefined ? '–' : COMPACT.format(n))
/** Rp 12.500 */
export const fmtRupiah = (n: number | null | undefined) => (n === null || n === undefined ? '–' : RUPIAH.format(n))

/** "28 Nov" from YYYY-MM-DD */
export const fmtDay = (d: string, year = false) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}) }) : '')

/** Error text from a failed $fetch (the server sends Indonesian messages). */
export function apiError(err: unknown): string {
  const e = err as { data?: { message?: string; statusMessage?: string }; statusMessage?: string; message?: string } | null
  const m = e?.data?.message || e?.data?.statusMessage || e?.statusMessage || e?.message || ''
  if (!m) return 'Terjadi kesalahan.'
  if (/fetch failed|Failed to fetch|NetworkError|<no response>/i.test(m)) return 'Server studio tidak merespons. Pastikan `npm run dev` masih berjalan.'
  return m
}
