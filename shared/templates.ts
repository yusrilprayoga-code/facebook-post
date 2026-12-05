// The neotivee template family. Every template is 1080×1350 (4:5, the size Facebook shows biggest in the feed)
// and returns layers for the renderer. Each one varies by knobs (panel size, logo corner, accent, tone...)
// so two posts with the same template still look different.
//
// To add a template: copy one block below, give it a new id, adjust the layers, and add it to TEMPLATES.
import { contrast, inkOn } from './color'
import { nearestWeight, prefersUppercase } from './fonts'
import { clamp, lerp } from './render/ctx'
import type { Anchor, LabelLayer, Layer, LogoLayer, TextExtras } from './render/layers'
import type { HighlightStyle, TextBoxStyle } from './render/text'
import type { Brand, Corner, Side, TextStyle, Tone, VariantKnobs } from './types'

export const W = 1080
export const H = 1350

const INK = '#111111'
const PAPER = '#FFFFFF'
const NIGHT = '#0D0D0E'

export interface BuildInput {
  knobs: VariantKnobs
  brand: Brand
  headline: string
  label: string
  credit: string
  text: TextStyle
}

/** Values the rotation may pick for each knob (repeats = more likely). */
export interface KnobSpace {
  tone: Tone[]
  strip: boolean[]
  side: Side[]
  logo: Corner[]
  highlight: boolean[]
}

export interface TemplateDef {
  id: string
  name: string
  blurb: string
  size: { w: number; h: number }
  defaultWeight: number // how often the rotation picks it, relative to the others
  space: KnobSpace
  usesLabel?: boolean // shows the category label (editable in the editor)
  fixedPanel?: boolean // the panel-size knob does nothing in this template
  build: (b: BuildInput) => Layer[]
}

type HeadBase = Omit<TextBoxStyle, 'font' | 'weight' | 'uppercase'> & { uppercase?: boolean }

/** Template text defaults + the font, weight, size and case chosen in the editor. */
function head(b: BuildInput, base: HeadBase): TextBoxStyle {
  const scale = clamp(b.text.scale || 1, 0.6, 1.4)
  const font = b.text.font
  const condensed = font === 'Anton' || font === 'Bebas Neue' ? 1.14 : 1
  const maxSize = base.maxSize * scale * condensed
  return {
    ...base,
    font,
    weight: nearestWeight(font, b.text.weight),
    uppercase: b.text.uppercase ?? ((base.uppercase ?? false) || prefersUppercase(font)),
    maxSize,
    minSize: Math.min(base.minSize * scale * condensed, maxSize),
  }
}

/** Highlight for *marked* words that stays readable on `bg`. */
function hl(b: BuildInput, bg: string, prefer: HighlightStyle['mode'] = 'color'): HighlightStyle | null {
  if (!b.knobs.highlight) return null
  const a = b.knobs.accent
  if (prefer === 'marker') return { mode: 'marker', color: a, text: inkOn(a) }
  if (contrast(a, bg) >= 2.6) return { mode: prefer, color: a }
  return { mode: 'marker', color: a, text: inkOn(a) }
}

function logo(b: BuildInput, y: number, inset = 94, h = 64): LogoLayer {
  return b.knobs.logo === 'tl'
    ? { kind: 'logo', x: inset, y, h, anchor: 'tl' }
    : { kind: 'logo', x: W - inset, y, h, anchor: 'tr' }
}

function credit(b: BuildInput, x: number, y: number, anchor: Anchor, color = '#FFFFFF', shadow = true): LabelLayer[] {
  const text = b.credit.trim()
  if (!text) return []
  return [{ kind: 'label', x, y, anchor, text, font: 'Montserrat', size: 19, weight: 600, color, alpha: 0.92, shadow }]
}

function urlV(b: BuildInput, cx: number, color: string): NonNullable<TextExtras['vlabel']> {
  return { cx, text: b.brand.pageUrl, size: 23, weight: 500, font: 'Montserrat', color }
}

function pageUrl(b: BuildInput, x: number, y: number, anchor: Anchor, color: string, alpha = 0.75, size = 22, shadow = false): LabelLayer {
  return { kind: 'label', x, y, anchor, text: b.brand.pageUrl, font: 'Montserrat', size, weight: 600, color, alpha, shadow }
}

