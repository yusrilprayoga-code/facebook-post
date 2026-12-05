// Fetch a picture and its text from a link: a Facebook photo page (public), any page with an og:image
// (news sites, Instagram/Threads public posts...), or a direct image URL. Facebook posts Facebook only shows to
// logged-in visitors come in through the "Kirim ke Studio" bookmark instead (shared/bookmarklet.ts).
import { isIP } from 'node:net'

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const MAX_HTML = 4 * 1024 * 1024
const MAX_IMAGE = 30 * 1024 * 1024

export interface FetchedSource {
  finalUrl: string
  imageUrl: string
  image: Buffer
  title?: string
  description?: string
  text?: string // what the copy writer should start from
  site?: string
  author?: string
}

export class SourceError extends Error {}

function checkUrl(raw: string): URL {
  let u: URL
  try {
    u = new URL(raw.trim())
  } catch {
    throw new SourceError('Link tidak valid. Tempel link lengkap yang diawali https://')
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new SourceError('Hanya link http/https yang bisa diambil.')
  const h = u.hostname.toLowerCase()
  const privateIp = isIP(h) && (/^(10\.|127\.|0\.|169\.254\.|192\.168\.)/.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h) || h === '::1' || h.startsWith('fc') || h.startsWith('fd'))
  if (h === 'localhost' || h.endsWith('.local') || privateIp) throw new SourceError('Link ke jaringan lokal tidak diizinkan.')
  if (h === 'm.facebook.com' || h === 'mbasic.facebook.com' || h === 'web.facebook.com') u.hostname = 'www.facebook.com'
  return u
}

const isFacebook = (u: URL) => /(^|\.)facebook\.com$/.test(u.hostname) || u.hostname === 'fb.com' || u.hostname === 'fb.me'

function decodeEntities(s: string): string {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_m, h: string) => String.fromCodePoint(Number.parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_m, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#039;/g, '\'')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
}

function attrs(tag: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const m of tag.matchAll(/([a-zA-Z_:.-]+)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
    out[(m[1] as string).toLowerCase()] = decodeEntities(m[3] ?? m[4] ?? m[5] ?? '')
  }
  return out
}

