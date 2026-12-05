// Finds the photo inside a "news card" picture: many pages post one image made of a photo plus a solid
// caption panel (white, black, coloured) above or below it. We keep only the photo part, so it can go into
// our own template, and we remember where the caption panel was (its text is read by OCR on the server).
//
// Works on small RGBA pixels (about 360 px wide is plenty); returns rectangles in those pixels.
import { rgbToHex } from './color'
import type { Detection, PixelData, Rect } from './types'

type RGB = [number, number, number]

const hist = new Uint32Array(4096)
const sums = new Float64Array(4096 * 3)

function px(data: PixelData['data'], o: number): RGB {
  const a = data[o + 3] ?? 255
  if (a < 128) return [255, 255, 255] // transparent counts as white
  return [data[o] ?? 0, data[o + 1] ?? 0, data[o + 2] ?? 0]
}

function dist(a: RGB, b: RGB): number {
  const dr = a[0] - b[0]
  const dg = a[1] - b[1]
  const db = a[2] - b[2]
  return Math.sqrt(dr * dr + dg * dg + db * db)
}

interface LineStat { color: RGB; cov: number }

/** Dominant colour of a line of pixels and the share of pixels close to it. */
function lineStat(p: PixelData, start: number, step: number, count: number, tol: number): LineStat {
  hist.fill(0)
  sums.fill(0)
  for (let k = 0; k < count; k++) {
    const [r, g, b] = px(p.data, (start + k * step) * 4)
    const bin = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4)
    hist[bin] = (hist[bin] ?? 0) + 1
    sums[bin * 3] = (sums[bin * 3] ?? 0) + r
    sums[bin * 3 + 1] = (sums[bin * 3 + 1] ?? 0) + g
    sums[bin * 3 + 2] = (sums[bin * 3 + 2] ?? 0) + b
  }
  let best = 0
  for (let i = 1; i < 4096; i++) if ((hist[i] ?? 0) > (hist[best] ?? 0)) best = i
  const n = Math.max(1, hist[best] ?? 1)
  const color: RGB = [(sums[best * 3] ?? 0) / n, (sums[best * 3 + 1] ?? 0) / n, (sums[best * 3 + 2] ?? 0) / n]
  return { color, cov: coverage(p, start, step, count, color, tol) }
}

function coverage(p: PixelData, start: number, step: number, count: number, color: RGB, tol: number): number {
  let near = 0
  for (let k = 0; k < count; k++) if (dist(px(p.data, (start + k * step) * 4), color) <= tol) near++
  return near / Math.max(1, count)
}

interface Band { inner: number; outer: number; color: RGB } // inner = row next to the photo, outer = row next to the edge

/**
 * A caption panel on one side: a uniform band (with some text rows in it) that meets the photo at a sharp edge.
 * `rows[y]` are per-row stats of the whole image.
 */
function findPanel(p: PixelData, rows: LineStat[], side: 'top' | 'bottom'): Band | null {
  const h = rows.length
  const w = p.width
  const dir = side === 'bottom' ? -1 : 1 // walking from the edge toward the middle
  const edge = side === 'bottom' ? h - 1 : 0
  const at = (i: number) => edge + dir * i // i-th row from the edge

  // 1. a run of >= 3 uniform rows starting within the outer 10% (a thin photo strip may sit at the very edge)
  let anchor = -1
  for (let i = 0; i < h * 0.1; i++) {
    let ok = true
    for (let k = 0; k < 3; k++) {
      const r = rows[at(i + k)]
      const r0 = rows[at(i)]
      if (!r || !r0 || r.cov < 0.92 || dist(r.color, r0.color) > 14) ok = false
    }
    if (ok) {
      anchor = i
      break
    }
  }
  if (anchor < 0) return null
  const ref = rows[at(anchor)]!.color

  // 2. share of panel-coloured pixels on every row (text rows still have plenty of background)
  const covRef = rows.map((_, y) => coverage(p, y * w, 1, w, ref, 34))

  // 3. walk inward; text rows dip, so allow gaps of up to 6% of the height
  const gapMax = Math.max(3, Math.round(h * 0.06))
  let inner = anchor
  let gap = 0
  let textRows = 0
  for (let i = anchor; i < h * 0.75; i++) {
    const c = covRef[at(i)] ?? 0
    if (c >= 0.35) {
      inner = i
      gap = 0
      if (c < 0.95) textRows++
    } else if (++gap > gapMax) {
      break
    }
  }
  // 4. walk outward to the real edge of the panel (a photo strip may follow)
  let outer = anchor
  for (let i = anchor - 1; i >= 0; i--) {
    if ((covRef[at(i)] ?? 0) >= 0.6) outer = i
    else break
  }

  const bandH = inner - outer + 1
  if (bandH < h * 0.08 || bandH > h * 0.62) return null
  // a caption panel carries text; a plain band with no text is a border, handled by trimBorders
  if (textRows < Math.max(2, h * 0.02)) return null
  // the photo side right next to the panel must look different (a sharp edge, not a sky gradient)
  let beyond = 0
  const win = Math.max(3, Math.round(h * 0.04))
  for (let i = inner + 1; i <= inner + win && i < h; i++) beyond += covRef[at(i)] ?? 0
  if (beyond / win > 0.4) return null

  return { inner: at(inner), outer: at(outer), color: ref }
}