const klasik: TemplateDef = {
  id: 'klasik',
  name: 'Klasik Putih',
  blurb: 'Gaya neotivee: foto di atas, panel putih, alamat halaman tegak di kiri.',
  size: { w: W, h: H },
  defaultWeight: 3,
  space: { tone: ['light'], strip: [true, true, false], side: ['left'], logo: ['tr', 'tr', 'tl'], highlight: [false, true] },
  build(b) {
    const top = Math.round(H * lerp(0.615, 0.665, b.knobs.panel))
    const bottom = b.knobs.strip ? H - 30 : H
    const layers: Layer[] = [{ kind: 'photo', rect: { x: 0, y: 0, w: W, h: top } }]
    if (b.knobs.strip) layers.push({ kind: 'photo', rect: { x: 0, y: bottom, w: W, h: H - bottom }, focus: { y: 1 }, zoom: 1 })
    layers.push(
      { kind: 'fill', rect: { x: 0, y: top, w: W, h: bottom - top }, color: PAPER },
      {
        kind: 'text',
        rect: { x: 159, y: top + 40, w: W - 159 - 58, h: bottom - top - 40 - 52 },
        text: b.headline,
        style: head(b, { color: INK, maxSize: 62, minSize: 36, lineHeight: 1.1, align: 'left', valign: 'middle', highlight: hl(b, PAPER), maxLines: 6, balance: false }),
        extras: { rule: { x: 104, width: 3, color: INK }, vlabel: urlV(b, 66, INK) },
      },
      logo(b, 85),
      ...credit(b, W - 30, top - 18, 'br'),
    )
    return layers
  },
}

const malam: TemplateDef = {
  id: 'malam',
  name: 'Malam',
  blurb: 'Panel hitam bertekstur halus, garis aksen, kata kunci berwarna.',
  size: { w: W, h: H },
  defaultWeight: 2,
  space: { tone: ['dark'], strip: [false], side: ['left'], logo: ['tr', 'tl'], highlight: [true, true, false] },
  build(b) {
    const top = Math.round(H * lerp(0.6, 0.655, b.knobs.panel))
    return [
      { kind: 'photo', rect: { x: 0, y: 0, w: W, h: top } },
      { kind: 'fill', rect: { x: 0, y: top, w: W, h: H - top }, color: NIGHT },
      { kind: 'dots', rect: { x: 0, y: top, w: W, h: H - top }, color: 'rgba(255,255,255,0.05)', gap: 18, r: 1.6 },
      { kind: 'fill', rect: { x: 0, y: top, w: W, h: 9 }, color: b.knobs.accent },
      {
        kind: 'text',
        rect: { x: 96, y: top + 60, w: W - 192, h: H - top - 60 - 118 },
        text: b.headline,
        style: head(b, { color: '#FFFFFF', maxSize: 64, minSize: 36, lineHeight: 1.1, align: 'left', valign: 'middle', highlight: hl(b, NIGHT), maxLines: 6, balance: false }),
      },
      { kind: 'label', x: 96, y: H - 58, anchor: 'bl', text: b.brand.pageUrl, font: 'Montserrat', size: 22, weight: 600, color: '#FFFFFF', alpha: 0.62 },
      { kind: 'fill', rect: { x: W - 96 - 56, y: H - 58 - 17, w: 56, h: 6 }, color: b.knobs.accent },
      logo(b, 80),
      ...credit(b, W - 30, top - 20, 'br'),
    ]
  },
}

