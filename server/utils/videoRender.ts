// The paper-collage video ("kolase kertas"): the post's photo printed on paper, torn strips with the text,
// tape, a marker highlight, 12 fps stop motion with a slow push-in, and a torn-page cut between scenes.
// Everything is drawn here with @napi-rs/canvas, one frame at a time; videoEncode.ts pipes the frames to ffmpeg.
// No AI images and no generated paper layers: every texture is drawn in code from a seed, so a render repeats.
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { GlobalFonts, createCanvas } from '@napi-rs/canvas'
import type { Canvas, Image, SKRSContext2D } from '@napi-rs/canvas'
import { hashString, mulberry32 } from '../../shared/random'
import type { Rng } from '../../shared/random'
import { parseMarks } from '../../shared/render/text'
import type { Rect } from '../../shared/types'
import { FPS, WIPE, plain, timeline } from '../../shared/video/plan'
import type { TimedScene } from '../../shared/video/plan'
import type { PhotoLook, VideoDoc, VideoPalette, VideoScene } from '../../shared/video/types'

export const VW = 1080
export const VH = 1920

type Ctx = SKRSContext2D
type Pt = [number, number]
/** A decoded photo, or a picture the studio drew itself (the night sky of a moment). */
export type Picture = Image | Canvas

// TikTok covers the top (tabs), the right side (buttons) and the bottom (caption, product link): keep text inside.
const TOP = 210
const BOTTOM = 1480
const CX = 520

// ---------- fonts ----------

const FONT_FILES: Array<[string, string]> = [
  ['InstrumentSerif-Regular.ttf', 'Kolase Serif'],
  ['PermanentMarker-Regular.ttf', 'Kolase Marker'],
  ['Montserrat-SemiBold.ttf', 'Kolase Sans'],
  ['Montserrat-ExtraBold.ttf', 'Kolase Sans Bold'],
  ['BebasNeue-Regular.ttf', 'Kolase Stamp'],
  ['Anton-Regular.ttf', 'Kolase Big'],
]

let fontsReady = false

/** The video's own font names, so an installed system font of the same name never takes over. */
export function registerVideoFonts(dir: string): void {
  if (fontsReady) return
  const missing = FONT_FILES.filter(([f]) => !existsSync(join(dir, f))).map(([f]) => f)
  if (missing.length) throw new Error(`Font video tidak ada di ${dir}: ${missing.join(', ')}`)
  for (const [file, family] of FONT_FILES) GlobalFonts.registerFromPath(join(dir, file), family)
  fontsReady = true
}

const FONT = {
  serif: (px: number) => `${Math.round(px)}px "Kolase Serif"`,
  marker: (px: number) => `${Math.round(px)}px "Kolase Marker"`,
  sans: (px: number) => `${Math.round(px)}px "Kolase Sans"`,
  bold: (px: number) => `${Math.round(px)}px "Kolase Sans Bold"`,
  stamp: (px: number) => `${Math.round(px)}px "Kolase Stamp"`,
  big: (px: number) => `${Math.round(px)}px "Kolase Big"`,
}

// ---------- palettes ----------

interface Pal {
  bg: string // the desk paper
  bg2: string // a darker scrap of the same paper
  scrap: string // a coloured scrap
  grid: string // graph paper
  paper: string // strips and notes
  print: string // photo print border
  ink: string
  hl: string // the one yellow
  red: string // stamps and marker circles
  tape: string
  dark: boolean
}

const PAL: Record<VideoPalette, Pal> = {
  kertas: { bg: '#E8DDC6', bg2: '#D6C6A6', scrap: '#7F9CB0', grid: '#F3EDE0', paper: '#F7F1E3', print: '#FBF8F1', ink: '#1E1A15', hl: '#F2C230', red: '#C4553C', tape: 'rgba(238, 228, 202, 0.82)', dark: false },
  biru: { bg: '#91A9BA', bg2: '#7D96A8', scrap: '#E3D7BE', grid: '#F1ECE1', paper: '#F5EFE2', print: '#FBF8F1', ink: '#1B2129', hl: '#F4C531', red: '#C4553C', tape: 'rgba(242, 235, 214, 0.8)', dark: false },
  malam: { bg: '#1E232B', bg2: '#2A313C', scrap: '#3B4858', grid: '#EDE5D2', paper: '#EFE6D3', print: '#F6F1E6', ink: '#15181D', hl: '#F2C230', red: '#D0603F', tape: 'rgba(232, 222, 198, 0.72)', dark: true },
}

// ---------- small helpers ----------

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
const deg = (d: number) => (d * Math.PI) / 180

function canvas(w: number, h: number): { c: Canvas; ctx: Ctx } {
  const c = createCanvas(Math.max(1, Math.ceil(w)), Math.max(1, Math.ceil(h)))
  return { c, ctx: c.getContext('2d') }
}

function trace(ctx: Ctx, pts: Pt[]): void {
  ctx.beginPath()
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
  ctx.closePath()
}

type Edge = 'cut' | 'torn'
interface Sides { t: Edge; r: Edge; b: Edge; l: Edge }
const CUT: Sides = { t: 'cut', r: 'cut', b: 'cut', l: 'cut' }
const TORN: Sides = { t: 'torn', r: 'torn', b: 'torn', l: 'torn' }
const TORN_TB: Sides = { t: 'torn', r: 'cut', b: 'torn', l: 'cut' }
const TORN_LR: Sides = { t: 'cut', r: 'torn', b: 'cut', l: 'torn' }

/** The outline of a sheet, clockwise from the top left: straight where it was cut, ragged where it was torn. */
function sheet(rng: Rng, x: number, y: number, w: number, h: number, sides: Sides, amp = 5): Pt[] {
  const pts: Pt[] = []
  const edge = (x0: number, y0: number, x1: number, y1: number, e: Edge) => {
    const len = Math.hypot(x1 - x0, y1 - y0) || 1
    const n = e === 'torn' ? Math.max(3, Math.round(len / 6)) : 1
    const nx = (y1 - y0) / len // outward normal of a clockwise outline (y down)
    const ny = -(x1 - x0) / len
    let vel = 0
    let wob = 0
    for (let i = 0; i < n; i++) {
      const t = i / n
      let d = 0
      if (e === 'torn' && i > 0) {
        vel = vel * 0.8 + (rng() - 0.5) * 0.9
        wob = wob * 0.85 + vel * 0.5
        d = wob * amp * 0.45 + (rng() - 0.5) * amp * 1.2 - amp * 0.35 // mostly inward: a tear never adds paper
      }
      pts.push([x0 + (x1 - x0) * t + nx * d, y0 + (y1 - y0) * t + ny * d])
    }
  }
  edge(x, y, x + w, y, sides.t)
  edge(x + w, y, x + w, y + h, sides.r)
  edge(x + w, y + h, x, y + h, sides.b)
  edge(x, y + h, x, y, sides.l)
  return pts
}

/** Specks and short fibres, so flat colour reads as paper. */
function grain(ctx: Ctx, rng: Rng, x: number, y: number, w: number, h: number, dark: boolean, density = 1): void {
  const specks = Math.round((w * h) / 700 * density)
  for (let i = 0; i < specks; i++) {
    const a = 0.03 + rng() * 0.09
    ctx.fillStyle = dark ? `rgba(255,248,230,${a * 0.7})` : `rgba(70,45,20,${a})`
    const s = 0.8 + rng() * 1.6
    ctx.fillRect(x + rng() * w, y + rng() * h, s, s)
  }
  const fibres = Math.round((w * h) / 5200 * density)
  ctx.lineWidth = 1
  for (let i = 0; i < fibres; i++) {
    const px = x + rng() * w
    const py = y + rng() * h
    const len = 6 + rng() * 22
    const a = rng() * Math.PI
    ctx.strokeStyle = dark ? `rgba(255,248,230,${0.03 + rng() * 0.04})` : rng() < 0.5 ? `rgba(80,55,25,${0.04 + rng() * 0.05})` : `rgba(255,255,255,${0.12 + rng() * 0.12})`
    ctx.beginPath()
    ctx.moveTo(px, py)
    ctx.quadraticCurveTo(px + Math.cos(a) * len * 0.5 + (rng() - 0.5) * 6, py + Math.sin(a) * len * 0.5 + (rng() - 0.5) * 6, px + Math.cos(a) * len, py + Math.sin(a) * len)
    ctx.stroke()
  }
}

// ---------- text ----------

interface Part { text: string; hl: boolean; w: number }
interface Word { parts: Part[]; w: number } // "*Biru*," is one word: a marked part and a comma
interface Line { words: Word[]; w: number }
export interface TextBlock { size: number; lineH: number; lines: Line[]; space: number; w: number; h: number; font: (px: number) => string }

