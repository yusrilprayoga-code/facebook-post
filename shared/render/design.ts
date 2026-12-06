// Free editing ("Edit bebas"): a post's design frozen out of its template into layers of its own, which the editor
// moves, resizes, turns, recolours, adds to and takes away. Text that comes from the post (headline, category
// label, credit, the page address) stays bound to it, so rewriting or translating the copy still changes the
// picture. Pure: the browser editor, the export, the server render and the tests share it.
import { FONT_FAMILIES, nearestWeight } from '../fonts'
import type { Brand, Rect } from '../types'
import type { Anchor, Layer, Stroke, TextExtras } from './layers'
import type { HighlightStyle, TextBoxStyle } from './text'

/** Where a text layer's words come from, when not its own. */
export type Bind = 'headline' | 'label' | 'credit' | 'page'

export interface LayerMeta {
  id: string
  name: string
  bind?: Bind
  upper?: boolean // the bound text shown in capitals
  pageExtra?: boolean // the page address written up the side of the headline block (TextExtras.vlabel)
  rot?: number // degrees, clockwise, around the centre of the layer's box
  opacity?: number // 0..1
  flipX?: boolean
  flipY?: boolean
  locked?: boolean
  hidden?: boolean
}

export type DesignLayer = Layer & LayerMeta

export interface DesignDoc {
  v: 1
  base: string // the template it was frozen from
  layers: DesignLayer[]
}

/** What the bindings read. */
export interface BindSource {
  headline: string
  label: string
  credit: string
}

export const MAX_LAYERS = 80

const LAYER_NAMES: Record<Layer['kind'], string> = {
  photo: 'Foto', fill: 'Kotak', shape: 'Bentuk', gradient: 'Gradasi', dots: 'Titik-titik', line: 'Garis', text: 'Teks',
  label: 'Teks kecil', vlabel: 'Teks tegak', logo: 'Logo', image: 'Gambar',
}
const BIND_NAMES: Record<Bind, string> = { headline: 'Judul', label: 'Label kategori', credit: 'Kredit foto', page: 'Alamat halaman' }

const upperId = (s: string) => s.toLocaleUpperCase('id-ID')

/**
 * A deep copy of plain layer data. Not structuredClone: in the editor the layers are Vue's reactive proxies,
 * which structuredClone refuses (DataCloneError); JSON reads through them.
 */
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T

/**
 * The template's layers as a design: ids, names, and the text that comes from the post marked as bound.
 * `layers` is what the template draws now (buildLayers).
 */
export function freezeDesign(layers: Layer[], doc: BindSource, brand: Brand, templateId: string): DesignDoc {
  const label = upperId(doc.label.trim() || 'INFO')
  const credit = doc.credit.trim()
  const out = layers.map((l, i): DesignLayer => {
    const meta: LayerMeta = { id: `t${i + 1}`, name: LAYER_NAMES[l.kind] }
    const copy = clone(l) as DesignLayer
    if (l.kind === 'text' && l.text === doc.headline) {
      meta.bind = 'headline'
      if (l.extras?.vlabel?.text === brand.pageUrl) meta.pageExtra = true
    } else if ((l.kind === 'label' || l.kind === 'vlabel') && (l.text === brand.pageUrl || l.text === upperId(brand.pageUrl))) {
      meta.bind = 'page'
      meta.upper = l.text !== brand.pageUrl
    } else if (l.kind === 'label' && l.text === label) {
      meta.bind = 'label'
      meta.upper = true
    } else if (l.kind === 'label' && credit && l.text === credit) {
      meta.bind = 'credit'
    }
    if (meta.bind) meta.name = BIND_NAMES[meta.bind]
    if (l.kind === 'fill' && l.rect.w >= 1000 && l.rect.h >= 300) meta.name = 'Panel'
    return { ...copy, ...meta }
  })
  return { v: 1, base: templateId, layers: out }
}