const sorot: TemplateDef = {
  id: 'sorot',
  name: 'Sorot',
  blurb: 'Foto memenuhi halaman, judul putih di atas gradasi gelap.',
  size: { w: W, h: H },
  defaultWeight: 2,
  space: { tone: ['dark'], strip: [false], side: ['left'], logo: ['tr', 'tl'], highlight: [true, true, false] },
  build(b) {
    const gTop = Math.round(H * lerp(0.34, 0.42, b.knobs.panel))
    const textTop = Math.round(H * 0.5)
    return [
      { kind: 'photo', rect: { x: 0, y: 0, w: W, h: H }, view: { x: 0, y: 0, w: W, h: Math.round(H * 0.7) } },
      { kind: 'gradient', rect: { x: 0, y: gTop, w: W, h: H - gTop }, stops: [[0, 'rgba(0,0,0,0)'], [0.42, 'rgba(0,0,0,0.6)'], [1, 'rgba(0,0,0,0.94)']] },
      {
        kind: 'text',
        rect: { x: 84, y: textTop, w: W - 168, h: H - textTop - 148 },
        text: b.headline,
        style: head(b, {
          color: '#FFFFFF', maxSize: 70, minSize: 40, lineHeight: 1.08, align: 'left', valign: 'bottom',
          highlight: hl(b, '#000000'), maxLines: 6, balance: false, shadow: { color: 'rgba(0,0,0,0.35)', blur: 14, y: 2 },
        }),
        extras: { topBar: { w: 110, h: 10, color: b.knobs.accent, gap: 30 } },
      },
      { kind: 'label', x: 84, y: H - 66, anchor: 'bl', text: b.brand.pageUrl, font: 'Montserrat', size: 23, weight: 600, color: '#FFFFFF', alpha: 0.8 },
      logo(b, 80),
      ...credit(b, W - 84, H - 66, 'br'),
    ]
  },
}

const bingkai: TemplateDef = {
  id: 'bingkai',
  name: 'Bingkai',
  blurb: 'Foto berbingkai di atas kertas, judul rata tengah.',
  size: { w: W, h: H },
  defaultWeight: 1,
  space: { tone: ['light', 'light', 'dark'], strip: [false], side: ['left'], logo: ['tl', 'tr'], highlight: [true, false] },
  build(b) {
    const dark = b.knobs.tone === 'dark'
    const bg = dark ? '#141414' : '#F3EFE6'
    const ink = dark ? '#F5F2EA' : INK
    const m = 52
    const ph = Math.round(lerp(770, 840, b.knobs.panel))
    const textTop = m + ph + 30
    const left = b.knobs.logo === 'tl'
    return [
      { kind: 'fill', rect: { x: 0, y: 0, w: W, h: H }, color: bg },
      { kind: 'photo', rect: { x: m, y: m, w: W - 2 * m, h: ph }, radius: 26 },
      {
        kind: 'text',
        rect: { x: 90, y: textTop, w: W - 180, h: H - textTop - 112 },
        text: b.headline,
        style: head(b, { color: ink, maxSize: 60, minSize: 34, lineHeight: 1.1, align: 'center', valign: 'middle', highlight: hl(b, bg, 'marker'), maxLines: 5, balance: true }),
      },
      {
        kind: 'label', x: W / 2, y: H - 56, anchor: 'bc', text: b.brand.pageUrl, font: 'Montserrat', size: 22, weight: 600, color: ink, alpha: 0.75,
        rules: { gap: 22, len: 110, width: 2, color: dark ? 'rgba(245,242,234,0.35)' : 'rgba(17,17,17,0.3)' },
      },
      { kind: 'logo', x: left ? m + 30 : W - m - 30, y: m + 30, h: 58, anchor: left ? 'tl' : 'tr' },
      ...credit(b, left ? W - m - 24 : m + 24, m + ph - 20, left ? 'br' : 'bl'),
    ]
  },
}

const atas: TemplateDef = {
  id: 'atas',
  name: 'Judul di Atas',
  blurb: 'Panel judul di atas, foto memenuhi bagian bawah.',
  size: { w: W, h: H },
  defaultWeight: 1,
  space: { tone: ['light', 'light', 'dark'], strip: [false], side: ['left'], logo: ['tl', 'tr'], highlight: [true, false] },
  build(b) {
    const dark = b.knobs.tone === 'dark'
    const bg = dark ? NIGHT : PAPER
    const ink = dark ? '#FFFFFF' : INK
    const ph = Math.round(H * lerp(0.29, 0.345, b.knobs.panel))
    const left = b.knobs.logo === 'tl'
    return [
      { kind: 'fill', rect: { x: 0, y: 0, w: W, h: ph }, color: bg },
      { kind: 'photo', rect: { x: 0, y: ph, w: W, h: H - ph } },
      { kind: 'fill', rect: { x: 0, y: ph, w: W, h: 8 }, color: b.knobs.accent },
      {
        kind: 'text',
        rect: { x: 159, y: 46, w: W - 159 - 58, h: ph - 46 - 50 },
        text: b.headline,
        style: head(b, { color: ink, maxSize: 58, minSize: 30, lineHeight: 1.1, align: 'left', valign: 'middle', highlight: hl(b, bg), maxLines: 5, balance: false }),
        extras: { rule: { x: 104, width: 3, color: ink }, vlabel: urlV(b, 66, ink) },
      },
      { kind: 'logo', x: left ? 60 : W - 60, y: H - 60, h: 60, anchor: left ? 'bl' : 'br' },
      ...credit(b, left ? W - 36 : 36, H - 36, left ? 'br' : 'bl'),
    ]
  },
}