function layoutWords(ctx: Ctx, src: string, font: string, maxW: number): { lines: Line[]; space: number } {
  ctx.font = font
  const space = ctx.measureText(' ').width
  const tokens: Array<Word | null> = [] // null = forced line break
  let glue = false // text right after a mark, with no space, belongs to the same word
  for (const seg of parseMarks(src.replace(/\r/g, ''))) {
    for (const piece of seg.text.split(/(\s+)/)) {
      if (!piece) continue
      if (/^\s+$/.test(piece)) {
        for (let k = (piece.match(/\n/g) ?? []).length; k > 0; k--) tokens.push(null)
        glue = false
        continue
      }
      const part: Part = { text: piece, hl: seg.hl, w: ctx.measureText(piece).width }
      const last = tokens[tokens.length - 1]
      if (glue && last) {
        last.parts.push(part)
        last.w += part.w
      } else {
        tokens.push({ parts: [part], w: part.w })
      }
      glue = true
    }
  }
  const lines: Line[] = []
  let cur: Line = { words: [], w: 0 }
  for (const tk of tokens) {
    if (!tk) {
      lines.push(cur)
      cur = { words: [], w: 0 }
      continue
    }
    const add = cur.words.length ? space + tk.w : tk.w
    if (cur.words.length && cur.w + add > maxW) {
      lines.push(cur)
      cur = { words: [tk], w: tk.w }
    } else {
      cur.words.push(tk)
      cur.w += add
    }
  }
  if (cur.words.length || !lines.length) lines.push(cur)
  return { lines: lines.filter((l, i) => l.words.length || i < lines.length - 1), space }
}

/** The largest size from max down to min at which the text fits in maxLines; else min size, cut with "…". */
function fitText(ctx: Ctx, src: string, font: (px: number) => string, max: number, min: number, maxW: number, maxLines: number, lineH: number): TextBlock {
  let size = max
  let r = layoutWords(ctx, src, font(size), maxW)
  while (r.lines.length > maxLines && size > min) {
    size = Math.max(min, size - 3)
    r = layoutWords(ctx, src, font(size), maxW)
  }
  if (r.lines.length > maxLines) {
    r.lines = r.lines.slice(0, maxLines)
    const last = r.lines[maxLines - 1] as Line
    const lp = last.words[last.words.length - 1]?.parts.at(-1)
    if (lp) {
      ctx.font = font(size)
      const before = lp.w
      lp.text = `${lp.text.replace(/[.,;:!?]+$/, '')}…`
      lp.w = ctx.measureText(lp.text).width
      last.w += lp.w - before
    }
  }
  const lh = size * lineH
  const w = Math.max(...r.lines.map(l => l.w), 1)
  return { size, lineH: lh, lines: r.lines, space: r.space, w, h: (r.lines.length - 1) * lh + size * 1.02, font }
}

/** Draws the lines with their top-left at (x, y); returns the marked runs (highlighter rectangles). */
function drawText(ctx: Ctx, tb: TextBlock, x: number, y: number, color: string, align: 'center' | 'left'): Rect[] {
  ctx.font = tb.font(tb.size)
  ctx.fillStyle = color
  ctx.textBaseline = 'alphabetic'
  const marks: Rect[] = []
  tb.lines.forEach((line, i) => {
    const base = y + tb.size * 0.8 + i * tb.lineH
    let wx = align === 'center' ? x + (tb.w - line.w) / 2 : x
    let run: Rect | null = null
    line.words.forEach((wd) => {
      let px = wx
      for (const p of wd.parts) {
        if (p.hl) {
          if (run) run.w = px + p.w - run.x
          else run = { x: px, y: base - tb.size * 0.6, w: p.w, h: tb.size * 0.74 }
        } else if (run) {
          marks.push(run)
          run = null
        }
        ctx.fillText(p.text, px, base)
        px += p.w
      }
      wx += wd.w + tb.space
    })
    if (run) marks.push(run)
  })
  return marks.map(m => ({ x: m.x - tb.size * 0.1, y: m.y, w: m.w + tb.size * 0.2, h: m.h }))
}

// ---------- sprites (drawn once per scene) ----------

/** A canvas drawn centred on its piece's position. */
interface Sprite { c: Canvas; pad: number; w: number; h: number }

interface TextSprite { base: Sprite; text: Sprite; marks: Rect[] }

const SHADOW = 'rgba(28, 16, 4, 0.34)'

function shadowed(ctx: Ctx, draw: () => void, blur = 22, y = 9): void {
  ctx.save()
  ctx.shadowColor = SHADOW
  ctx.shadowBlur = blur
  ctx.shadowOffsetY = y
  ctx.shadowOffsetX = 2
  draw()
  ctx.restore()
}

function tape(ctx: Ctx, rng: Rng, cx: number, cy: number, w: number, h: number, rot: number, color: string): void {
  ctx.save()
  ctx.translate(cx, cy)
  ctx.rotate(rot)
  trace(ctx, sheet(rng, -w / 2, -h / 2, w, h, TORN_LR, 3))
  ctx.fillStyle = color
  ctx.fill()
  ctx.restore()
}

/** Text on a piece of paper: a torn strip (titles) or a taped note (facts). */
function paperText(rng: Rng, tb: TextBlock, o: { color: string; ink: string; padX: number; padY: number; sides: Sides; align: 'center' | 'left'; tape?: string; amp?: number }): TextSprite {
  const pad = 48
  const w = tb.w + o.padX * 2
  const h = tb.h + o.padY * 2
  const base = canvas(w + pad * 2, h + pad * 2)
  const outline = sheet(rng, pad, pad, w, h, o.sides, o.amp ?? 6)
  shadowed(base.ctx, () => {
    trace(base.ctx, outline)
    base.ctx.fillStyle = o.color
    base.ctx.fill()
  })
  base.ctx.save()
  trace(base.ctx, outline)
  base.ctx.clip()
  grain(base.ctx, rng, pad, pad, w, h, false, 0.8)
  base.ctx.restore()
  // the fibres along a tear are lighter than the surface
  if (Object.values(o.sides).includes('torn')) {
    base.ctx.save()
    trace(base.ctx, outline)
    base.ctx.strokeStyle = 'rgba(255, 253, 246, 0.75)'
    base.ctx.lineWidth = 3
    base.ctx.stroke()
    base.ctx.restore()
  }
  if (o.tape) {
    tape(base.ctx, rng, pad + w * (0.3 + rng() * 0.4), pad + 4, Math.min(190, w * 0.4), 44, deg(-4 + rng() * 8), o.tape)
  }
  const text = canvas(w + pad * 2, h + pad * 2)
  const marks = drawText(text.ctx, tb, pad + o.padX, pad + o.padY, o.ink, o.align)
  return { base: { c: base.c, pad, w, h }, text: { c: text.c, pad, w, h }, marks }
}

/** Fit a crop of the given aspect (h / w) inside the photo area, centred on the subject, `zoom` times closer. */
export function cropAround(region: Rect, focus: { x: number; y: number }, aspect: number, zoom: number): Rect {
  let w = Math.min(region.w, region.h / aspect)
  w /= Math.max(1, zoom)
  const h = w * aspect
  const cx = region.x + focus.x * region.w
  const cy = region.y + focus.y * region.h
  return { x: clamp(cx - w / 2, region.x, region.x + region.w - w), y: clamp(cy - h / 2, region.y, region.y + region.h - h), w, h }
}

function halftone(ctx: Ctx, img: Picture, crop: Rect, x: number, y: number, w: number, h: number, pal: Pal): void {
  ctx.fillStyle = pal.print
  ctx.fillRect(x, y, w, h)
  ctx.save()
  ctx.globalAlpha = 0.45
  ctx.globalCompositeOperation = 'multiply'
  ctx.filter = 'grayscale(1) contrast(1.25) brightness(1.15)'
  ctx.drawImage(img, crop.x, crop.y, crop.w, crop.h, x, y, w, h)
  ctx.restore()
  // the dots: a 45° screen, bigger where the photo is darker
  const k = 3
  const small = canvas(w / k, h / k)
  small.ctx.filter = 'grayscale(1) contrast(1.2)'
  small.ctx.drawImage(img, crop.x, crop.y, crop.w, crop.h, 0, 0, small.c.width, small.c.height)
  const data = small.ctx.getImageData(0, 0, small.c.width, small.c.height).data
  const sw = small.c.width
  const sh = small.c.height
  const lum = (px: number, py: number) => (data[(clamp(Math.round(py / k), 0, sh - 1) * sw + clamp(Math.round(px / k), 0, sw - 1)) * 4] ?? 255) / 255
  const cell = 10
  const ca = Math.cos(Math.PI / 4)
  const R = Math.hypot(w, h) / 2
  ctx.save()
  ctx.beginPath()
  ctx.rect(x, y, w, h)
  ctx.clip()
  ctx.globalCompositeOperation = 'multiply'
  ctx.globalAlpha = 0.85
  ctx.fillStyle = pal.ink
  ctx.beginPath()
  for (let v = -R; v <= R; v += cell) {
    for (let u = -R; u <= R; u += cell) {
      const px = w / 2 + (u - v) * ca
      const py = h / 2 + (u + v) * ca
      if (px < -cell || py < -cell || px > w + cell || py > h + cell) continue
      const r = cell * 0.64 * Math.sqrt(1 - lum(px, py))
      if (r < 0.7) continue
      ctx.moveTo(x + px + r, y + py)
      ctx.arc(x + px, y + py, r, 0, Math.PI * 2)
    }
  }
  ctx.fill()
  ctx.restore()
}