/** A layer with its bound text filled in from the post and the brand. */
export function boundLayer(l: DesignLayer, doc: BindSource, brand: Brand): DesignLayer {
  if (l.kind === 'text' && l.pageExtra && l.extras?.vlabel) {
    l = { ...l, extras: { ...l.extras, vlabel: { ...l.extras.vlabel, text: brand.pageUrl } } }
  }
  if (!l.bind || !('text' in l)) return l
  let text = l.bind === 'headline' ? doc.headline : l.bind === 'label' ? doc.label.trim() || 'INFO' : l.bind === 'credit' ? doc.credit.trim() : brand.pageUrl
  if (l.upper) text = upperId(text)
  return { ...l, text } as DesignLayer
}

/** The layers a design draws, in order: bound text filled in, hidden ones left out. */
export function designLayers(design: DesignDoc, doc: BindSource, brand: Brand): DesignLayer[] {
  return design.layers.filter(l => !l.hidden).map(l => boundLayer(l, doc, brand))
}

// ---------- moving and resizing ----------

/** The layer moved by (dx, dy) template pixels. */
export function moveLayer<L extends DesignLayer>(l: L, dx: number, dy: number): L {
  const n = clone(l) as DesignLayer
  switch (n.kind) {
    case 'photo':
    case 'fill':
    case 'gradient':
    case 'dots':
    case 'image':
      n.rect = { ...n.rect, x: n.rect.x + dx, y: n.rect.y + dy }
      if (n.kind === 'photo' && n.view) n.view = { ...n.view, x: n.view.x + dx, y: n.view.y + dy }
      break
    case 'text':
      n.rect = { ...n.rect, x: n.rect.x + dx, y: n.rect.y + dy }
      if (n.extras?.rule) n.extras.rule.x += dx
      if (n.extras?.vlabel) n.extras.vlabel.cx += dx
      break
    case 'shape':
      n.points = n.points.map(([x, y]) => [x + dx, y + dy])
      break
    case 'line':
      n.x1 += dx
      n.x2 += dx
      n.y1 += dy
      n.y2 += dy
      break
    case 'label':
    case 'logo':
      n.x += dx
      n.y += dy
      break
    case 'vlabel':
      n.cx += dx
      n.cy += dy
      break
  }
  return n as L
}

/**
 * The layer stretched from box `from` to box `to` (both unturned, template pixels). Text boxes and frames take
 * the new box; with `scale` (dragging a corner), letters, labels and the logo grow by that factor too.
 */
export function resizeLayer<L extends DesignLayer>(l: L, from: Rect, to: Rect, scale: number | null = null): L {
  const sx = from.w > 0 ? to.w / from.w : 1
  const sy = from.h > 0 ? to.h / from.h : 1
  const s = scale ?? Math.sqrt(Math.abs(sx * sy))
  const mx = (x: number) => to.x + (x - from.x) * sx
  const my = (y: number) => to.y + (y - from.y) * sy
  const mr = (r: Rect): Rect => ({ x: mx(r.x), y: my(r.y), w: r.w * sx, h: r.h * sy })
  const n = clone(l) as DesignLayer
  switch (n.kind) {
    case 'photo':
      n.rect = mr(n.rect)
      if (n.view) n.view = mr(n.view)
      break
    case 'fill':
    case 'gradient':
    case 'dots':
    case 'image':
      n.rect = mr(n.rect)
      break
    case 'text':
      n.rect = mr(n.rect)
      if (n.extras?.rule) n.extras.rule.x = mx(n.extras.rule.x)
      if (n.extras?.vlabel) n.extras.vlabel.cx = mx(n.extras.vlabel.cx)
      if (scale) {
        n.style = { ...n.style, maxSize: clampN(n.style.maxSize * scale, 8, 400), minSize: clampN(n.style.minSize * scale, 6, 400) }
      }
      break
    case 'shape':
      n.points = n.points.map(([x, y]) => [mx(x), my(y)])
      break
    case 'line':
      n.x1 = mx(n.x1)
      n.x2 = mx(n.x2)
      n.y1 = my(n.y1)
      n.y2 = my(n.y2)
      break
    case 'label':
      n.x = mx(n.x)
      n.y = my(n.y)
      n.size = clampN(n.size * s, 6, 400)
      if (n.padX) n.padX *= s
      if (n.padY) n.padY *= s
      if (n.radius) n.radius *= s
      break
    case 'vlabel':
      n.cx = mx(n.cx)
      n.cy = my(n.cy)
      n.size = clampN(n.size * s, 6, 400)
      break
    case 'logo':
      n.x = mx(n.x)
      n.y = my(n.y)
      n.h = clampN(n.h * s, 8, 1000)
      break
  }
  return n as L
}

