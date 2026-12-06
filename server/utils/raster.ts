// Server-side pixels: decode pictures, read pixels for detection, and render posts to PNG with the
// same renderer the browser uses (@napi-rs/canvas speaks the Canvas 2D API).
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { GlobalFonts, createCanvas, loadImage } from '@napi-rs/canvas'
import type { Image } from '@napi-rs/canvas'
import { FONT_FAMILIES, setFontNamer } from '../../shared/fonts'
import type { Ctx2D, Drawable } from '../../shared/render/ctx'
import { renderPost } from '../../shared/render/draw'
import type { RenderDoc } from '../../shared/render/draw'
import { getTemplate } from '../../shared/templates'
import type { Brand, PixelData } from '../../shared/types'

let fontsReady = false

/**
 * Register the template fonts once (same TTF files the browser loads). Each weight gets its own family
 * name, because Skia matches an installed system font of the same name and then ignores the weight.
 */
export function registerFonts(dir: string): void {
  if (fontsReady) return
  if (!existsSync(dir)) throw new Error(`Folder font tidak ditemukan: ${dir}`)
  const files = new Set(readdirSync(dir))
  for (const fam of FONT_FAMILIES) {
    for (const [weight, file] of Object.entries(fam.weights)) {
      if (files.has(file)) GlobalFonts.registerFromPath(join(dir, file), serverFamily(fam.family, Number(weight)))
    }
  }
  setFontNamer((family, weight) => ({ family: serverFamily(family, weight), weight: 400 }))
  fontsReady = true
}

function serverFamily(family: string, weight: number): string {
  return `${family} W${weight}`
}

export async function decodeImage(data: Buffer | Uint8Array): Promise<Image> {
  return loadImage(Buffer.from(data))
}

/** Pixels of an image scaled to at most `maxW` wide (detection and saliency do not need more). */
export function imagePixels(img: Image, maxW = 360): { px: PixelData; scale: number } {
  const scale = Math.min(1, maxW / img.width)
  const w = Math.max(1, Math.round(img.width * scale))
  const h = Math.max(1, Math.round(img.height * scale))
  const c = createCanvas(w, h)
  const ctx = c.getContext('2d')
  ctx.drawImage(img, 0, 0, w, h)
  const d = ctx.getImageData(0, 0, w, h)
  return { px: { width: w, height: h, data: d.data }, scale }
}

/** A part of the picture as PNG, made easy to read for OCR (grey, dark text on light, enlarged). */
export function ocrCrop(img: Image, r: { x: number; y: number; w: number; h: number }, darkBackground: boolean): Buffer {
  const k = Math.max(1, Math.min(3, 1400 / r.w))
  const w = Math.round(r.w * k)
  const h = Math.round(r.h * k)
  const c = createCanvas(w, h)
  const ctx = c.getContext('2d')
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, r.x, r.y, r.w, r.h, 0, 0, w, h)
  const d = ctx.getImageData(0, 0, w, h)
  const a = d.data
  for (let i = 0; i < a.length; i += 4) {
    let l = 0.299 * (a[i] ?? 0) + 0.587 * (a[i + 1] ?? 0) + 0.114 * (a[i + 2] ?? 0)
    if (darkBackground) l = 255 - l
    const v = l > 150 ? 255 : l < 90 ? 0 : (l - 90) * (255 / 60)
    a[i] = v
    a[i + 1] = v
    a[i + 2] = v
    a[i + 3] = 255
  }
  ctx.putImageData(d, 0, 0)
  return c.toBuffer('image/png')
}

export async function renderPng(
  doc: RenderDoc, brand: Brand, photo: Drawable | null, logo: Drawable | null, width = 1080, images: Record<string, Drawable | null> = {},
): Promise<Buffer> {
  const t = getTemplate(doc.templateId)
  const s = width / t.size.w
  const c = createCanvas(Math.round(t.size.w * s), Math.round(t.size.h * s))
  const ctx = c.getContext('2d')
  ctx.scale(s, s)
  renderPost(ctx as unknown as Ctx2D, doc, brand, { photo, logo, images })
  return c.toBuffer('image/png')
}

export async function reencodeJpeg(img: Image, quality = 92): Promise<Buffer> {
  const c = createCanvas(img.width, img.height)
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, 0, img.width, img.height)
  ctx.drawImage(img, 0, 0)
  return c.toBuffer('image/jpeg', quality)
}
