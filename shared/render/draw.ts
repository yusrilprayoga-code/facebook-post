// One renderer for the editor preview, the PNG export, the batch thumbnails and the tests.
import { fontString } from '../fonts'
import { getTemplate } from '../templates'
import type { Brand, PhotoState, TextStyle, VariantKnobs } from '../types'
import { clamp, drawImageAny, roundRectPath } from './ctx'
import type { Ctx2D, Drawable } from './ctx'
import { anchorBox } from './layers'
import type { LabelLayer, Layer, LogoLayer, PhotoLayer, TextLayer, VLabelLayer } from './layers'
import { drawTextLayout, layoutText } from './text'

export interface RenderDoc {
  templateId: string
  knobs: VariantKnobs
  headline: string
  label: string
  credit: string
  text: TextStyle
  photo: PhotoState | null
}

export interface RenderAssets {
  photo: Drawable | null
  logo: Drawable | null
}

/** Where the photo frame of the template sits (used by the editor to drag/zoom the picture). */
export function photoFrames(doc: RenderDoc, brand: Brand): PhotoLayer[] {
  return buildLayers(doc, brand).filter((l): l is PhotoLayer => l.kind === 'photo')
}

export function buildLayers(doc: RenderDoc, brand: Brand): Layer[] {
  return getTemplate(doc.templateId).build({
    knobs: doc.knobs,
    brand,
    headline: doc.headline,
    label: doc.label,
    credit: doc.credit,
    text: doc.text,
  })
}

export function renderPost(ctx: Ctx2D, doc: RenderDoc, brand: Brand, assets: RenderAssets): void {
  const t = getTemplate(doc.templateId)
  ctx.save()
  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, 0, t.size.w, t.size.h)
  for (const layer of buildLayers(doc, brand)) {
    ctx.save()
    drawLayer(ctx, layer, doc, brand, assets)
    ctx.restore()
  }
  ctx.restore()
}

function drawLayer(ctx: Ctx2D, layer: Layer, doc: RenderDoc, brand: Brand, assets: RenderAssets) {
  switch (layer.kind) {
    case 'photo':
      return drawPhoto(ctx, layer, doc.photo, assets.photo)
    case 'fill':
      ctx.globalAlpha = layer.alpha ?? 1
      ctx.fillStyle = layer.color
      if (layer.shadow) {
        ctx.shadowColor = layer.shadow.color
        ctx.shadowBlur = layer.shadow.blur
        ctx.shadowOffsetY = layer.shadow.y
      }
      if (layer.radius) {
        roundRectPath(ctx, layer.rect.x, layer.rect.y, layer.rect.w, layer.rect.h, layer.radius)
        ctx.fill()
      } else {
        ctx.fillRect(layer.rect.x, layer.rect.y, layer.rect.w, layer.rect.h)
      }
      return
    case 'shape': {
      const [first, ...rest] = layer.points
      if (!first) return
      ctx.globalAlpha = layer.alpha ?? 1
      ctx.fillStyle = layer.color
      ctx.beginPath()
      ctx.moveTo(first[0], first[1])
      for (const [x, y] of rest) ctx.lineTo(x, y)
      ctx.closePath()
      ctx.fill()
      return
    }
    case 'gradient': {
      const g = ctx.createLinearGradient(0, layer.rect.y, 0, layer.rect.y + layer.rect.h)
      for (const [at, color] of layer.stops) g.addColorStop(at, color)
      ctx.fillStyle = g
      ctx.fillRect(layer.rect.x, layer.rect.y, layer.rect.w, layer.rect.h)
      return
    }
    case 'dots': {
      const { rect, gap, r } = layer
      ctx.fillStyle = layer.color
      ctx.beginPath()
      for (let y = rect.y + gap / 2; y < rect.y + rect.h; y += gap) {
        for (let x = rect.x + gap / 2; x < rect.x + rect.w; x += gap) {
          ctx.moveTo(x + r, y)
          ctx.arc(x, y, r, 0, Math.PI * 2)
        }
      }
      ctx.fill()
      return
    }
    case 'line':
      ctx.strokeStyle = layer.color
      ctx.lineWidth = layer.width
      ctx.lineCap = 'butt'
      ctx.beginPath()
      ctx.moveTo(layer.x1, layer.y1)
      ctx.lineTo(layer.x2, layer.y2)
      ctx.stroke()
      return
    case 'text':
      return drawText(ctx, layer)
    case 'label':
      return drawLabel(ctx, layer)
    case 'vlabel':
      return drawVLabel(ctx, layer)
    case 'logo':
      return drawLogo(ctx, layer, brand, assets.logo)
  }
}