/** Whether dragging the box's sides stretches the layer, or it only grows evenly (labels, the logo). */
export const keepsShape = (l: Layer) => l.kind === 'label' || l.kind === 'vlabel' || l.kind === 'logo'

// ---------- new layers ----------

let seq = 0
export function newLayerId(): string {
  seq = (seq + 1) % 1e6
  return `n${Date.now().toString(36)}${seq.toString(36)}`
}

export function newText(font: string, color: string, at: { x: number; y: number }, text = 'Ketik teksmu'): DesignLayer {
  const style: TextBoxStyle = {
    font, weight: nearestWeight(font, 800), color, maxSize: 64, minSize: 24, lineHeight: 1.12, align: 'center', valign: 'middle',
    uppercase: false, highlight: null, maxLines: 6, balance: true,
  }
  return { kind: 'text', rect: { x: at.x - 320, y: at.y - 80, w: 640, h: 160 }, text, style, id: newLayerId(), name: 'Teks' }
}

export function newShape(kind: 'kotak' | 'lingkaran' | 'garis', color: string, at: { x: number; y: number }): DesignLayer {
  if (kind === 'garis') return { kind: 'line', x1: at.x - 200, y1: at.y, x2: at.x + 200, y2: at.y, width: 8, color, id: newLayerId(), name: 'Garis' }
  const size = kind === 'lingkaran' ? 300 : 360
  return {
    kind: 'fill', rect: { x: at.x - size / 2, y: at.y - size / 2, w: size, h: kind === 'lingkaran' ? size : 240 }, color,
    ...(kind === 'lingkaran' ? { ellipse: true } : { radius: 16 }), id: newLayerId(), name: kind === 'lingkaran' ? 'Lingkaran' : 'Kotak',
  }
}

/** A picture placed at its own shape, `maxSide` across at most. */
export function newImage(src: string, width: number, height: number, at: { x: number; y: number }, maxSide = 520): DesignLayer {
  const k = Math.min(1, maxSide / Math.max(width, height, 1))
  const w = Math.max(40, Math.round(width * k))
  const h = Math.max(40, Math.round(height * k))
  return { kind: 'image', rect: { x: at.x - w / 2, y: at.y - h / 2, w, h }, src, id: newLayerId(), name: 'Gambar' }
}

/** A copy a little to the side, with a new id. */
export function duplicateLayer(l: DesignLayer, words?: string): DesignLayer {
  const copy: DesignLayer = { ...moveLayer(l, 24, 24), id: newLayerId(), name: `${l.name} (salinan)`, locked: false }
  // a bound text copied keeps the words it shows now, but no longer follows the post
  if (words !== undefined && 'text' in copy) (copy as { text: string }).text = words
  delete copy.bind
  delete copy.upper
  delete copy.pageExtra
  return copy
}