function drawPhoto(ctx: Ctx, rng: Rng, img: Picture | null, crop: Rect, x: number, y: number, w: number, h: number, look: PhotoLook, pal: Pal): void {
  if (!img) {
    ctx.fillStyle = pal.bg2
    ctx.fillRect(x, y, w, h)
    return
  }
  if (look === 'cetak') return halftone(ctx, img, crop, x, y, w, h, pal)
  ctx.save()
  ctx.filter = 'saturate(0.93) contrast(1.05) sepia(0.1) brightness(1.02)'
  ctx.drawImage(img, crop.x, crop.y, crop.w, crop.h, x, y, w, h)
  ctx.restore()
  ctx.save()
  ctx.globalCompositeOperation = 'multiply'
  grain(ctx, rng, x, y, w, h, false, 0.5)
  ctx.restore()
}

/** A photo print: white border where it was cut, torn edges where it was ripped out. */
function print(rng: Rng, img: Picture | null, crop: Rect, w: number, h: number, look: PhotoLook, pal: Pal, sides: Sides, border = 16): Sprite {
  const pad = 52
  const s = canvas(w + pad * 2, h + pad * 2)
  const outline = sheet(rng, pad, pad, w, h, sides, 6)
  shadowed(s.ctx, () => {
    trace(s.ctx, outline)
    s.ctx.fillStyle = pal.print
    s.ctx.fill()
  }, 30, 13)
  const inset = (e: Edge) => (e === 'cut' ? border : 4)
  const px = pad + inset(sides.l)
  const py = pad + inset(sides.t)
  const pw = w - inset(sides.l) - inset(sides.r)
  const ph = h - inset(sides.t) - inset(sides.b)
  s.ctx.save()
  trace(s.ctx, outline)
  s.ctx.clip()
  drawPhoto(s.ctx, rng, img, crop, px, py, pw, ph, look, pal)
  s.ctx.restore()
  // the white fibres of the tear
  if (Object.values(sides).includes('torn')) {
    s.ctx.save()
    trace(s.ctx, outline)
    s.ctx.strokeStyle = pal.print
    s.ctx.lineWidth = 7
    s.ctx.stroke()
    s.ctx.restore()
  }
  return { c: s.c, pad, w, h }
}

function scrap(rng: Rng, color: string, w: number, h: number, dark: boolean, graph = false): Sprite {
  const pad = 40
  const s = canvas(w + pad * 2, h + pad * 2)
  const outline = sheet(rng, pad, pad, w, h, TORN, 9)
  shadowed(s.ctx, () => {
    trace(s.ctx, outline)
    s.ctx.fillStyle = color
    s.ctx.fill()
  }, 18, 6)
  s.ctx.save()
  trace(s.ctx, outline)
  s.ctx.clip()
  if (graph) {
    s.ctx.strokeStyle = 'rgba(70, 120, 165, 0.22)'
    s.ctx.lineWidth = 1.2
    for (let gx = pad; gx < pad + w; gx += 36) {
      s.ctx.beginPath()
      s.ctx.moveTo(gx, pad)
      s.ctx.lineTo(gx, pad + h)
      s.ctx.stroke()
    }
    for (let gy = pad; gy < pad + h; gy += 36) {
      s.ctx.beginPath()
      s.ctx.moveTo(pad, gy)
      s.ctx.lineTo(pad + w, gy)
      s.ctx.stroke()
    }
  }
  grain(s.ctx, rng, pad, pad, w, h, dark && !graph, 0.9)
  s.ctx.restore()
  return { c: s.c, pad, w, h }
}

/** A rubber-stamp label: worn red ink, letters in paper colour. */
function stampLabel(rng: Rng, text: string, pal: Pal, size = 44): Sprite {
  const m = canvas(10, 10).ctx
  m.font = FONT.stamp(size)
  m.letterSpacing = `${Math.round(size * 0.08)}px`
  const tw = m.measureText(text).width
  const pad = 30
  const w = tw + size * 0.9
  const h = size * 1.3
  const s = canvas(w + pad * 2, h + pad * 2)
  trace(s.ctx, sheet(rng, pad, pad, w, h, CUT, 0))
  s.ctx.fillStyle = pal.red
  s.ctx.fill()
  s.ctx.font = FONT.stamp(size)
  s.ctx.letterSpacing = `${Math.round(size * 0.08)}px`
  s.ctx.fillStyle = pal.print
  s.ctx.textBaseline = 'middle'
  s.ctx.fillText(text, pad + size * 0.45, pad + h / 2 + size * 0.04)
  // worn ink
  s.ctx.save()
  s.ctx.globalCompositeOperation = 'destination-out'
  for (let i = 0; i < (w * h) / 60; i++) {
    s.ctx.fillStyle = `rgba(0,0,0,${0.15 + rng() * 0.35})`
    const r = 0.6 + rng() * 1.8
    s.ctx.fillRect(pad + rng() * w, pad + rng() * h, r, r)
  }
  s.ctx.restore()
  return { c: s.c, pad, w, h }
}

function smallLabel(rng: Rng, text: string, pal: Pal): Sprite {
  const m = canvas(10, 10).ctx
  m.font = FONT.sans(22)
  const tw = Math.min(520, m.measureText(text).width)
  const pad = 24
  const w = tw + 28
  const h = 40
  const s = canvas(w + pad * 2, h + pad * 2)
  shadowed(s.ctx, () => {
    trace(s.ctx, sheet(rng, pad, pad, w, h, CUT, 0))
    s.ctx.fillStyle = pal.print
    s.ctx.fill()
  }, 8, 3)
  s.ctx.font = FONT.sans(22)
  s.ctx.fillStyle = pal.ink
  s.ctx.textBaseline = 'middle'
  s.ctx.fillText(text, pad + 14, pad + h / 2 + 1, tw)
  return { c: s.c, pad, w, h }
}

function bigNumber(rng: Rng, text: string, pal: Pal): Sprite {
  const m = canvas(10, 10).ctx
  let size = 250
  m.font = FONT.big(size)
  while (m.measureText(text).width > 780 && size > 110) {
    size -= 6
    m.font = FONT.big(size)
  }
  const tw = Math.min(800, m.measureText(text).width)
  const pad = 48
  const w = tw + size * 0.5
  const h = size * 1.32
  const s = canvas(w + pad * 2, h + pad * 2)
  const outline = sheet(rng, pad, pad, w, h, TORN, 8)
  shadowed(s.ctx, () => {
    trace(s.ctx, outline)
    s.ctx.fillStyle = pal.hl
    s.ctx.fill()
  })
  s.ctx.save()
  trace(s.ctx, outline)
  s.ctx.clip()
  grain(s.ctx, rng, pad, pad, w, h, false, 0.7)
  s.ctx.restore()
  s.ctx.font = FONT.big(size)
  s.ctx.fillStyle = pal.ink
  s.ctx.textBaseline = 'middle'
  s.ctx.textAlign = 'center'
  s.ctx.fillText(text, pad + w / 2, pad + h / 2 + size * 0.04, 800)
  return { c: s.c, pad, w, h }
}

const MONTHS: Record<string, string> = {
  JAN: 'JANUARI', FEB: 'FEBRUARI', MAR: 'MARET', APR: 'APRIL', MEI: 'MEI', MAY: 'MEI', JUN: 'JUNI', JUL: 'JULI', AGU: 'AGUSTUS',
  AGS: 'AGUSTUS', AUG: 'AGUSTUS', SEP: 'SEPTEMBER', OKT: 'OKTOBER', OCT: 'OKTOBER', NOV: 'NOVEMBER', DES: 'DESEMBER', DEC: 'DESEMBER',
}