const kotak: TemplateDef = {
  id: 'kotak',
  name: 'Foto Kotak',
  blurb: 'Foto persegi 1:1 utuh, judul ringkas di bawah, alamat halaman di sisi foto.',
  size: { w: W, h: H },
  defaultWeight: 1,
  fixedPanel: true,
  space: { tone: ['light', 'dark'], strip: [false], side: ['left', 'right'], logo: ['tr'], highlight: [true, false] },
  build(b) {
    const dark = b.knobs.tone === 'dark'
    const bg = dark ? NIGHT : PAPER
    const ink = dark ? '#FFFFFF' : INK
    const S = 1080
    const left = b.knobs.side === 'left'
    return [
      { kind: 'photo', rect: { x: 0, y: 0, w: W, h: S } },
      { kind: 'fill', rect: { x: left ? 0 : W - 56, y: 0, w: 56, h: S }, color: '#000000', alpha: 0.36 },
      { kind: 'vlabel', cx: left ? 28 : W - 28, cy: S / 2, text: b.brand.pageUrl, font: 'Montserrat', size: 22, weight: 600, color: '#FFFFFF', alpha: 0.94, dir: 'up' },
      { kind: 'fill', rect: { x: 0, y: S, w: W, h: H - S }, color: bg },
      { kind: 'fill', rect: { x: 0, y: S, w: W, h: 7 }, color: b.knobs.accent },
      {
        kind: 'text',
        rect: { x: 72, y: S + 36, w: W - 144, h: H - S - 36 - 26 },
        text: b.headline,
        style: head(b, { color: ink, maxSize: 52, minSize: 26, lineHeight: 1.08, align: 'left', valign: 'middle', highlight: hl(b, bg), maxLines: 4, balance: false }),
      },
      { kind: 'logo', x: left ? W - 40 : 40, y: 40, h: 58, anchor: left ? 'tr' : 'tl' },
      ...credit(b, left ? W - 28 : 28, S - 22, left ? 'br' : 'bl'),
    ]
  },
}

const pita: TemplateDef = {
  id: 'pita',
  name: 'Pita Label',
  blurb: 'Label kategori di batas foto, kata kunci bergaris bawah.',
  size: { w: W, h: H },
  defaultWeight: 1,
  usesLabel: true,
  space: { tone: ['light', 'light', 'dark'], strip: [false], side: ['left'], logo: ['tr', 'tl'], highlight: [true] },
  build(b) {
    const dark = b.knobs.tone === 'dark'
    const bg = dark ? NIGHT : PAPER
    const ink = dark ? '#FFFFFF' : INK
    const top = Math.round(H * lerp(0.6, 0.645, b.knobs.panel))
    const label = (b.label.trim() || 'INFO').toLocaleUpperCase('id-ID')
    return [
      { kind: 'photo', rect: { x: 0, y: 0, w: W, h: top } },
      { kind: 'fill', rect: { x: 0, y: top, w: W, h: H - top }, color: bg },
      { kind: 'label', x: 96, y: top, anchor: 'lc', text: label, font: 'Montserrat', size: 26, weight: 800, color: inkOn(b.knobs.accent), bg: b.knobs.accent, padX: 24, padY: 12, radius: 6, tracking: 0.1 },
      {
        kind: 'text',
        rect: { x: 96, y: top + 72, w: W - 192, h: H - top - 72 - 112 },
        text: b.headline,
        style: head(b, { color: ink, maxSize: 60, minSize: 34, lineHeight: 1.14, align: 'left', valign: 'middle', highlight: hl(b, bg, 'underline'), maxLines: 6, balance: false }),
      },
      { kind: 'line', x1: 96, y1: H - 92, x2: W - 96, y2: H - 92, width: 2, color: dark ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.12)' },
      { kind: 'label', x: 96, y: H - 46, anchor: 'bl', text: b.brand.pageUrl, font: 'Montserrat', size: 21, weight: 600, color: ink, alpha: 0.7 },
      logo(b, 80),
      ...credit(b, W - 30, top - 34, 'br'),
    ]
  },
}