// ---------- keeping stored designs sane ----------

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i
const RGBA = /^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(?:,\s*(?:0|1|0?\.\d+)\s*)?\)$/i
const MEDIA = /^[a-z0-9][a-z0-9-]{2,60}\.(?:jpg|png|webp|gif)$/
const ANCHORS: Anchor[] = ['tl', 'tr', 'bl', 'br', 'tc', 'bc', 'lc', 'rc', 'cc']
const FONTS = new Set(FONT_FAMILIES.map(f => f.family))

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v)
function clampN(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, v))
}
const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? clampN(v, lo, hi) : d)
const optNum = (v: unknown, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? clampN(v, lo, hi) : undefined)
const color = (v: unknown, d: string) => (typeof v === 'string' && (HEX.test(v.trim()) || RGBA.test(v.trim())) ? v.trim() : d)
const optColor = (v: unknown) => (typeof v === 'string' && (HEX.test(v.trim()) || RGBA.test(v.trim())) ? v.trim() : undefined)
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '')
const P = 6000 // how far outside the 1080×1350 page a layer may be
const rect = (v: unknown): Rect | null => {
  if (!isObj(v)) return null
  const w = num(v.w, 0, P, 0)
  const h = num(v.h, 0, P, 0)
  if (w < 1 || h < 1) return null
  return { x: num(v.x, -P, P, 0), y: num(v.y, -P, P, 0), w, h }
}
const stroke = (v: unknown): Stroke | undefined => {
  if (!isObj(v)) return undefined
  const width = num(v.width, 0, 200, 0)
  return width > 0 ? { width, color: color(v.color, '#FFFFFF') } : undefined
}
const focusOf = (v: unknown) => (isObj(v) ? { x: num(v.x, 0, 1, 0.5), y: num(v.y, 0, 1, 0.5) } : undefined)
const font = (v: unknown) => (typeof v === 'string' && FONTS.has(v) ? v : 'Montserrat')
const drop = <T extends Obj>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T

function highlight(v: unknown): HighlightStyle | null {
  if (!isObj(v)) return null
  const mode = v.mode === 'marker' || v.mode === 'underline' ? v.mode : 'color'
  return drop({ mode, color: color(v.color, '#FFD400'), text: optColor(v.text) }) as HighlightStyle
}

function textStyle(v: unknown): TextBoxStyle {
  const s = isObj(v) ? v : {}
  const f = font(s.font)
  const maxSize = num(s.maxSize, 8, 400, 72)
  return drop({
    font: f,
    weight: nearestWeight(f, num(s.weight, 100, 900, 800)),
    color: color(s.color, '#111111'),
    maxSize,
    minSize: Math.min(maxSize, num(s.minSize, 6, 400, 28)),
    lineHeight: num(s.lineHeight, 0.7, 2.5, 1.12),
    align: s.align === 'center' || s.align === 'right' ? s.align : 'left',
    valign: s.valign === 'top' || s.valign === 'bottom' ? s.valign : 'middle',
    uppercase: s.uppercase === true,
    highlight: highlight(s.highlight),
    maxLines: Math.round(num(s.maxLines, 1, 20, 6)),
    balance: s.balance !== false,
    tracking: optNum(s.tracking, -0.2, 1),
    shadow: isObj(s.shadow) ? { color: color(s.shadow.color, 'rgba(0,0,0,0.5)'), blur: num(s.shadow.blur, 0, 80, 8), y: num(s.shadow.y, -40, 40, 2) } : undefined,
    lineBox: isObj(s.lineBox)
      ? drop({ color: color(s.lineBox.color, '#FFFFFF'), padX: num(s.lineBox.padX, 0, 2, 0.3), padY: num(s.lineBox.padY, 0, 2, 0.1), radius: optNum(s.lineBox.radius, 0, 100) })
      : undefined,
  }) as TextBoxStyle
}