/** "13–14 DES" → the day part and the month's full name ('' when the text names no month). */
export function splitDate(big: string): { day: string; month: string } {
  const words = big.trim().split(/\s+/).filter(Boolean)
  const last = (words[words.length - 1] ?? '').toUpperCase().replace(/[^A-Z]/g, '')
  const month = words.length > 1 && last.length >= 3 ? MONTHS[last.slice(0, 3)] ?? '' : ''
  return { day: month ? words.slice(0, -1).join(' ') : big.trim(), month }
}

/** A page torn off a desk calendar: the month on a red band, the day big. Also where the day sits (for a circle). */
function calendarPage(rng: Rng, big: string, pal: Pal): { s: Sprite; day: { y: number; w: number; h: number } } {
  const { day, month } = splitDate(big || '?')
  const w = 600
  const pad = 50
  const m = canvas(10, 10).ctx
  let size = 230
  m.font = FONT.big(size)
  while (m.measureText(day).width > w - 100 && size > 90) {
    size -= 6
    m.font = FONT.big(size)
  }
  const dayW = Math.min(w - 60, m.measureText(day).width)
  const band = 92
  const top = 34
  const h = top + band + size * 1.2 + 34
  const s = canvas(w + pad * 2, h + pad * 2)
  const outline = sheet(rng, pad, pad, w, h, { t: 'torn', r: 'cut', b: 'cut', l: 'cut' }, 5)
  shadowed(s.ctx, () => {
    trace(s.ctx, outline)
    s.ctx.fillStyle = pal.print
    s.ctx.fill()
  }, 26, 11)
  s.ctx.save()
  trace(s.ctx, outline)
  s.ctx.clip()
  s.ctx.fillStyle = pal.red
  s.ctx.fillRect(pad, pad + top, w, band)
  grain(s.ctx, rng, pad, pad, w, h, false, 0.8)
  s.ctx.restore()
  // the holes it hung from
  s.ctx.fillStyle = 'rgba(40, 30, 20, 0.5)'
  for (let i = 0; i < 6; i++) {
    s.ctx.beginPath()
    s.ctx.arc(pad + 70 + i * ((w - 140) / 5), pad + 17, 7, 0, Math.PI * 2)
    s.ctx.fill()
  }
  s.ctx.textAlign = 'center'
  s.ctx.textBaseline = 'middle'
  s.ctx.fillStyle = pal.print
  s.ctx.font = FONT.stamp(62)
  s.ctx.letterSpacing = '8px'
  s.ctx.fillText(month || 'CATAT', pad + w / 2, pad + top + band / 2 + 4)
  s.ctx.letterSpacing = '0px'
  const dayY = pad + top + band + 18 + size * 0.6
  s.ctx.fillStyle = pal.ink
  s.ctx.font = FONT.big(size)
  s.ctx.fillText(day, pad + w / 2, dayY, w - 60)
  return { s: { c: s.c, pad, w, h }, day: { y: dayY - s.c.height / 2, w: dayW, h: size } }
}

/** Lined notebook paper with tick boxes; the boxes' centres are relative to the sheet's centre. */
function listSheet(rng: Rng, items: string[], pal: Pal): { s: Sprite; boxes: Array<{ x: number; y: number; r: number }> } {
  const w = 860
  const pad = 46
  const textX = 128
  const maxW = w - textX - 34
  const m = canvas(10, 10).ctx
  // one or two lines per item, at the largest size where all of them fit; never smaller than a phone can read
  const wrap = (t: string): string[] | null => {
    if (m.measureText(t).width <= maxW) return [t]
    const words = t.split(' ')
    let best: string[] | null = null
    let worst = Infinity
    for (let k = 1; k < words.length; k++) {
      const l1 = words.slice(0, k).join(' ')
      const l2 = words.slice(k).join(' ')
      const w1 = m.measureText(l1).width
      const w2 = m.measureText(l2).width
      if (w1 <= maxW && w2 <= maxW && Math.max(w1, w2) < worst) {
        worst = Math.max(w1, w2)
        best = [l1, l2]
      }
    }
    return best
  }
  let size = 46
  let lines: string[][] = []
  for (; size >= 36; size -= 2) {
    m.font = FONT.sans(size)
    const all = items.map(wrap)
    if (all.every(Boolean)) {
      lines = all as string[][]
      break
    }
  }
  if (!lines.length) {
    size = 36
    m.font = FONT.sans(size)
    lines = items.map(t => wrap(t) ?? [t])
  }
  const textH = size * 1.18
  const rowPad = size * 0.9
  const rows = lines.map(l => l.length * textH + rowPad)
  const top = 30
  const h = top + rows.reduce((x, y) => x + y, 0) + 26
  const s = canvas(w + pad * 2, h + pad * 2)
  const outline = sheet(rng, pad, pad, w, h, { t: 'cut', r: 'cut', b: 'cut', l: 'torn' }, 6)
  shadowed(s.ctx, () => {
    trace(s.ctx, outline)
    s.ctx.fillStyle = pal.paper
    s.ctx.fill()
  })
  s.ctx.save()
  trace(s.ctx, outline)
  s.ctx.clip()
  // ruled lines under every item, and the red margin
  s.ctx.strokeStyle = 'rgba(70, 120, 165, 0.28)'
  s.ctx.lineWidth = 1.6
  let y = pad + top
  for (const r of rows) {
    y += r
    s.ctx.beginPath()
    s.ctx.moveTo(pad, y + 0.5)
    s.ctx.lineTo(pad + w, y + 0.5)
    s.ctx.stroke()
  }
  s.ctx.strokeStyle = 'rgba(196, 85, 60, 0.45)'
  s.ctx.beginPath()
  s.ctx.moveTo(pad + 100, pad)
  s.ctx.lineTo(pad + 100, pad + h)
  s.ctx.stroke()
  grain(s.ctx, rng, pad, pad, w, h, false, 0.8)
  s.ctx.restore()
  const boxes: Array<{ x: number; y: number; r: number }> = []
  const r = size * 0.4
  s.ctx.font = FONT.sans(size)
  s.ctx.textBaseline = 'middle'
  y = pad + top
  lines.forEach((l, i) => {
    const first = y + rowPad / 2 + textH / 2
    const bx = pad + 56
    s.ctx.strokeStyle = pal.ink
    s.ctx.lineWidth = 3.2
    s.ctx.strokeRect(bx - r, first - r, r * 2, r * 2)
    s.ctx.fillStyle = pal.ink
    l.forEach((t, k) => s.ctx.fillText(t, pad + textX, first + k * textH + size * 0.05, maxW))
    boxes.push({ x: bx - s.c.width / 2, y: first - s.c.height / 2, r })
    y += rows[i] as number
  })
  return { s: { c: s.c, pad, w, h }, boxes }
}

/** A tick drawn in one go, as points for strokeLayer. */
function tickPoints(b: { x: number; y: number; r: number }): Pt[] {
  const a: Pt = [b.x - b.r * 0.75, b.y - b.r * 0.05]
  const m: Pt = [b.x - b.r * 0.15, b.y + b.r * 0.65]
  const z: Pt = [b.x + b.r * 1.15, b.y - b.r * 1.1]
  const pts: Pt[] = []
  for (let i = 0; i <= 6; i++) pts.push([a[0] + (m[0] - a[0]) * (i / 6), a[1] + (m[1] - a[1]) * (i / 6)])
  for (let i = 1; i <= 10; i++) pts.push([m[0] + (z[0] - m[0]) * (i / 10), m[1] + (z[1] - m[1]) * (i / 10)])
  return pts
}

function handwriting(text: string, color: string, size = 62): Sprite {
  const m = canvas(10, 10).ctx
  m.font = FONT.marker(size)
  const tw = Math.min(860, m.measureText(text).width)
  const pad = 24
  const s = canvas(tw + pad * 2, size * 1.5 + pad * 2)
  s.ctx.font = FONT.marker(size)
  s.ctx.fillStyle = color
  s.ctx.textBaseline = 'middle'
  s.ctx.fillText(text, pad, pad + size * 0.75, 860)
  return { c: s.c, pad, w: tw, h: size * 1.5 }
}

// ---------- pieces and scenes ----------

type Layer = (ctx: Ctx, f: number) => void
type Motion = 'pop' | 'left' | 'right' | 'down' | 'up' | 'none'

interface Piece {
  x: number
  y: number
  rot: number // degrees
  depth: number // parallax: 1 = moves with the camera push, less = further back
  enter: number // local frame it appears on
  motion: Motion
  boil: number // hand-made wobble, px
  tap: boolean // a paper "tap" sound when it lands
  layers: Layer[]
  until?: number // last frame of its own animation (ticks, circles), when later than landing
}

export interface BuiltScene {
  pieces: Piece[]
  focus: Pt
  frames: number
  hero: number // a frame where everything is in place (previews)
}

