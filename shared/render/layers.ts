// What a template is made of. Templates return a list of layers; the renderer draws them in order.
import type { Rect } from '../types'
import type { TextBoxStyle } from './text'

export type Anchor = 'tl' | 'tr' | 'bl' | 'br' | 'tc' | 'bc' | 'lc' | 'rc' | 'cc'

export interface PhotoLayer {
  kind: 'photo'
  rect: Rect // where the picture is drawn (clip)
  view?: Rect // the part people actually see: the focus point is centred here (default: rect)
  focus?: { x?: number; y?: number } // override the post's focus (0..1 inside the photo region)
  zoom?: number // override the post's zoom
  radius?: number
  shade?: number // 0..1 black over the picture
  border?: Stroke // a ring around the frame (free editing)
}

export interface Shadow { color: string; blur: number; y: number }
export interface Stroke { width: number; color: string }

export interface FillLayer {
  kind: 'fill'
  rect: Rect
  color: string
  radius?: number
  alpha?: number
  shadow?: Shadow // soft shadow under the box, for a card floating over the photo
  ellipse?: boolean // an oval (a circle in a square) instead of a box (free editing)
  stroke?: Stroke // outline (free editing)
}

/** A picture added in the editor (media id), cropped to its frame the way the photo is. */
export interface ImageLayer {
  kind: 'image'
  rect: Rect
  src: string
  focus?: { x: number; y: number } // 0..1 inside the picture
  zoom?: number
  radius?: number
  border?: Stroke
}

/** A filled polygon: slanted panels and bands. */
export interface ShapeLayer { kind: 'shape'; points: Array<[number, number]>; color: string; alpha?: number }

export interface GradientLayer { kind: 'gradient'; rect: Rect; stops: Array<[number, string]> }

export interface DotsLayer { kind: 'dots'; rect: Rect; color: string; gap: number; r: number }

export interface LineLayer { kind: 'line'; x1: number; y1: number; x2: number; y2: number; width: number; color: string }

/** Things placed relative to the laid-out headline block. */
export interface TextExtras {
  rule?: { x: number; width: number; color: string; pad?: number } // vertical rule along the block
  vlabel?: { cx: number; text: string; size: number; weight: number; font: string; color: string; alpha?: number }
  topBar?: { w: number; h: number; color: string; gap: number } // short bar above the block
}

export interface TextLayer { kind: 'text'; rect: Rect; text: string; style: TextBoxStyle; extras?: TextExtras }

export interface LabelLayer {
  kind: 'label'
  x: number
  y: number
  anchor: Anchor
  text: string
  font: string
  size: number
  weight: number
  color: string
  bg?: string
  padX?: number
  padY?: number
  radius?: number
  tracking?: number // em
  alpha?: number
  shadow?: boolean // soft shadow, for text over a photo
  rules?: { gap: number; len: number; width: number; color: string } // lines on both sides
}

export interface VLabelLayer {
  kind: 'vlabel'
  cx: number
  cy: number
  text: string
  font: string
  size: number
  weight: number
  color: string
  alpha?: number
  dir: 'up' | 'down'
}

export interface LogoLayer { kind: 'logo'; x: number; y: number; h: number; anchor: Anchor }

export type Layer = PhotoLayer | FillLayer | ShapeLayer | GradientLayer | DotsLayer | LineLayer | TextLayer | LabelLayer | VLabelLayer | LogoLayer | ImageLayer

/** Top-left corner of a w×h box whose `anchor` point sits at (x, y). */
export function anchorBox(x: number, y: number, w: number, h: number, anchor: Anchor): { x: number; y: number } {
  const hx = anchor[1] === 'l' || anchor === 'lc' ? 0 : anchor[1] === 'r' || anchor === 'rc' ? w : w / 2
  const vy = anchor[0] === 't' ? 0 : anchor[0] === 'b' ? h : h / 2
  // 'lc'/'rc' read as horizontal-left/right + vertical centre
  if (anchor === 'lc') return { x, y: y - h / 2 }
  if (anchor === 'rc') return { x: x - w, y: y - h / 2 }
  return { x: x - hx, y: y - vy }
}