function extras(v: unknown): TextExtras | undefined {
  if (!isObj(v)) return undefined
  const out: TextExtras = {}
  if (isObj(v.rule)) out.rule = drop({ x: num(v.rule.x, -P, P, 0), width: num(v.rule.width, 0, 100, 4), color: color(v.rule.color, '#111111'), pad: optNum(v.rule.pad, 0, 200) })
  if (isObj(v.vlabel)) {
    out.vlabel = drop({
      cx: num(v.vlabel.cx, -P, P, 0), text: str(v.vlabel.text, 200), size: num(v.vlabel.size, 6, 200, 22), weight: num(v.vlabel.weight, 100, 900, 500),
      font: font(v.vlabel.font), color: color(v.vlabel.color, '#111111'), alpha: optNum(v.vlabel.alpha, 0, 1),
    })
  }
  if (isObj(v.topBar)) out.topBar = { w: num(v.topBar.w, 0, 2000, 80), h: num(v.topBar.h, 0, 200, 8), color: color(v.topBar.color, '#111111'), gap: num(v.topBar.gap, 0, 400, 20) }
  return Object.keys(out).length ? out : undefined
}

/** One stored layer made safe to draw, or null when it is not one. */
export function normalizeLayer(raw: unknown, i: number): DesignLayer | null {
  if (!isObj(raw)) return null
  const meta = drop({
    id: typeof raw.id === 'string' && /^[a-z0-9]{1,24}$/i.test(raw.id) ? raw.id : `x${i}`,
    name: str(raw.name, 60) || 'Lapisan',
    bind: raw.bind === 'headline' || raw.bind === 'label' || raw.bind === 'credit' || raw.bind === 'page' ? raw.bind : undefined,
    upper: raw.upper === true ? true : undefined,
    pageExtra: raw.pageExtra === true ? true : undefined,
    rot: optNum(raw.rot, -360, 360),
    opacity: optNum(raw.opacity, 0, 1),
    flipX: raw.flipX === true ? true : undefined,
    flipY: raw.flipY === true ? true : undefined,
    locked: raw.locked === true ? true : undefined,
    hidden: raw.hidden === true ? true : undefined,
  }) as LayerMeta
  const r = rect(raw.rect)
  switch (raw.kind) {
    case 'photo':
      if (!r) return null
      return drop({ kind: 'photo' as const, rect: r, view: rect(raw.view) ?? undefined, focus: focusOf(raw.focus), zoom: optNum(raw.zoom, 1, 8), radius: optNum(raw.radius, 0, P), shade: optNum(raw.shade, 0, 1), border: stroke(raw.border), ...meta })
    case 'image':
      if (!r || typeof raw.src !== 'string' || !MEDIA.test(raw.src)) return null
      return drop({ kind: 'image' as const, rect: r, src: raw.src, focus: focusOf(raw.focus), zoom: optNum(raw.zoom, 1, 8), radius: optNum(raw.radius, 0, P), border: stroke(raw.border), ...meta })
    case 'fill':
      if (!r) return null
      return drop({
        kind: 'fill' as const, rect: r, color: color(raw.color, '#FFFFFF'), radius: optNum(raw.radius, 0, P), alpha: optNum(raw.alpha, 0, 1),
        shadow: isObj(raw.shadow) ? { color: color(raw.shadow.color, 'rgba(0,0,0,0.3)'), blur: num(raw.shadow.blur, 0, 120, 20), y: num(raw.shadow.y, -60, 60, 6) } : undefined,
        ellipse: raw.ellipse === true ? true : undefined, stroke: stroke(raw.stroke), ...meta,
      })
    case 'gradient': {
      if (!r || !Array.isArray(raw.stops)) return null
      const stops = raw.stops.filter((s): s is [number, string] => Array.isArray(s) && typeof s[0] === 'number' && typeof s[1] === 'string')
        .slice(0, 12).map(([a, c]) => [clampN(a, 0, 1), color(c, 'rgba(0,0,0,0)')] as [number, string])
      return stops.length >= 2 ? { kind: 'gradient', rect: r, stops, ...meta } : null
    }
    case 'dots':
      if (!r) return null
      return { kind: 'dots', rect: r, color: color(raw.color, '#111111'), gap: num(raw.gap, 4, 400, 24), r: num(raw.r, 0.5, 100, 2), ...meta }
    case 'shape': {
      if (!Array.isArray(raw.points)) return null
      const points = raw.points.filter((p): p is [number, number] => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]))
        .slice(0, 64).map(([x, y]) => [clampN(x, -P, P), clampN(y, -P, P)] as [number, number])
      return points.length >= 3 ? drop({ kind: 'shape' as const, points, color: color(raw.color, '#111111'), alpha: optNum(raw.alpha, 0, 1), ...meta }) : null
    }
    case 'line':
      return {
        kind: 'line', x1: num(raw.x1, -P, P, 0), y1: num(raw.y1, -P, P, 0), x2: num(raw.x2, -P, P, 100), y2: num(raw.y2, -P, P, 0),
        width: num(raw.width, 0.5, 200, 4), color: color(raw.color, '#111111'), ...meta,
      }
    case 'text':
      if (!r) return null
      return drop({ kind: 'text' as const, rect: r, text: str(raw.text, 2000), style: textStyle(raw.style), extras: extras(raw.extras), ...meta })
    case 'label': {
      const f = font(raw.font)
      return drop({
        kind: 'label' as const, x: num(raw.x, -P, P, 0), y: num(raw.y, -P, P, 0), anchor: ANCHORS.includes(raw.anchor as Anchor) ? (raw.anchor as Anchor) : 'tl',
        text: str(raw.text, 300), font: f, size: num(raw.size, 6, 400, 22), weight: nearestWeight(f, num(raw.weight, 100, 900, 600)),
        color: color(raw.color, '#111111'), bg: optColor(raw.bg), padX: optNum(raw.padX, 0, 400), padY: optNum(raw.padY, 0, 400), radius: optNum(raw.radius, 0, 400),
        tracking: optNum(raw.tracking, -0.2, 1), alpha: optNum(raw.alpha, 0, 1), shadow: raw.shadow === true ? true : undefined,
        rules: isObj(raw.rules) ? { gap: num(raw.rules.gap, 0, 400, 12), len: num(raw.rules.len, 0, 2000, 40), width: num(raw.rules.width, 0, 50, 2), color: color(raw.rules.color, '#111111') } : undefined,
        ...meta,
      })
    }
    case 'vlabel': {
      const f = font(raw.font)
      return drop({
        kind: 'vlabel' as const, cx: num(raw.cx, -P, P, 0), cy: num(raw.cy, -P, P, 0), text: str(raw.text, 300), font: f, size: num(raw.size, 6, 400, 22),
        weight: nearestWeight(f, num(raw.weight, 100, 900, 600)), color: color(raw.color, '#111111'), alpha: optNum(raw.alpha, 0, 1), dir: raw.dir === 'down' ? 'down' as const : 'up' as const,
        ...meta,
      })
    }
    case 'logo':
      return { kind: 'logo', x: num(raw.x, -P, P, 0), y: num(raw.y, -P, P, 0), h: num(raw.h, 8, 1000, 64), anchor: ANCHORS.includes(raw.anchor as Anchor) ? (raw.anchor as Anchor) : 'tl', ...meta }
    default:
      return null
  }
}

/** A stored design made safe to draw (unknown layers dropped, numbers kept in range), or null. */
export function normalizeDesign(raw: unknown): DesignDoc | null {
  if (!isObj(raw) || !Array.isArray(raw.layers)) return null
  const seen = new Set<string>()
  const layers: DesignLayer[] = []
  for (const [i, l] of raw.layers.slice(0, MAX_LAYERS).entries()) {
    const n = normalizeLayer(l, i)
    if (!n) continue
    if (seen.has(n.id)) n.id = `${n.id}d${i}`
    seen.add(n.id)
    layers.push(n)
  }
  return { v: 1, base: typeof raw.base === 'string' ? raw.base.slice(0, 40) : '', layers }
}