// [dx, dy, scale, rotation°] for the first frames after a piece appears: thrown on, overshoots, settles
const MOTION: Record<Motion, Array<[number, number, number, number]>> = {
  none: [],
  pop: [[0, 0, 1.16, 3.5], [0, 0, 0.95, -1.2], [0, 0, 1.025, 0.4]],
  left: [[-1150, 0, 1, -5], [-150, 0, 1, -2], [18, 0, 1, 0.6]],
  right: [[1150, 0, 1, 5], [150, 0, 1, 2], [-18, 0, 1, -0.6]],
  down: [[0, -1400, 1, 4], [0, -160, 1, 1.5], [0, 16, 1, -0.5]],
  up: [[0, 1400, 1, -4], [0, 160, 1, -1.5], [0, -16, 1, 0.5]],
}

const sprite = (s: Sprite): Layer => ctx => ctx.drawImage(s.c, -s.c.width / 2, -s.c.height / 2)

/** The highlighter: a yellow band that grows under the marked words. */
function markerLayer(s: Sprite, marks: Rect[], start: number, color: string): Layer {
  return (ctx, f) => {
    const p = clamp((f - start) / 4, 0, 1)
    if (p <= 0 || !marks.length) return
    ctx.save()
    ctx.translate(-s.c.width / 2, -s.c.height / 2)
    ctx.globalCompositeOperation = 'multiply'
    ctx.globalAlpha = 0.92
    ctx.fillStyle = color
    for (const m of marks) {
      const w = m.w * p
      ctx.beginPath()
      ctx.moveTo(m.x, m.y + m.h * 0.14)
      ctx.lineTo(m.x + w, m.y)
      ctx.lineTo(m.x + w + m.h * 0.06, m.y + m.h * 0.9)
      ctx.lineTo(m.x - m.h * 0.05, m.y + m.h)
      ctx.closePath()
      ctx.fill()
    }
    ctx.restore()
  }
}

/** A line drawn as if by hand, growing from start over `steps` frames. */
function strokeLayer(pts: Pt[], start: number, steps: number, color: string, width: number, head = false): Layer {
  return (ctx, f) => {
    const p = clamp((f - start) / steps, 0, 1)
    if (p <= 0) return
    const n = Math.max(2, Math.round(pts.length * p))
    ctx.save()
    ctx.strokeStyle = color
    ctx.lineWidth = width
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.beginPath()
    pts.slice(0, n).forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
    ctx.stroke()
    if (head && p >= 1 && pts.length > 3) {
      const [x1, y1] = pts[pts.length - 1] as Pt
      const [x0, y0] = pts[pts.length - 4] as Pt
      const a = Math.atan2(y1 - y0, x1 - x0)
      const l = width * 3.4
      ctx.beginPath()
      ctx.moveTo(x1 - Math.cos(a - 0.5) * l, y1 - Math.sin(a - 0.5) * l)
      ctx.lineTo(x1, y1)
      ctx.lineTo(x1 - Math.cos(a + 0.5) * l, y1 - Math.sin(a + 0.5) * l)
      ctx.stroke()
    }
    ctx.restore()
  }
}

function handCircle(rng: Rng, cx: number, cy: number, rx: number, ry: number): Pt[] {
  const pts: Pt[] = []
  const a0 = -Math.PI * 0.62 + rng() * 0.3
  const turn = Math.PI * 2 * 1.1
  const ph = rng() * 6
  for (let i = 0; i <= 80; i++) {
    const t = i / 80
    const a = a0 + turn * t
    const k = 1 + 0.045 * Math.sin(a * 3 + ph) + t * 0.05
    pts.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k])
  }
  return pts
}

function curve(x0: number, y0: number, cx: number, cy: number, x1: number, y1: number, n = 30): Pt[] {
  const pts: Pt[] = []
  for (let i = 0; i <= n; i++) {
    const t = i / n
    const u = 1 - t
    pts.push([u * u * x0 + 2 * u * t * cx + t * t * x1, u * u * y0 + 2 * u * t * cy + t * t * y1])
  }
  return pts
}

export interface VideoInputs {
  doc: Pick<VideoDoc, 'scenes' | 'style' | 'tag'>
  photo: Picture | null
  region: Rect // usable photo area, source pixels
  focus: { x: number; y: number } // subject, 0..1 inside region
  seed: number
}

function textPiece(ts: TextSprite, x: number, y: number, rot: number, enter: number, motion: Motion, pal: Pal, markStart: number): Piece {
  return {
    x,
    y,
    rot,
    depth: 1,
    enter,
    motion,
    boil: 1.4,
    tap: motion !== 'none',
    layers: [sprite(ts.base), markerLayer(ts.base, ts.marks.map(m => ({ ...m })), markStart, pal.hl), sprite(ts.text)],
  }
}

function spritePiece(s: Sprite, x: number, y: number, rot: number, enter: number, motion: Motion, depth = 1, tap = motion !== 'none', extra: Layer[] = []): Piece {
  return { x, y, rot, depth, enter, motion, boil: 1.4, tap, layers: [sprite(s), ...extra] }
}

/** Vertical stack in the safe area: returns the centre y of each block (heights include overlaps). */
function stack(heights: number[], overlaps: number[]): number[] {
  const total = heights.reduce((a, b) => a + b, 0) - overlaps.reduce((a, b) => a + b, 0)
  let y = TOP + Math.max(0, (BOTTOM - TOP - total) / 2)
  return heights.map((h, i) => {
    const c = y + h / 2
    y += h - (overlaps[i] ?? 0)
    return c
  })
}

