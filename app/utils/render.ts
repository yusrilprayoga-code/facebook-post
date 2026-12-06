// Drawing posts in the browser with the shared renderer (the same code the server and the tests use).
import { FONT_FAMILIES } from '~~/shared/fonts'
import type { Ctx2D } from '~~/shared/render/ctx'
import { designImages, renderPost } from '~~/shared/render/draw'
import type { RenderAssets, RenderDoc } from '~~/shared/render/draw'
import { getTemplate } from '~~/shared/templates'
import type { Brand } from '~~/shared/types'

let fontsReady: Promise<void> | null = null

/** Load every template font face once; canvas text needs them loaded before drawing. */
export function ensureTemplateFonts(): Promise<void> {
  fontsReady ??= Promise.all(
    FONT_FAMILIES.flatMap(f => Object.keys(f.weights).map(w => document.fonts.load(`${w} 48px "${f.family}"`, 'AaBbÀ'))),
  )
    .then(() => undefined)
    .catch(() => undefined)
  return fontsReady
}

const images = new Map<string, Promise<HTMLImageElement | null>>()

export function loadImageCached(src: string): Promise<HTMLImageElement | null> {
  let p = images.get(src)
  if (!p) {
    p = new Promise((resolve) => {
      const img = new Image()
      img.decoding = 'async'
      img.onload = () => resolve(img)
      img.onerror = () => {
        images.delete(src)
        resolve(null)
      }
      img.src = src
    })
    images.set(src, p)
  }
  return p
}

export const mediaUrl = (id: string) => `/api/media/${encodeURIComponent(id)}`

export async function assetsFor(doc: Pick<RenderDoc, 'photo' | 'design'>, brand: Brand): Promise<RenderAssets> {
  const ids = designImages(doc)
  const [photo, logo, ...pictures] = await Promise.all([
    doc.photo ? loadImageCached(mediaUrl(doc.photo.mediaId)) : Promise.resolve(null),
    brand.logo.mode === 'image' && brand.logo.mediaId ? loadImageCached(mediaUrl(brand.logo.mediaId)) : Promise.resolve(null),
    ...ids.map(id => loadImageCached(mediaUrl(id))),
  ])
  return { photo, logo, images: Object.fromEntries(ids.map((id, i) => [id, pictures[i] ?? null])) }
}

/** Draw a post into a visible canvas that is `cssWidth` CSS pixels wide (sharp on high-DPI screens). */
export function paintPost(canvas: HTMLCanvasElement, doc: RenderDoc, brand: Brand, assets: RenderAssets, cssWidth: number): void {
  const t = getTemplate(doc.templateId)
  // zoomed in on the board the sheet can be several thousand CSS pixels wide: at most twice the real size in
  // pixels (sharp enough, and the memory stays small)
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5, (t.size.w * 2) / Math.max(1, cssWidth))
  const w = Math.max(1, Math.round(cssWidth * dpr))
  const h = Math.max(1, Math.round(((cssWidth * t.size.h) / t.size.w) * dpr))
  if (canvas.width !== w) canvas.width = w
  if (canvas.height !== h) canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, w, h)
  ctx.scale(w / t.size.w, h / t.size.h)
  renderPost(ctx as unknown as Ctx2D, doc, brand, assets)
}

/** The full-size PNG of a post (1080 px wide). */
export async function renderPostBlob(doc: RenderDoc, brand: Brand, assets?: RenderAssets): Promise<Blob> {
  await ensureTemplateFonts()
  const a = assets ?? (await assetsFor(doc, brand))
  const t = getTemplate(doc.templateId)
  const c = document.createElement('canvas')
  c.width = t.size.w
  c.height = t.size.h
  const ctx = c.getContext('2d')
  if (!ctx) throw new Error('Canvas tidak tersedia di browser ini.')
  renderPost(ctx as unknown as Ctx2D, doc, brand, a)
  return new Promise((resolve, reject) => c.toBlob(b => (b ? resolve(b) : reject(new Error('Gagal membuat PNG.'))), 'image/png'))
}
