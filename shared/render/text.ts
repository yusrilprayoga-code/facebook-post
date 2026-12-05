// Headline layout: *marked* words, forced line breaks, auto-fit size, balanced lines.
import { fontString } from '../fonts'
import type { Rect } from '../types'
import { roundRectPath } from './ctx'
import type { Ctx2D } from './ctx'

export interface HighlightStyle {
  mode: 'color' | 'marker' | 'underline'
  color: string
  text?: string // text colour on a marker
}

export interface TextBoxStyle {
  font: string
  weight: number
  color: string
  maxSize: number
  minSize: number
  lineHeight: number
  align: 'left' | 'center' | 'right'
  valign: 'top' | 'middle' | 'bottom'
  uppercase: boolean
  highlight: HighlightStyle | null
  maxLines: number
  balance: boolean
  tracking?: number // letter spacing, em
  shadow?: { color: string; blur: number; y: number }
  /** a box behind each line, like strips of sticker tape (padding in em) */
  lineBox?: { color: string; padX: number; padY: number; radius?: number }
}

interface Segment { text: string; hl: boolean }
interface Word { segs: Segment[]; br: boolean }
interface MeasuredWord { segs: Array<Segment & { w: number }>; w: number; br: boolean }
interface Line { words: MeasuredWord[]; w: number }

export interface TextLayout {
  size: number
  lineH: number
  lines: Line[]
  space: number
  asc: number
  desc: number
  y0: number // top of the first line's em box
  /** visual bounds of the ink: cap top of the first line to baseline of the last */
  block: Rect
  fits: boolean
}

/** `*word*` toggles the highlight. An unmatched star is dropped. */
export function parseMarks(src: string): Segment[] {
  const parts = src.split('*')
  if (parts.length % 2 === 0) {
    const last = parts.pop() ?? ''
    parts[parts.length - 1] += last
  }
  return parts.map((text, i) => ({ text, hl: i % 2 === 1 })).filter(s => s.text.length > 0)
}

export function stripMarks(src: string): string {
  return parseMarks(src).map(s => s.text).join('')
}

function toWords(src: string, uppercase: boolean): Word[] {
  const words: Word[] = []
  let cur: Segment[] = []
  const flush = () => {
    if (cur.length) words.push({ segs: cur, br: false })
    cur = []
  }
  for (const seg of parseMarks(src)) {
    const text = uppercase ? seg.text.toLocaleUpperCase('id-ID') : seg.text
    for (const ch of text) {
      if (ch === '\n') {
        flush()
        words.push({ segs: [], br: true })
      } else if (/\s/.test(ch)) {
        flush()
      } else {
        const last = cur[cur.length - 1]
        if (last && last.hl === seg.hl) last.text += ch
        else cur.push({ text: ch, hl: seg.hl })
      }
    }
  }
  flush()
  return words
}

function measureStr(ctx: Ctx2D, s: string, size: number, tracking: number): number {
  return ctx.measureText(s).width + tracking * size * [...s].length
}

function wrap(words: MeasuredWord[], maxW: number, space: number, scale: number): Line[] {
  const lines: Line[] = []
  let cur: MeasuredWord[] = []
  let curW = 0
  for (const w of words) {
    if (w.br) {
      lines.push({ words: cur, w: curW })
      cur = []
      curW = 0
      continue
    }
    const ww = w.w * scale
    if (!cur.length) {
      cur = [w]
      curW = ww
    } else if (curW + space * scale + ww <= maxW + 0.01) {
      cur.push(w)
      curW += space * scale + ww
    } else {
      lines.push({ words: cur, w: curW })
      cur = [w]
      curW = ww
    }
  }
  if (cur.length || !lines.length) lines.push({ words: cur, w: curW })
  return lines
}

const REF = 100 // measure once at 100px, scale linearly while searching for the size