function buildScene(sc: VideoScene, index: number, frames: number, inp: VideoInputs, pal: Pal, seed: number): BuiltScene {
  const rng = mulberry32(seed)
  const m = canvas(10, 10).ctx
  const look = inp.doc.style.photo
  const intro = index > 0 ? WIPE - 2 : 0 // after a cut, things land as the old page leaves
  const first = index === 0
  const tilt = (a: number) => (index % 2 ? a : -a) * (0.6 + rng() * 0.6)
  const aspectOf = (r: Rect) => r.h / r.w
  const pieces: Piece[] = []
  let focus: Pt = [CX, 820]

  const photoSprite = (w: number, h: number, zoom: number, sides: Sides) => {
    const crop = cropAround(inp.region, inp.focus, h / w, zoom)
    return { s: print(rng, inp.photo, crop, w, h, look, pal, sides), crop }
  }

  switch (sc.kind) {
    case 'judul': {
      const tb = fitText(m, sc.text, FONT.serif, 116, 68, 820, 4, 1.0)
      const strip = paperText(rng, tb, { color: pal.paper, ink: pal.ink, padX: tb.size * 0.34, padY: tb.size * 0.2, sides: TORN_TB, align: 'center' })
      const w = 860
      const h = clamp(w * clamp(aspectOf(inp.region), 0.74, 1.2), 520, Math.min(980, BOTTOM - TOP - strip.base.h + 70))
      const { s } = photoSprite(w, h, 1, { t: 'cut', r: 'cut', b: 'torn', l: 'cut' })
      const [py, ty] = stack([h, strip.base.h], [70]) as [number, number]
      pieces.push(spritePiece(scrap(rng, pal.scrap, 1250, 560, pal.dark), CX + 60, py + h * 0.28, -7 + rng() * 3, 0, 'none', 0.45, false))
      pieces.push(spritePiece(s, CX, py, tilt(1.6), 0, first ? 'down' : 'none', 0.75))
      pieces.push(spritePiece(stampLabel(rng, inp.doc.tag || 'FAKTA UNIK', pal), CX - w / 2 + 150, py - h / 2 + 26, -6, intro + 3, 'pop'))
      if (inp.doc.style.credit) {
        const cr = smallLabel(rng, inp.doc.style.credit, pal)
        pieces.push(spritePiece(cr, CX + w / 2 - cr.w / 2 - 22, py - h / 2 + 44, 1.5, intro + 5, 'none', 0.75, false))
      }
      pieces.push(textPiece(strip, CX, ty, tilt(1.2), intro + 5, 'left', pal, intro + 9))
      focus = [CX, py]
      break
    }
    case 'fakta':
    case 'angka': {
      const isNum = sc.kind === 'angka' && !!sc.big
      const tb = fitText(m, sc.text, FONT.sans, isNum ? 46 : 52, 34, 760, isNum ? 4 : 6, 1.24)
      const note = paperText(rng, tb, { color: pal.print, ink: pal.ink, padX: 40, padY: 34, sides: CUT, align: 'left', tape: pal.tape, amp: 0 })
      if (isNum) {
        const big = bigNumber(rng, sc.big, pal)
        const tw = 400
        const th = Math.round(tw * clamp(aspectOf(inp.region), 0.7, 1.15))
        const { s: thumb } = photoSprite(tw, th, 1.15, CUT)
        const [ty, by, ny] = stack([th, big.h, note.base.h], [90, 40]) as [number, number, number]
        pieces.push(spritePiece(scrap(rng, pal.grid, 1060, 900, false, true), CX, by + 40, -3 + rng() * 2, 0, 'none', 0.45, false))
        pieces.push(spritePiece(thumb, CX + 150, ty, 6 + rng() * 2, 0, first ? 'down' : 'none', 0.75))
        pieces.push(spritePiece(big, CX - 10, by, tilt(2.5), intro + 2, 'pop'))
        pieces.push(textPiece(note, CX, ny, tilt(1.2), intro + 5, 'up', pal, intro + 8))
        focus = [CX, by]
      } else {
        const w = 800
        const h = Math.round(clamp(w * 0.95, 480, Math.min(880, BOTTOM - TOP - note.base.h + 60)))
        const { s } = photoSprite(w, h, 1.3, index % 2 ? { t: 'torn', r: 'cut', b: 'cut', l: 'cut' } : { t: 'cut', r: 'torn', b: 'cut', l: 'cut' })
        const [py, ny] = stack([h, note.base.h], [60]) as [number, number]
        pieces.push(spritePiece(scrap(rng, pal.bg2, 1180, 520, pal.dark), CX - 40, py - h * 0.2, 5 + rng() * 3, 0, 'none', 0.45, false))
        pieces.push(spritePiece(s, CX, py, tilt(2.2), 0, first ? 'down' : 'none', 0.75))
        pieces.push(textPiece(note, CX + 10, ny, tilt(1.2), intro + 3, 'pop', pal, intro + 6))
        focus = [CX, py]
      }
      break
    }
    case 'zoom': {
      const tb = fitText(m, sc.text, FONT.sans, 50, 34, 760, 3, 1.24)
      const note = paperText(rng, tb, { color: pal.print, ink: pal.ink, padX: 40, padY: 32, sides: CUT, align: 'left', tape: pal.tape, amp: 0 })
      const w = 860
      const h = Math.round(clamp(BOTTOM - TOP - note.base.h + 70, 560, 1000))
      const { s, crop } = photoSprite(w, h, 2, CUT)
      const [py, ny] = stack([h, note.base.h], [70]) as [number, number]
      // the subject inside the zoomed print
      const fx = clamp((inp.region.x + inp.focus.x * inp.region.w - crop.x) / crop.w, 0.2, 0.8)
      const fy = clamp((inp.region.y + inp.focus.y * inp.region.h - crop.y) / crop.h, 0.2, 0.8)
      const circle = handCircle(rng, -w / 2 + fx * w, -h / 2 + fy * h, Math.min(220, w * 0.24), Math.min(200, h * 0.2))
      pieces.push(spritePiece(s, CX, py, tilt(1.2), 0, first ? 'down' : 'none', 0.75, first, [strokeLayer(circle, intro + 2, 6, pal.red, 10)]))
      pieces.push(textPiece(note, CX + 10, ny, tilt(1), intro + 6, 'up', pal, intro + 9))
      focus = [CX - w / 2 + fx * w, py - h / 2 + fy * h]
      break
    }
    case 'tanggal': {
      const cal = calendarPage(rng, sc.big, pal)
      const tb = fitText(m, sc.text, FONT.sans, 46, 32, 760, 4, 1.24)
      const note = paperText(rng, tb, { color: pal.print, ink: pal.ink, padX: 40, padY: 32, sides: CUT, align: 'left', tape: pal.tape, amp: 0 })
      const tw = 720
      const th = Math.round(clamp(tw * clamp(aspectOf(inp.region), 0.6, 0.85), 340, Math.max(340, BOTTOM - TOP - cal.s.h - note.base.h + 190)))
      const { s: thumb } = photoSprite(tw, th, 1, { t: 'cut', r: 'torn', b: 'cut', l: 'cut' })
      const [py, cy, ny] = stack([th, cal.s.h, note.base.h], [150, 40]) as [number, number, number]
      const circle = handCircle(rng, 0, cal.day.y, cal.day.w * 0.62 + 30, cal.day.h * 0.55)
      pieces.push(spritePiece(scrap(rng, pal.scrap, 1120, 560, pal.dark), CX + 40, py + 80, 6 + rng() * 3, 0, 'none', 0.45, false))
      pieces.push(spritePiece(thumb, CX + 70, py, tilt(2), 0, first ? 'down' : 'none', 0.75))
      pieces.push({ ...spritePiece(cal.s, CX - 40, cy, tilt(3), intro + 2, 'pop', 1, true, [strokeLayer(circle, intro + 7, 6, pal.red, 9)]), until: intro + 13 })
      pieces.push(textPiece(note, CX + 10, ny, tilt(1), intro + 5, 'up', pal, intro + 8))
      focus = [CX, cy]
      break
    }
    case 'daftar': {
      const items = sc.text.split('\n').map(l => plain(l)).filter(Boolean).slice(0, 6)
      const list = listSheet(rng, items.length ? items : [plain(sc.text) || '…'], pal)
      const tw = 560
      const th = Math.round(clamp(tw * clamp(aspectOf(inp.region), 0.6, 0.9), 300, Math.max(300, BOTTOM - TOP - list.s.h + 70)))
      const { s: thumb } = photoSprite(tw, th, 1.05, CUT)
      const [py, ly] = stack([th, list.s.h], [70]) as [number, number]
      const tickAt = (i: number) => intro + 7 + i * 4
      const ticks = list.boxes.map((b, i) => strokeLayer(tickPoints(b), tickAt(i), 3, pal.red, 8))
      pieces.push(spritePiece(scrap(rng, pal.scrap, 1100, 520, pal.dark), CX + 40, py + 40, 6 + rng() * 3, 0, 'none', 0.45, false))
      pieces.push(spritePiece(thumb, CX + 120, py, 4 + rng() * 2, 0, first ? 'down' : 'none', 0.75))
      pieces.push({ ...spritePiece(list.s, CX, ly, tilt(1.2), intro + 2, 'up', 1, true, ticks), until: tickAt(list.boxes.length - 1) + 3 })
      focus = [CX, ly]
      break
    }
    case 'tutup': {
      const tb = fitText(m, sc.text, FONT.serif, 100, 62, 820, 4, 1.0)
      const strip = paperText(rng, tb, { color: pal.paper, ink: pal.ink, padX: tb.size * 0.34, padY: tb.size * 0.2, sides: TORN_TB, align: 'center' })
      const hand = handwriting(inp.doc.style.handle || '', pal.dark ? pal.paper : pal.ink)
      const w = 660
      const h = Math.round(clamp(w * clamp(aspectOf(inp.region), 0.7, 1.1), 400, Math.min(700, BOTTOM - TOP - strip.base.h - hand.h + 60)))
      const { s } = photoSprite(w, h, 1.05, { t: 'torn', r: 'cut', b: 'cut', l: 'torn' })
      const [py, ty, hy] = stack([h, strip.base.h, hand.h + 40], [60, 0]) as [number, number, number]
      pieces.push(spritePiece(scrap(rng, pal.bg2, 1200, 600, pal.dark), CX - 30, py + 60, 6 + rng() * 3, 0, 'none', 0.45, false))
      pieces.push(spritePiece(s, CX, py, tilt(3), 0, first ? 'down' : 'none', 0.75))
      pieces.push(textPiece(strip, CX, ty, tilt(1.2), intro + 3, 'right', pal, intro + 7))
      if (inp.doc.style.handle) pieces.push(spritePiece(hand, CX, hy, -4, intro + 9, 'pop'))
      focus = [CX, ty]
      break
    }
  }
  const settle = Math.max(...pieces.map(p => Math.max(p.enter + (p.motion === 'none' ? 0 : 3), p.until ?? 0))) + 8
  return { pieces, focus, frames, hero: clamp(settle, 0, Math.max(0, frames - WIPE - 1)) }
}

// ---------- fact cards over the creator's footage ----------

// the cart video keeps more room at the bottom: TikTok puts the product link above the caption
const CARD_TOP = TOP + 20
const CARD_BOTTOM = 1390

/**
 * A fact card for the cart video: a taped paper note with its highlight already drawn, tilted a little, placed in
 * the top or bottom band so the product in the middle stays clear. Returns the image and its top-left corner.
 */
