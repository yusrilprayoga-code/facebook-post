// The slice of CanvasRenderingContext2D the renderer uses. Both the browser canvas and
// @napi-rs/canvas (server, tests) satisfy it, so one renderer draws the preview, the export and the batch.

export interface TextMetricsLike {
  width: number
  actualBoundingBoxAscent?: number
  actualBoundingBoxDescent?: number
  fontBoundingBoxAscent?: number
  fontBoundingBoxDescent?: number
}

export interface GradientLike {
  addColorStop(offset: number, color: string): void
}

/** Anything drawImage accepts that knows its size (HTMLImageElement, ImageBitmap, @napi-rs Image). */
export interface Drawable {
  width: number
  height: number
}

export interface Ctx2D {
  fillStyle: unknown
  strokeStyle: unknown
  lineWidth: number
  lineCap: string
  font: string
  textAlign: string
  textBaseline: string
  globalAlpha: number
  imageSmoothingEnabled: boolean
  imageSmoothingQuality: string
  shadowColor: string
  shadowBlur: number
  shadowOffsetX: number
  shadowOffsetY: number
  save(): void
  restore(): void
  translate(x: number, y: number): void
  rotate(angle: number): void
  scale(x: number, y: number): void
  beginPath(): void
  closePath(): void
  moveTo(x: number, y: number): void
  lineTo(x: number, y: number): void
  arcTo(x1: number, y1: number, x2: number, y2: number, r: number): void
  arc(x: number, y: number, r: number, start: number, end: number): void
  rect(x: number, y: number, w: number, h: number): void
  clip(): void
  fill(): void
  stroke(): void
  fillRect(x: number, y: number, w: number, h: number): void
  drawImage(img: never, sx: number, sy: number, sw: number, sh: number, dx: number, dy: number, dw: number, dh: number): void
  measureText(text: string): TextMetricsLike
  fillText(text: string, x: number, y: number): void
  createLinearGradient(x0: number, y0: number, x1: number, y1: number): GradientLike
  getTransform?(): { a: number; b: number }
}

/**
 * A shadow in the post's own pixels. The canvas draws shadows in its device pixels (its scale does not reach
 * them), so the blur and the offset are scaled here: the same soft shadow in the preview, in HD and in 4K.
 */
export function setShadow(ctx: Ctx2D, color: string, blur: number, y: number, x = 0) {
  const t = ctx.getTransform?.()
  const k = t ? Math.hypot(t.a, t.b) || 1 : 1
  ctx.shadowColor = color
  ctx.shadowBlur = blur * k
  ctx.shadowOffsetX = x * k
  ctx.shadowOffsetY = y * k
}

/** drawImage with a loosely typed source (each platform has its own image class). */
export function drawImageAny(ctx: Ctx2D, img: Drawable, sx: number, sy: number, sw: number, sh: number, dx: number, dy: number, dw: number, dh: number) {
  ;(ctx.drawImage as (...a: unknown[]) => void).call(ctx, img, sx, sy, sw, sh, dx, dy, dw, dh)
}

export function roundRectPath(ctx: Ctx2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2))
  ctx.beginPath()
  if (rr === 0) {
    ctx.rect(x, y, w, h)
    return
  }
  ctx.moveTo(x + rr, y)
  ctx.lineTo(x + w - rr, y)
  ctx.arcTo(x + w, y, x + w, y + rr, rr)
  ctx.lineTo(x + w, y + h - rr)
  ctx.arcTo(x + w, y + h, x + w - rr, y + h, rr)
  ctx.lineTo(x + rr, y + h)
  ctx.arcTo(x, y + h, x, y + h - rr, rr)
  ctx.lineTo(x, y + rr)
  ctx.arcTo(x, y, x + rr, y, rr)
  ctx.closePath()
}

export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