export function layoutText(ctx: Ctx2D, src: string, rect: Rect, style: TextBoxStyle): TextLayout {
  const tracking = style.tracking ?? 0
  const words = toWords(src.trim(), style.uppercase)

  ctx.font = fontString(style.font, style.weight, REF)
  const space = ctx.measureText(' ').width
  const measured: MeasuredWord[] = words.map((w) => {
    const segs = w.segs.map(s => ({ ...s, w: measureStr(ctx, s.text, REF, tracking) }))
    return { segs, w: segs.reduce((a, s) => a + s.w, 0), br: w.br }
  })
  const widest = Math.max(1, ...measured.map(w => w.w))

  const maxSize = Math.max(style.minSize, style.maxSize)
  let size = style.minSize
  let lines: Line[] = []
  let fits = false
  for (let s = maxSize; s >= style.minSize - 0.01; s -= Math.max(0.5, s * 0.025)) {
    const k = s / REF
    if (widest * k > rect.w) continue
    const ls = wrap(measured, rect.w, space, k)
    const h = ls.length * s * style.lineHeight
    if (ls.length <= style.maxLines && h <= rect.h) {
      size = s
      lines = ls
      fits = true
      break
    }
  }
  if (!fits) {
    size = style.minSize
    lines = wrap(measured, rect.w, space, size / REF)
  }

  // balanced lines: the narrowest width that keeps the same number of lines
  if (style.balance && lines.length > 1) {
    const k = size / REF
    let lo = Math.max(widest * k, rect.w * 0.45)
    let hi = rect.w
    const n = lines.length
    for (let i = 0; i < 14; i++) {
      const mid = (lo + hi) / 2
      if (wrap(measured, mid, space, k).length <= n) hi = mid
      else lo = mid
    }
    lines = wrap(measured, hi, space, k)
  }

  // exact widths at the final size
  const k = size / REF
  for (const line of lines) {
    for (const w of line.words) {
      for (const s of w.segs) s.w = s.w * k
      w.w = w.w * k
    }
    line.w = line.words.reduce((a, w) => a + w.w, 0) + Math.max(0, line.words.length - 1) * space * k
  }

  ctx.font = fontString(style.font, style.weight, size)
  const m = ctx.measureText('HÁgjy')
  const asc = m.fontBoundingBoxAscent ?? size * 0.95
  const desc = m.fontBoundingBoxDescent ?? size * 0.25
  const lineH = size * style.lineHeight
  const emH = asc + desc
  const totalH = (lines.length - 1) * lineH + emH
  const y0
    = style.valign === 'top' ? rect.y
      : style.valign === 'bottom' ? rect.y + rect.h - totalH
        : rect.y + (rect.h - totalH) / 2

  const maxW = Math.max(...lines.map(l => l.w))
  const left
    = style.align === 'left' ? rect.x
      : style.align === 'right' ? rect.x + rect.w - maxW
        : rect.x + (rect.w - maxW) / 2
  const capTop = y0 + asc - size * 0.74
  const lastBase = y0 + (lines.length - 1) * lineH + asc
  return {
    size,
    lineH,
    lines,
    space: space * k,
    asc,
    desc,
    y0,
    block: { x: left, y: capTop, w: maxW, h: lastBase - capTop + size * 0.04 },
    fits,
  }
}

function drawStr(ctx: Ctx2D, s: string, x: number, y: number, size: number, tracking: number) {
  if (!tracking) {
    ctx.fillText(s, x, y)
    return
  }
  let cx = x
  for (const ch of s) {
    ctx.fillText(ch, cx, y)
    cx += ctx.measureText(ch).width + tracking * size
  }
}

export function drawTextLayout(ctx: Ctx2D, layout: TextLayout, rect: Rect, style: TextBoxStyle) {
  const { size, lineH, asc, y0, space } = layout
  const tracking = style.tracking ?? 0
  const hl = style.highlight
  ctx.save()
  ctx.font = fontString(style.font, style.weight, size)
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'left'

  const startX = (w: number) => (style.align === 'left' ? rect.x : style.align === 'right' ? rect.x + rect.w - w : rect.x + (rect.w - w) / 2)

  // all line boxes first, so a box never covers the line above it
  if (style.lineBox) {
    const b = style.lineBox
    ctx.fillStyle = b.color
    layout.lines.forEach((line, i) => {
      if (!line.words.length) return
      const base = y0 + i * lineH + asc
      const padX = size * b.padX
      roundRectPath(ctx, startX(line.w) - padX, base - size * (0.86 + b.padY), line.w + padX * 2, size * (1.1 + b.padY * 2), (b.radius ?? 0) * size)
      ctx.fill()
    })
  }

  layout.lines.forEach((line, i) => {
    const base = y0 + i * lineH + asc
    const x0 = startX(line.w)

    // pass 1: marker blocks / underlines behind or under the highlighted runs
    if (hl && hl.mode !== 'color') {
      let x = x0
      let runStart: number | null = null
      let runEnd = 0
      const flushRun = () => {
        if (runStart === null) return
        ctx.fillStyle = hl.color
        if (hl.mode === 'marker') {
          const padX = size * 0.16
          ctx.fillRect(runStart - padX, base - size * 0.86, runEnd - runStart + padX * 2, size * 1.1)
        } else {
          ctx.fillRect(runStart, base + size * 0.13, runEnd - runStart, Math.max(3, size * 0.11))
        }
        runStart = null
      }
      line.words.forEach((w, wi) => {
        for (const s of w.segs) {
          if (s.hl) {
            if (runStart === null) runStart = x
            runEnd = x + s.w
          } else {
            flushRun()
          }
          x += s.w
        }
        const next = line.words[wi + 1]
        const lastSeg = w.segs[w.segs.length - 1]
        const nextFirst = next?.segs[0]
        if (!(lastSeg?.hl && nextFirst?.hl)) flushRun()
        x += space
      })
      flushRun()
    }

    // pass 2: the words
    if (style.shadow) {
      ctx.shadowColor = style.shadow.color
      ctx.shadowBlur = style.shadow.blur
      ctx.shadowOffsetY = style.shadow.y
    }
    let x = x0
    for (const w of line.words) {
      for (const s of w.segs) {
        ctx.fillStyle = s.hl && hl
          ? hl.mode === 'color' ? hl.color : hl.mode === 'marker' ? (hl.text ?? style.color) : style.color
          : style.color
        drawStr(ctx, s.text, x, base, size, tracking)
        x += s.w
      }
      x += space
    }
    ctx.shadowColor = 'rgba(0,0,0,0)'
    ctx.shadowBlur = 0
    ctx.shadowOffsetY = 0
  })
  ctx.restore()
}