/** Source rectangle of the photo for a frame: cover the frame, centre the focus point in `view`, then clamp. */
export function photoSourceRect(layer: PhotoLayer, photo: PhotoState) {
  const { rect } = layer
  const view = layer.view ?? rect
  const R = photo.region
  const zoom = Math.max(1, layer.zoom ?? photo.zoom ?? 1)
  const fx = R.x + clamp(layer.focus?.x ?? photo.focus.x, 0, 1) * R.w
  const fy = R.y + clamp(layer.focus?.y ?? photo.focus.y, 0, 1) * R.h
  const sCover = Math.max(rect.w / R.w, rect.h / R.h)
  const s = Math.max(sCover, Math.max(view.w / R.w, view.h / R.h) * zoom)
  const sw = rect.w / s
  const sh = rect.h / s
  const cx = view.x + view.w / 2
  const cy = view.y + view.h / 2
  const sx = clamp(fx - (cx - rect.x) / s, R.x, R.x + R.w - sw)
  const sy = clamp(fy - (cy - rect.y) / s, R.y, R.y + R.h - sh)
  return { sx, sy, sw, sh, scale: s }
}

function drawPhoto(ctx: Ctx2D, layer: PhotoLayer, photo: PhotoState | null, img: Drawable | null) {
  const { rect } = layer
  roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, layer.radius ?? 0)
  ctx.clip()
  if (!photo || !img) {
    drawPlaceholder(ctx, layer)
    return
  }
  const { sx, sy, sw, sh } = photoSourceRect(layer, photo)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  drawImageAny(ctx, img, sx, sy, sw, sh, rect.x, rect.y, rect.w, rect.h)
  if (layer.shade) {
    ctx.fillStyle = `rgba(0,0,0,${layer.shade})`
    ctx.fillRect(rect.x, rect.y, rect.w, rect.h)
  }
}

function drawPlaceholder(ctx: Ctx2D, layer: PhotoLayer) {
  const { rect } = layer
  const g = ctx.createLinearGradient(0, rect.y, 0, rect.y + rect.h)
  g.addColorStop(0, '#3B3A36')
  g.addColorStop(1, '#23221F')
  ctx.fillStyle = g
  ctx.fillRect(rect.x, rect.y, rect.w, rect.h)
  ctx.strokeStyle = 'rgba(255,255,255,0.05)'
  ctx.lineWidth = 14
  ctx.beginPath()
  for (let d = -rect.h; d < rect.w; d += 46) {
    ctx.moveTo(rect.x + d, rect.y + rect.h)
    ctx.lineTo(rect.x + d + rect.h, rect.y)
  }
  ctx.stroke()
  if (rect.h > 120) {
    const v = layer.view ?? rect
    ctx.fillStyle = 'rgba(255,255,255,0.32)'
    ctx.font = fontString('Montserrat', 700, 30)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('FOTO', v.x + v.w / 2, v.y + v.h / 2)
  }
}

function drawText(ctx: Ctx2D, layer: TextLayer) {
  const { rect, style, extras } = layer
  const layout = layoutText(ctx, layer.text, rect, style)
  const hasText = layout.lines.some(l => l.words.length > 0)
  if (hasText) drawTextLayout(ctx, layout, rect, style)
  if (!extras) return
  const block = hasText ? layout.block : { x: rect.x, y: rect.y + rect.h * 0.3, w: 0, h: rect.h * 0.4 }
  if (extras.rule) {
    const pad = extras.rule.pad ?? 4
    ctx.fillStyle = extras.rule.color
    ctx.fillRect(extras.rule.x - extras.rule.width / 2, block.y - pad, extras.rule.width, block.h + pad * 2)
  }
  if (extras.vlabel) {
    const v = extras.vlabel
    drawVLabel(ctx, { kind: 'vlabel', cx: v.cx, cy: block.y + block.h / 2, text: v.text, font: v.font, size: v.size, weight: v.weight, color: v.color, alpha: v.alpha, dir: 'up' })
  }
  if (extras.topBar && hasText) {
    const t = extras.topBar
    ctx.fillStyle = t.color
    ctx.fillRect(block.x, block.y - t.gap - t.h, t.w, t.h)
  }
}