/** og:/twitter: meta tags of a page (first value wins, except og:image which keeps all). */
export function readMeta(html: string): { meta: Record<string, string>; images: string[] } {
  const meta: Record<string, string> = {}
  const images: string[] = []
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const a = attrs(m[0])
    const key = (a.property ?? a.name ?? a.itemprop ?? '').toLowerCase()
    const val = a.content
    if (!key || val === undefined) continue
    if (key === 'og:image' || key === 'og:image:secure_url' || key === 'og:image:url' || key === 'twitter:image' || key === 'twitter:image:src' || key === 'image') {
      if (/^https?:\/\//.test(val)) images.push(val)
    }
    if (!(key in meta)) meta[key] = val
  }
  for (const m of html.matchAll(/<link\b[^>]*rel=["']image_src["'][^>]*>/gi)) {
    const href = attrs(m[0]).href
    if (href && /^https?:\/\//.test(href)) images.push(href)
  }
  return { meta, images: [...new Set(images)] }
}

/**
 * A public Facebook photo page (facebook.com/photo/?fbid=…) served to a visitor who is not logged in has no
 * og:image: the photo is named in the page data instead, as "currMedia": {… "image":{"uri":…,"width":…,"height":…}}.
 */
export function readFacebookPhoto(html: string): string[] {
  const at = html.indexOf('"currMedia"')
  if (at < 0) return []
  for (const m of html.slice(at, at + 60_000).matchAll(/"image":(\{[^{}]{0,2000}\})/g)) {
    try {
      const o = JSON.parse(m[1] as string) as { uri?: unknown; width?: unknown }
      if (typeof o.uri === 'string' && /^https:\/\/[^/]*(fbcdn\.net|facebook\.com)\//.test(o.uri) && Number(o.width) >= 200) return [o.uri]
    } catch {
      // not an image object
    }
  }
  return []
}

async function get(url: string, accept: string, referer?: string): Promise<Response> {
  return fetch(url, {
    redirect: 'follow',
    signal: AbortSignal.timeout(25_000),
    headers: {
      'user-agent': UA,
      accept,
      'accept-language': 'id-ID,id;q=0.9,en;q=0.8',
      ...(referer ? { referer } : {}),
    },
  })
}

async function readLimited(res: Response, max: number): Promise<Buffer> {
  const len = Number(res.headers.get('content-length') || 0)
  if (len > max) throw new SourceError('File terlalu besar.')
  const buf = Buffer.from(await res.arrayBuffer())
  if (buf.length > max) throw new SourceError('File terlalu besar.')
  return buf
}

export async function downloadImage(url: string, referer?: string): Promise<Buffer> {
  const res = await get(url, 'image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8', referer)
  if (!res.ok) throw new SourceError(`Gambar tidak bisa diunduh (HTTP ${res.status}).`)
  const type = res.headers.get('content-type') ?? ''
  if (!type.startsWith('image/')) throw new SourceError('Link gambar tidak mengembalikan gambar.')
  return readLimited(res, MAX_IMAGE)
}

/** A photo address the user's own browser showed (the "Kirim ke Studio" bookmark): same checks as a link. */
export async function downloadImageFrom(raw: string): Promise<Buffer> {
  return downloadImage(checkUrl(raw).toString())
}

/** "kompas" from "Kompas.com", "nasional.kompas.com", "detik.co.id". */
function siteKey(site: string): string {
  const labels = site.toLowerCase().replace(/\s+/g, '').split('.').filter(Boolean)
  if (labels.length < 2) return labels[0] ?? ''
  let i = labels.length - 2
  if (i > 0 && /^(co|com|go|ac|or|net|org|sch|web|my|biz)$/.test(labels[i] as string)) i--
  return labels[i] ?? ''
}

/** "Judul berita - Kompas.com" -> "Judul berita" (only when the tail names the site or is a domain). */
export function cleanTitle(title: string | undefined, sites: Array<string | undefined>): string | undefined {
  if (!title) return title
  const parts = title.trim().split(/\s+[|–—-]\s+/)
  if (parts.length < 2) return title.trim()
  const tail = (parts[parts.length - 1] as string).toLowerCase().replace(/\s+/g, '')
  const keys = sites.filter((s): s is string => !!s).map(siteKey).filter(k => k.length > 2)
  if (keys.some(k => tail.includes(k)) || /\.(com|id|net|org|co|tv|news)\b/.test(tail)) parts.pop()
  return parts.join(' - ').trim()
}

// Facebook's own interface pictures (logo, placeholders), never the post photo
const FB_STATIC = /rsrc\.php|static\.xx\.fbcdn\.net|\/images\/fb_icon|safe_image\.php\?.*fb_logo/i

export async function fetchSource(raw: string): Promise<FetchedSource> {
  const u = checkUrl(raw)
  const res = await get(u.toString(), 'text/html,application/xhtml+xml,image/*;q=0.9,*/*;q=0.8')
  const finalUrl = res.url || u.toString()
  const type = res.headers.get('content-type') ?? ''
  const fbLink = isFacebook(u)

  if (type.startsWith('image/')) {
    if (!res.ok) throw new SourceError(`Gambar tidak bisa diunduh (HTTP ${res.status}).`)
    return { finalUrl, imageUrl: finalUrl, image: await readLimited(res, MAX_IMAGE), site: new URL(finalUrl).hostname }
  }
  if (!res.ok && !fbLink) {
    throw new SourceError(res.status === 404 ? 'Halaman tidak ditemukan (404). Cek lagi linknya.' : `Halaman tidak bisa dibuka (HTTP ${res.status}).`)
  }

  // Facebook answers many logged-out requests with an error or login page: nothing to read then
  const html = res.ok ? (await readLimited(res, MAX_HTML)).toString('utf8') : ''
  const { meta, images } = readMeta(html)
  let title = meta['og:title'] ?? meta['twitter:title']
  const description = meta['og:description'] ?? meta['twitter:description'] ?? meta.description
  let author: string | undefined
  let candidates = images.filter(i => !FB_STATIC.test(i))

  const fb = isFacebook(new URL(finalUrl)) || fbLink
  if (fb && !candidates.length) candidates = readFacebookPhoto(html)
  if (fb) {
    // og:title on a post is usually the page name (or "Page - text | Facebook")
    const t = (title ?? '').replace(/\s*\|\s*Facebook\s*$/i, '').trim()
    if (!author && t && t.length <= 60 && t !== description) author = t.split(' - ')[0]?.trim()
    title = t
  }
  if (!candidates.length) {
    throw new SourceError(
      fb
        ? 'Facebook tidak memberikan fotonya ke studio (postingan ini hanya terbuka untuk yang login, atau linknya video). Buka postingannya di browser lalu klik bookmark "Kirim ke Studio", atau salin gambarnya lalu tempel (Ctrl+V).'
        : 'Tidak ada gambar utama (og:image) di halaman ini. Coba link lain, atau upload / tempel gambarnya.',
    )
  }

  const site = meta['og:site_name'] ?? new URL(finalUrl).hostname.replace(/^www\./, '')
  if (!fb) title = cleanTitle(title, [meta['og:site_name'], new URL(finalUrl).hostname])
  // the text to write from: a Facebook post's own text; elsewhere the page title first, then its summary
  const t = title?.trim() ?? ''
  const d = description?.trim() ?? ''
  const text = fb || !t ? d || t : d && !d.toLowerCase().startsWith(t.toLowerCase().slice(0, 40)) ? `${t.replace(/[.!?:]*$/, '.')} ${d}` : d || t
  let lastErr: unknown
  for (const imageUrl of candidates.slice(0, 4)) {
    try {
      const image = await downloadImage(imageUrl, finalUrl)
      return {
        finalUrl,
        imageUrl,
        image,
        title: t || undefined,
        description: d || undefined,
        text: text || undefined,
        site,
        author,
      }
    } catch (err) {
      lastErr = err
    }
  }
  throw lastErr instanceof Error ? lastErr : new SourceError('Gambar tidak bisa diunduh.')
}