export function cardImage(text: string, place: 'atas' | 'bawah', seed: number): { c: Canvas; x: number; y: number; top: number; bottom: number } {
  const pal = PAL.kertas
  const rng = mulberry32(seed)
  const m = canvas(10, 10).ctx
  const tb = fitText(m, text, FONT.bold, 54, 34, 780, 3, 1.22)
  const note = paperText(rng, tb, { color: pal.print, ink: pal.ink, padX: 38, padY: 28, sides: CUT, align: 'left', tape: pal.tape, amp: 0 })
  const cw = note.base.c.width
  const ch = note.base.c.height
  const out = canvas(cw + 40, ch + 40)
  out.ctx.translate(out.c.width / 2, out.c.height / 2)
  out.ctx.rotate(deg((rng() - 0.5) * 3))
  out.ctx.drawImage(note.base.c, -cw / 2, -ch / 2)
  markerLayer(note.base, note.marks, -100, pal.hl)(out.ctx, 0)
  out.ctx.drawImage(note.text.c, -cw / 2, -ch / 2)
  // the paper itself, not the shadow margin, sits against the band's edge
  const margin = note.base.pad + 20
  const y = place === 'atas' ? CARD_TOP - margin : CARD_BOTTOM - out.c.height + margin
  return { c: out.c, x: Math.round(CX - out.c.width / 2), y: Math.round(y), top: Math.round(y + margin), bottom: Math.round(y + out.c.height - margin) }
}

/** Where subtitles sit: low, above TikTok's caption and product link; higher when a bottom card is up. */
export const SUB_Y = 1210

/** A subtitle piece: white bold words with a dark outline, centred, at most two lines. */
export function subtitleImage(text: string): { c: Canvas; w: number; h: number } {
  const m = canvas(10, 10).ctx
  let size = 60
  let lines: string[] = [text]
  const fits = () => lines.every(l => m.measureText(l).width <= 860)
  for (; size >= 42; size -= 3) {
    m.font = FONT.bold(size)
    lines = [text]
    if (fits()) break
    const words = text.split(' ')
    let best = [text]
    let worst = Infinity
    for (let k = 1; k < words.length; k++) {
      const a = words.slice(0, k).join(' ')
      const b = words.slice(k).join(' ')
      const w = Math.max(m.measureText(a).width, m.measureText(b).width)
      if (w < worst) {
        worst = w
        best = [a, b]
      }
    }
    lines = best
    if (fits()) break
  }
  const lineH = size * 1.18
  const w = Math.min(1040, Math.max(...lines.map(l => m.measureText(l).width)) + 60)
  const h = lines.length * lineH + 36
  const s = canvas(w, h)
  s.ctx.font = FONT.bold(size)
  s.ctx.textAlign = 'center'
  s.ctx.textBaseline = 'middle'
  s.ctx.lineJoin = 'round'
  s.ctx.lineWidth = size * 0.2
  s.ctx.strokeStyle = 'rgba(12, 10, 8, 0.92)'
  s.ctx.fillStyle = '#FFFFFF'
  lines.forEach((l, i) => {
    const y = 18 + lineH * (i + 0.5)
    s.ctx.strokeText(l, w / 2, y, 1000)
    s.ctx.fillText(l, w / 2, y, 1000)
  })
  return { c: s.c, w, h }
}

// ---------- a picture the studio draws itself ----------

function ridge(ctx: Ctx, rng: Rng, w: number, h: number, base: number, amp: number, color: string, trees = 0): void {
  const pts: Pt[] = [[0, h]]
  let y = base
  let v = 0
  for (let x = 0; x <= w; x += 12) {
    v = v * 0.86 + (rng() - 0.5) * amp * 0.22
    y = clamp(y + v, base - amp, base + amp)
    pts.push([x, y])
  }
  pts.push([w, h])
  trace(ctx, pts)
  ctx.fillStyle = color
  ctx.fill()
  // pines standing on the ridge
  for (let i = 0; i < trees; i++) {
    const p = pts[1 + Math.floor(rng() * (pts.length - 3))] as Pt
    const th = 40 + rng() * 110
    const tw = th * (0.32 + rng() * 0.12)
    ctx.beginPath()
    for (let k = 0; k < 4; k++) {
      const yy = p[1] - th * (k / 4)
      const ww = tw * (1 - k / 4.4)
      ctx.moveTo(p[0] - ww / 2, yy + 6)
      ctx.lineTo(p[0], yy - th * 0.36)
      ctx.lineTo(p[0] + ww / 2, yy + 6)
    }
    ctx.rect(p[0] - 3, p[1] - 4, 6, 14)
    ctx.fill()
  }
}

/**
 * A night sky drawn in code, so a moment's video uses no one else's photo: a deep gradient, stars, meteors that all
 * fly away from the radiant, and hills with pines in silhouette.
 */
export function skyPicture(art: { seed: number; meteors: number; radiant: { x: number; y: number } }, w = 1080, h = 1350): Canvas {
  const { c, ctx } = canvas(w, h)
  const rng = mulberry32(art.seed)
  const g = ctx.createLinearGradient(0, 0, 0, h)
  g.addColorStop(0, '#060A1A')
  g.addColorStop(0.5, '#101838')
  g.addColorStop(0.82, '#262B55')
  g.addColorStop(1, '#4B3F68')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, w, h)
  for (let i = 0; i < 8; i++) {
    const x = rng() * w
    const y = rng() * h * 0.7
    const r = 200 + rng() * 380
    const rg = ctx.createRadialGradient(x, y, 0, x, y, r)
    rg.addColorStop(0, 'rgba(120, 140, 220, 0.07)')
    rg.addColorStop(1, 'rgba(0, 0, 0, 0)')
    ctx.fillStyle = rg
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }
  for (let i = 0; i < 1100; i++) {
    const x = rng() * w
    const y = rng() * h * 0.9
    const bright = rng() < 0.035
    const r = bright ? 1.6 + rng() * 1.5 : 0.5 + rng() * 1.1
    const a = 0.3 + rng() * 0.7
    const tint = rng()
    ctx.fillStyle = tint < 0.14 ? `rgba(255, 226, 190, ${a})` : tint < 0.3 ? `rgba(196, 214, 255, ${a})` : `rgba(255, 255, 255, ${a})`
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
    if (bright) {
      const gl = ctx.createRadialGradient(x, y, 0, x, y, r * 7)
      gl.addColorStop(0, 'rgba(220, 230, 255, 0.28)')
      gl.addColorStop(1, 'rgba(220, 230, 255, 0)')
      ctx.fillStyle = gl
      ctx.fillRect(x - r * 7, y - r * 7, r * 14, r * 14)
    }
  }
  // meteors: every streak points away from the radiant, the head (bright end) farthest from it
  const rx = art.radiant.x * w
  const ry = art.radiant.y * h
  ctx.lineCap = 'round'
  for (let i = 0; i < art.meteors; i++) {
    const x = 90 + rng() * (w - 180)
    const y = 70 + rng() * h * 0.6
    const d = Math.hypot(x - rx, y - ry) || 1
    const ux = (x - rx) / d
    const uy = (y - ry) / d
    const len = 120 + rng() * 260
    const x0 = x - ux * len * 0.5
    const y0 = y - uy * len * 0.5
    const x1 = x + ux * len * 0.5
    const y1 = y + uy * len * 0.5
    const lg = ctx.createLinearGradient(x0, y0, x1, y1)
    lg.addColorStop(0, 'rgba(255, 255, 255, 0)')
    lg.addColorStop(0.7, 'rgba(214, 230, 255, 0.5)')
    lg.addColorStop(1, 'rgba(255, 255, 255, 0.96)')
    ctx.strokeStyle = lg
    ctx.lineWidth = 1.8 + rng() * 2.4
    ctx.beginPath()
    ctx.moveTo(x0, y0)
    ctx.lineTo(x1, y1)
    ctx.stroke()
    const hg = ctx.createRadialGradient(x1, y1, 0, x1, y1, 14)
    hg.addColorStop(0, 'rgba(255, 255, 255, 0.55)')
    hg.addColorStop(1, 'rgba(255, 255, 255, 0)')
    ctx.fillStyle = hg
    ctx.fillRect(x1 - 14, y1 - 14, 28, 28)
  }
  ridge(ctx, rng, w, h, h * 0.84, 40, '#0B1024')
  ridge(ctx, rng, w, h, h * 0.92, 24, '#04060D', 16)
  grain(ctx, rng, 0, 0, w, h, true, 0.5)
  return c
}

// ---------- the whole video ----------

export interface SoundEvent { t: number; kind: 'rip' | 'tap' }

export interface PreparedVideo {
  pal: Pal
  bg: Canvas
  noise: Canvas[]
  vignette: Canvas
  page: Pt[] // the outgoing page's outline in a cut (torn right edge)
  scenes: Array<BuiltScene | null> // null = not built (a preview of one scene)
  items: TimedScene[]
  frames: number
  seconds: number
  events: SoundEvent[]
}