/** Cut plain borders (white frames, black bars) around a rectangle. */
function trimBorders(p: PixelData, r: Rect): Rect {
  let { x, y, w, h } = r
  const rowU = (yy: number) => lineStat(p, yy * p.width + x, 1, w, 20).cov >= 0.97
  const colU = (xx: number) => lineStat(p, y * p.width + xx, p.width, h, 20).cov >= 0.97
  const maxV = Math.round(h * 0.12)
  const maxH = Math.round(w * 0.12)
  let t = 0
  while (t < maxV && rowU(y + t)) t++
  let b = 0
  while (b < maxV && rowU(y + h - 1 - b)) b++
  y += t
  h -= t + b
  let l = 0
  while (l < maxH && colU(x + l)) l++
  let rr = 0
  while (rr < maxH && colU(x + w - 1 - rr)) rr++
  x += l
  w -= l + rr
  return { x, y, w: Math.max(1, w), h: Math.max(1, h) }
}

export function detectPhotoRegion(p: PixelData): Detection {
  const { width: w, height: h } = p
  const full: Rect = { x: 0, y: 0, w, h }
  if (w < 8 || h < 8) return { region: full, panel: null, panelColor: null, panelSide: null }

  const rows: LineStat[] = []
  for (let y = 0; y < h; y++) rows.push(lineStat(p, y * w, 1, w, 34))

  const bottom = findPanel(p, rows, 'bottom')
  const top = findPanel(p, rows, 'top')

  let y0 = 0
  let y1 = h
  let panel: Rect | null = null
  let panelColor: string | null = null
  let panelSide: Detection['panelSide'] = null
  // prefer the bigger panel when both sides claim one
  const pickBottom = bottom && (!top || (bottom.inner - bottom.outer) * -1 >= top.inner - top.outer)
  if (bottom && pickBottom) {
    y1 = bottom.inner
    panel = { x: 0, y: bottom.inner, w, h: bottom.outer - bottom.inner + 1 }
    panelColor = rgbToHex(...bottom.color)
    panelSide = 'bottom'
    if (top && top.inner + 1 < y1 * 0.5) y0 = top.inner + 1
  } else if (top) {
    y0 = top.inner + 1
    panel = { x: 0, y: top.outer, w, h: top.inner - top.outer + 1 }
    panelColor = rgbToHex(...top.color)
    panelSide = 'top'
  }
  if (y1 - y0 < h * 0.3) {
    y0 = 0
    y1 = h
    panel = null
    panelColor = null
    panelSide = null
  }
  const region = trimBorders(p, { x: 0, y: y0, w, h: y1 - y0 })
  return { region, panel, panelColor, panelSide }
}

export function scaleRect(r: Rect, s: number, maxW: number, maxH: number): Rect {
  const x = Math.max(0, Math.round(r.x * s))
  const y = Math.max(0, Math.round(r.y * s))
  return {
    x,
    y,
    w: Math.max(1, Math.min(maxW - x, Math.round(r.w * s))),
    h: Math.max(1, Math.min(maxH - y, Math.round(r.h * s))),
  }
}