function trackedWidth(ctx: Ctx2D, text: string, size: number, tracking: number): number {
  if (!tracking) return ctx.measureText(text).width
  const chars = [...text]
  return chars.reduce((a, c) => a + ctx.measureText(c).width, 0) + tracking * size * Math.max(0, chars.length - 1)
}

function fillTracked(ctx: Ctx2D, text: string, x: number, y: number, size: number, tracking: number) {
  if (!tracking) {
    ctx.fillText(text, x, y)
    return
  }
  let cx = x
  for (const c of text) {
    ctx.fillText(c, cx, y)
    cx += ctx.measureText(c).width + tracking * size
  }
}

function drawLabel(ctx: Ctx2D, l: LabelLayer) {
  ctx.font = fontString(l.font, l.weight, l.size)
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  const tracking = l.tracking ?? 0
  const padX = l.padX ?? 0
  const padY = l.padY ?? 0
  const tw = trackedWidth(ctx, l.text, l.size, tracking)
  const bw = tw + padX * 2
  const bh = l.size * 1.2 + padY * 2
  const box = anchorBox(l.x, l.y, bw, bh, l.anchor)
  ctx.globalAlpha = l.alpha ?? 1
  if (l.bg) {
    ctx.fillStyle = l.bg
    roundRectPath(ctx, box.x, box.y, bw, bh, l.radius ?? 0)
    ctx.fill()
  }
  if (l.rules) {
    const r = l.rules
    const cy = box.y + bh / 2
    ctx.fillStyle = r.color
    ctx.fillRect(box.x - r.gap - r.len, cy - r.width / 2, r.len, r.width)
    ctx.fillRect(box.x + bw + r.gap, cy - r.width / 2, r.len, r.width)
  }
  if (l.shadow) {
    ctx.shadowColor = 'rgba(0,0,0,0.6)'
    ctx.shadowBlur = 8
    ctx.shadowOffsetY = 1
  }
  ctx.fillStyle = l.color
  fillTracked(ctx, l.text, box.x + padX, box.y + bh / 2 + l.size * 0.355, l.size, tracking)
}

function drawVLabel(ctx: Ctx2D, l: VLabelLayer) {
  ctx.save()
  ctx.globalAlpha = l.alpha ?? 1
  ctx.translate(l.cx, l.cy)
  ctx.rotate(l.dir === 'up' ? -Math.PI / 2 : Math.PI / 2)
  ctx.font = fontString(l.font, l.weight, l.size)
  ctx.fillStyle = l.color
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.fillText(l.text, 0, l.size * 0.355)
  ctx.restore()
}

function drawLogo(ctx: Ctx2D, l: LogoLayer, brand: Brand, img: Drawable | null) {
  if (brand.logo.mode === 'image' && img && img.width > 0 && img.height > 0) {
    const h = l.h
    const w = img.width * (h / img.height)
    const box = anchorBox(l.x, l.y, w, h, l.anchor)
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    drawImageAny(ctx, img, 0, 0, img.width, img.height, box.x, box.y, w, h)
    return
  }
  // text badge, like the neotivee mark: white letters on a black block
  const text = (brand.logo.text || brand.pageName || 'logo').trim()
  const size = l.h * 0.6
  ctx.font = fontString('Montserrat', 700, size)
  const tw = ctx.measureText(text).width
  const padX = l.h * 0.36
  const w = tw + padX * 2
  const box = anchorBox(l.x, l.y, w, l.h, l.anchor)
  ctx.fillStyle = '#0B0B0B'
  roundRectPath(ctx, box.x, box.y, w, l.h, l.h * 0.1)
  ctx.fill()
  ctx.fillStyle = '#FFFFFF'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.fillText(text, box.x + padX, box.y + l.h / 2 + size * 0.3)
}