function paperDesk(pal: Pal, seed: number): Canvas {
  const { c, ctx } = canvas(VW, VH)
  const rng = mulberry32(seed)
  ctx.fillStyle = pal.bg
  ctx.fillRect(0, 0, VW, VH)
  for (let i = 0; i < 60; i++) {
    const x = rng() * VW
    const y = rng() * VH
    const r = 120 + rng() * 380
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    const light = rng() < 0.5
    g.addColorStop(0, pal.dark ? (light ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.12)') : light ? 'rgba(255,250,235,0.08)' : 'rgba(70,45,20,0.05)')
    g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = g
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }
  grain(ctx, rng, 0, 0, VW, VH, pal.dark, 1)
  return c
}

function noiseFrames(seed: number, n = 4): Canvas[] {
  const rng = mulberry32(seed)
  const w = VW / 2
  const h = VH / 2
  return Array.from({ length: n }, () => {
    const { c, ctx } = canvas(w, h)
    const img = ctx.createImageData(w, h)
    const d = img.data
    for (let i = 0; i < d.length; i += 4) {
      const v = 128 + (rng() - 0.5) * 96
      d[i] = v
      d[i + 1] = v
      d[i + 2] = v
      d[i + 3] = 255
    }
    ctx.putImageData(img, 0, 0)
    return c
  })
}

function vignetteLayer(pal: Pal): Canvas {
  const { c, ctx } = canvas(VW, VH)
  const g = ctx.createRadialGradient(VW / 2, VH * 0.45, VH * 0.28, VW / 2, VH * 0.45, VH * 0.78)
  g.addColorStop(0, 'rgba(0,0,0,0)')
  g.addColorStop(1, pal.dark ? 'rgba(0,0,0,0.5)' : 'rgba(60,35,10,0.34)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, VW, VH)
  return c
}

// the desk, grain and vignette depend only on palette and seed: previews of one video reuse them
const textures = new Map<string, Pick<PreparedVideo, 'bg' | 'noise' | 'vignette'>>()

function texturesFor(palette: VideoPalette, pal: Pal, seed: number): Pick<PreparedVideo, 'bg' | 'noise' | 'vignette'> {
  const key = `${palette}:${seed}`
  let t = textures.get(key)
  if (!t) {
    t = { bg: paperDesk(pal, seed), noise: noiseFrames(seed + 7), vignette: vignetteLayer(pal) }
    textures.set(key, t)
    if (textures.size > 4) textures.delete(textures.keys().next().value as string)
  }
  return t
}

/** Everything a render needs, built once: textures, the scenes' sprites, the timeline and the sound cues. */
export function prepareVideo(inp: VideoInputs, only?: number): PreparedVideo {
  const palette = PAL[inp.doc.style.palette] ? inp.doc.style.palette : 'kertas'
  const pal = PAL[palette]
  const tl = timeline(inp.doc.scenes)
  const scenes = inp.doc.scenes.map((sc, i) => {
    if (only !== undefined && i !== only) return null
    const item = tl.items[i] as TimedScene
    return buildScene(sc, i, item.frames, inp, pal, hashString(`${inp.seed}:${i}:${sc.kind}:${sc.text}`))
  })
  const events: SoundEvent[] = []
  tl.items.forEach((item, i) => {
    if (i > 0) events.push({ t: item.start / FPS, kind: 'rip' })
    const b = scenes[i]
    if (!b) return
    // a tap for the first two pieces that land in each scene
    b.pieces.filter(p => p.tap).slice(0, 2).forEach(p => events.push({ t: (item.start + p.enter + 1) / FPS, kind: 'tap' }))
  })
  return {
    pal,
    ...texturesFor(palette, pal, inp.seed),
    page: sheet(mulberry32(inp.seed + 3), 0, -60, VW, VH + 120, { t: 'cut', r: 'torn', b: 'cut', l: 'cut' }, 16),
    scenes,
    items: tl.items,
    frames: tl.frames,
    seconds: tl.seconds,
    events: events.sort((a, b) => a.t - b.t),
  }
}

/** The slow push-in of a scene: 6 % closer by its end, eased. */
function push(f: number, frames: number): number {
  const t = clamp(f / Math.max(1, frames - 1), 0, 1)
  return 1 + 0.06 * (t * t * (3 - 2 * t))
}

function drawScene(ctx: Ctx, v: PreparedVideo, b: BuiltScene, f: number, sceneSeed: number): void {
  const cam = push(f, b.frames)
  const [fx, fy] = b.focus
  const sb = 1 + (cam - 1) * 0.25
  ctx.save()
  ctx.translate(fx, fy)
  ctx.scale(sb, sb)
  ctx.drawImage(v.bg, -fx, -fy)
  ctx.restore()
  b.pieces.forEach((p, i) => {
    const k = f - p.enter
    if (k < 0) return
    const step = MOTION[p.motion][k] ?? [0, 0, 1, 0]
    const s = 1 + (cam - 1) * p.depth
    const wob = mulberry32(hashString(`${sceneSeed}:${i}:${f}`))
    const bx = (wob() - 0.5) * 2 * p.boil
    const by = (wob() - 0.5) * 2 * p.boil
    const br = (wob() - 0.5) * 0.5
    ctx.save()
    ctx.translate(fx + (p.x - fx) * s + step[0] + bx, fy + (p.y - fy) * s + step[1] + by)
    ctx.rotate(deg(p.rot + step[3] + br))
    ctx.scale(s * step[2], s * step[2])
    for (const layer of p.layers) layer(ctx, f)
    ctx.restore()
  })
}

function overlays(ctx: Ctx, v: PreparedVideo, f: number): void {
  ctx.save()
  ctx.globalCompositeOperation = 'overlay'
  ctx.globalAlpha = 0.16
  ctx.drawImage(v.noise[f % v.noise.length] as Canvas, 0, 0, VW, VH)
  ctx.restore()
  ctx.save()
  ctx.globalCompositeOperation = 'multiply'
  ctx.drawImage(v.vignette, 0, 0)
  ctx.restore()
}

/** The page of the old scene being pulled off to the left, revealing the new one under it. */
function wipe(ctx: Ctx, v: PreparedVideo, old: Canvas, k: number): void {
  const q = (k + 1) / WIPE
  const e = q * q
  ctx.save()
  ctx.translate(-e * (VW + 220), 0)
  ctx.translate(0, VH / 2)
  ctx.rotate(deg(-4 * e))
  ctx.translate(0, -VH / 2)
  ctx.save()
  ctx.shadowColor = 'rgba(0,0,0,0.38)'
  ctx.shadowBlur = 44
  ctx.shadowOffsetX = 20
  trace(ctx, v.page)
  ctx.fillStyle = v.pal.bg
  ctx.fill()
  ctx.restore()
  ctx.save()
  trace(ctx, v.page)
  ctx.clip()
  ctx.drawImage(old, 0, 0)
  ctx.restore()
  // the white fibres along the tear
  const edge = v.page.filter(([x]) => x > VW - 60)
  ctx.strokeStyle = 'rgba(255, 252, 244, 0.92)'
  ctx.lineWidth = 8
  ctx.beginPath()
  edge.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
  ctx.stroke()
  ctx.restore()
}

export interface FrameCanvas { c: Canvas; ctx: Ctx; scratch: { c: Canvas; ctx: Ctx } }

export function frameCanvas(): FrameCanvas {
  const { c, ctx } = canvas(VW, VH)
  return { c, ctx, scratch: canvas(VW, VH) }
}

/** Frame f of the whole video. */
export function drawFrame(v: PreparedVideo, f: number, fc: FrameCanvas, seed: number): void {
  let cur = 0
  for (let i = 0; i < v.items.length; i++) if ((v.items[i] as TimedScene).start <= f) cur = i
  const item = v.items[cur] as TimedScene
  const scene = v.scenes[cur]
  if (!scene) throw new Error('Adegan belum disiapkan.')
  drawScene(fc.ctx, v, scene, f - item.start, seed + cur)
  const prev = v.items[cur - 1]
  const prevScene = v.scenes[cur - 1]
  if (prev && prevScene && f < prev.start + prev.frames) {
    drawScene(fc.scratch.ctx, v, prevScene, f - prev.start, seed + cur - 1)
    wipe(fc.ctx, v, fc.scratch.c, f - item.start)
  }
  overlays(fc.ctx, v, f)
}

/** One scene with everything in place, for the storyboard. */
export function drawPreview(v: PreparedVideo, index: number, fc: FrameCanvas, seed: number): void {
  const scene = v.scenes[index]
  if (!scene) throw new Error('Adegan tidak ada.')
  drawScene(fc.ctx, v, scene, scene.hero, seed + index)
  overlays(fc.ctx, v, scene.hero)
}

/** Text for the logs and tests: what each scene says, in order. */
export function sceneSummary(scenes: VideoScene[]): string[] {
  return scenes.map(s => `${s.kind}: ${s.big ? `${s.big} · ` : ''}${plain(s.text)}`)
}