const kartu: TemplateDef = {
  id: 'kartu',
  name: 'Kartu',
  blurb: 'Foto penuh, judul di kartu membulat yang melayang di bagian bawah.',
  size: { w: W, h: H },
  defaultWeight: 1,
  space: { tone: ['light', 'light', 'dark'], strip: [false], side: ['left'], logo: ['tr', 'tl'], highlight: [true, true, false] },
  build(b) {
    const dark = b.knobs.tone === 'dark'
    const card = dark ? '#151517' : PAPER
    const ink = dark ? '#FFFFFF' : INK
    const m = 46
    const pad = 58
    const ch = Math.round(lerp(420, 490, b.knobs.panel))
    const cy = H - m - ch
    const foot = H - m - 58 // middle of the card's bottom row
    return [
      { kind: 'photo', rect: { x: 0, y: 0, w: W, h: H }, view: { x: 0, y: 0, w: W, h: cy } },
      { kind: 'gradient', rect: { x: 0, y: cy - 280, w: W, h: H - cy + 280 }, stops: [[0, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0.5)']] },
      { kind: 'fill', rect: { x: m, y: cy, w: W - 2 * m, h: ch }, color: card, radius: 30, shadow: { color: 'rgba(0,0,0,0.4)', blur: 48, y: 16 } },
      {
        kind: 'text',
        rect: { x: m + pad, y: cy + 52, w: W - 2 * (m + pad), h: foot - 44 - (cy + 52) },
        text: b.headline,
        style: head(b, { color: ink, maxSize: 60, minSize: 32, lineHeight: 1.1, align: 'left', valign: 'middle', highlight: hl(b, card), maxLines: 5, balance: false }),
      },
      { kind: 'fill', rect: { x: m + pad, y: foot - 7, w: 14, h: 14 }, color: b.knobs.accent, radius: 7 },
      pageUrl(b, m + pad + 28, foot, 'lc', ink, 0.7, 21),
      logo(b, 80),
      ...credit(b, W - m - 6, cy - 22, 'br'),
    ]
  },
}

const siaran: TemplateDef = {
  id: 'siaran',
  name: 'Siaran',
  blurb: 'Gaya berita TV: tab label kategori, judul di bilah lebar, pita alamat halaman di dasar.',
  size: { w: W, h: H },
  defaultWeight: 1,
  usesLabel: true,
  space: { tone: ['light', 'light', 'dark'], strip: [false], side: ['left'], logo: ['tr', 'tl'], highlight: [true, false] },
  build(b) {
    const dark = b.knobs.tone === 'dark'
    const bar = dark ? NIGHT : PAPER
    const ink = dark ? '#FFFFFF' : INK
    const a = b.knobs.accent
    const tick = 68
    const bh = Math.round(lerp(330, 400, b.knobs.panel))
    const by = H - tick - bh
    const label = (b.label.trim() || 'INFO').toLocaleUpperCase('id-ID')
    return [
      { kind: 'photo', rect: { x: 0, y: 0, w: W, h: by } },
      { kind: 'gradient', rect: { x: 0, y: by - 240, w: W, h: 240 }, stops: [[0, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0.38)']] },
      { kind: 'fill', rect: { x: 0, y: by, w: W, h: bh }, color: bar },
      { kind: 'fill', rect: { x: 0, y: by, w: 16, h: bh }, color: a },
      { kind: 'label', x: 64, y: by, anchor: 'bl', text: label, font: 'Montserrat', size: 27, weight: 800, color: inkOn(a), bg: a, padX: 24, padY: 13, tracking: 0.08 },
      {
        kind: 'text',
        rect: { x: 64, y: by + 40, w: W - 128, h: bh - 40 - 36 },
        text: b.headline,
        style: head(b, { color: ink, maxSize: 60, minSize: 32, lineHeight: 1.1, align: 'left', valign: 'middle', highlight: hl(b, bar), maxLines: 5, balance: false }),
      },
      { kind: 'fill', rect: { x: 0, y: H - tick, w: W, h: tick }, color: dark ? '#222225' : '#0B0B0B' }, // a shade apart from a dark bar
      { kind: 'fill', rect: { x: 64, y: H - tick / 2 - 6, w: 12, h: 12 }, color: a },
      { kind: 'label', x: 92, y: H - tick / 2, anchor: 'lc', text: b.brand.pageUrl.toLocaleUpperCase('id-ID'), font: 'Montserrat', size: 20, weight: 700, color: '#FFFFFF', alpha: 0.92, tracking: 0.12 },
      logo(b, 80),
      ...credit(b, W - 40, by - 20, 'br'),
    ]
  },
}

const miring: TemplateDef = {
  id: 'miring',
  name: 'Miring',
  blurb: 'Panel bertepi miring dengan garis aksen diagonal, alamat halaman di sudut yang tinggi.',
  size: { w: W, h: H },
  defaultWeight: 1,
  space: { tone: ['light', 'light', 'dark'], strip: [false], side: ['left', 'right'], logo: ['tr', 'tl'], highlight: [true, false] },
  build(b) {
    const dark = b.knobs.tone === 'dark'
    const bg = dark ? NIGHT : PAPER
    const ink = dark ? '#FFFFFF' : INK
    const left = b.knobs.side === 'left'
    const mid = Math.round(H * lerp(0.575, 0.625, b.knobs.panel))
    const rise = 58
    // the edge climbs towards the side that carries the page address
    const yL = left ? mid - rise : mid + rise
    const yR = left ? mid + rise : mid - rise
    const low = mid + rise
    const band = 16
    const gap = 12
    return [
      { kind: 'photo', rect: { x: 0, y: 0, w: W, h: low }, view: { x: 0, y: 0, w: W, h: mid - rise } },
      { kind: 'shape', points: [[0, yL - gap - band], [W, yR - gap - band], [W, yR - gap], [0, yL - gap]], color: b.knobs.accent },
      { kind: 'shape', points: [[0, yL], [W, yR], [W, H], [0, H]], color: bg },
      pageUrl(b, left ? 92 : W - 92, mid - rise + 58, left ? 'lc' : 'rc', ink, 0.7, 21),
      {
        kind: 'text',
        rect: { x: 92, y: low + 34, w: W - 184, h: H - low - 34 - 70 },
        text: b.headline,
        style: head(b, { color: ink, maxSize: 60, minSize: 32, lineHeight: 1.1, align: 'left', valign: 'middle', highlight: hl(b, bg), maxLines: 6, balance: false }),
      },
      logo(b, 80),
      ...credit(b, left ? W - 30 : 30, low - gap - band - 22, left ? 'br' : 'bl'),
    ]
  },
}

const stiker: TemplateDef = {
  id: 'stiker',
  name: 'Stiker',
  blurb: 'Foto penuh, tiap baris judul berlatar kotak seperti potongan stiker.',
  size: { w: W, h: H },
  defaultWeight: 1,
  space: { tone: ['light', 'light', 'dark'], strip: [false], side: ['left'], logo: ['tr', 'tl'], highlight: [true, true, false] },
  build(b) {
    const dark = b.knobs.tone === 'dark'
    const box = dark ? '#111111' : PAPER
    const ink = dark ? '#FFFFFF' : INK
    const top = Math.round(H * lerp(0.47, 0.54, b.knobs.panel))
    return [
      { kind: 'photo', rect: { x: 0, y: 0, w: W, h: H }, view: { x: 0, y: 0, w: W, h: top } },
      { kind: 'gradient', rect: { x: 0, y: top - 160, w: W, h: H - top + 160 }, stops: [[0, 'rgba(0,0,0,0)'], [0.6, 'rgba(0,0,0,0.38)'], [1, 'rgba(0,0,0,0.7)']] },
      {
        kind: 'text',
        rect: { x: 92, y: top, w: W - 184, h: H - top - 128 },
        text: b.headline,
        style: head(b, {
          color: ink, maxSize: 60, minSize: 32, lineHeight: 1.3, align: 'left', valign: 'bottom', highlight: hl(b, box), maxLines: 6, balance: false,
          lineBox: { color: box, padX: 0.26, padY: 0.08 },
        }),
      },
      { kind: 'fill', rect: { x: 76, y: H - 70 - 3, w: 40, h: 6 }, color: b.knobs.accent },
      pageUrl(b, 76 + 40 + 16, H - 70, 'lc', '#FFFFFF', 0.92, 22, true),
      logo(b, 80),
      ...credit(b, W - 76, H - 70, 'rc'),
    ]
  },
}

const tegas: TemplateDef = {
  id: 'tegas',
  name: 'Blok Tegas',
  blurb: 'Kotak judul bergaris tebal dengan bayangan blok warna, menumpang di tepi foto.',
  size: { w: W, h: H },
  defaultWeight: 1,
  space: { tone: ['light', 'light', 'dark'], strip: [false], side: ['left'], logo: ['tr', 'tl'], highlight: [true, true, false] },
  build(b) {
    const dark = b.knobs.tone === 'dark'
    const bg = dark ? '#161616' : '#F2EEE4'
    const edge = dark ? '#F2EEE4' : INK
    const boxBg = dark ? NIGHT : PAPER
    const ink = dark ? '#FFFFFF' : INK
    const ph = Math.round(H * lerp(0.6, 0.65, b.knobs.panel))
    const off = 16 // the colour block peeks out by this much
    const bw = 6 // border
    const x = 60
    const w = W - 2 * x - off
    const y = ph - 112
    const h = H - y - 118
    return [
      { kind: 'fill', rect: { x: 0, y: 0, w: W, h: H }, color: bg },
      { kind: 'photo', rect: { x: 0, y: 0, w: W, h: ph }, view: { x: 0, y: 0, w: W, h: y } },
      { kind: 'fill', rect: { x: x + off, y: y + off, w, h }, color: b.knobs.accent },
      { kind: 'fill', rect: { x, y, w, h }, color: edge },
      { kind: 'fill', rect: { x: x + bw, y: y + bw, w: w - 2 * bw, h: h - 2 * bw }, color: boxBg },
      {
        kind: 'text',
        rect: { x: x + 50, y: y + 44, w: w - 100, h: h - 88 },
        text: b.headline,
        style: head(b, { color: ink, maxSize: 60, minSize: 32, lineHeight: 1.12, align: 'left', valign: 'middle', highlight: hl(b, boxBg, 'marker'), maxLines: 6, balance: false }),
      },
      pageUrl(b, x, H - 50, 'bl', ink, 0.75),
      logo(b, 80),
      ...credit(b, W - 30, y - 22, 'br'),
    ]
  },
}

const warna: TemplateDef = {
  id: 'warna',
  name: 'Blok Warna',
  blurb: 'Panel penuh warna aksen, judul besar, kata kunci diblok dengan warna kebalikannya.',
  size: { w: W, h: H },
  defaultWeight: 1,
  space: { tone: ['light'], strip: [false], side: ['left'], logo: ['tr', 'tl'], highlight: [true, true, false] },
  build(b) {
    const a = b.knobs.accent
    const ink = inkOn(a)
    const top = Math.round(H * lerp(0.56, 0.61, b.knobs.panel))
    return [
      { kind: 'photo', rect: { x: 0, y: 0, w: W, h: top } },
      { kind: 'fill', rect: { x: 0, y: top, w: W, h: H - top }, color: a },
      {
        kind: 'text',
        rect: { x: 90, y: top + 54, w: W - 180, h: H - top - 54 - 118 },
        text: b.headline,
        style: head(b, {
          color: ink, maxSize: 66, minSize: 34, lineHeight: 1.08, align: 'left', valign: 'middle', maxLines: 6, balance: false,
          highlight: b.knobs.highlight ? { mode: 'marker', color: ink, text: a } : null,
        }),
      },
      { kind: 'fill', rect: { x: 90, y: H - 62 - 3, w: 46, h: 6 }, color: ink },
      pageUrl(b, 90 + 46 + 18, H - 62, 'lc', ink, 0.9),
      logo(b, 80),
      ...credit(b, W - 30, top - 18, 'br'),
    ]
  },
}

export const TEMPLATES: TemplateDef[] = [klasik, malam, sorot, bingkai, atas, kotak, pita, kartu, siaran, miring, stiker, tegas, warna]

export function getTemplate(id: string): TemplateDef {
  return TEMPLATES.find(t => t.id === id) ?? klasik
}
