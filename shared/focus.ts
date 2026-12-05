// Where is the subject? A light saliency estimate (edges + colour + skin/fur tones) on a coarse grid,
// so crops keep the cat's face, the building, the person... instead of blindly taking the centre.
import type { PixelData, Rect } from './types'

export function estimateFocus(p: PixelData, region: Rect): { x: number; y: number } {
  const G = 24
  const cw = region.w / G
  const ch = region.h / G
  if (cw < 1 || ch < 1) return { x: 0.5, y: 0.45 }
  const score = new Float64Array(G * G)
  const lum = (o: number) => 0.299 * (p.data[o] ?? 0) + 0.587 * (p.data[o + 1] ?? 0) + 0.114 * (p.data[o + 2] ?? 0)
  const step = Math.max(1, Math.floor(Math.min(cw, ch) / 4))

  for (let gy = 0; gy < G; gy++) {
    for (let gx = 0; gx < G; gx++) {
      let edge = 0
      let sat = 0
      let skin = 0
      let n = 0
      const x0 = Math.floor(region.x + gx * cw)
      const y0 = Math.floor(region.y + gy * ch)
      for (let y = y0; y < y0 + ch - 1 && y < p.height - 1; y += step) {
        for (let x = x0; x < x0 + cw - 1 && x < p.width - 1; x += step) {
          const o = (y * p.width + x) * 4
          const l = lum(o)
          edge += Math.abs(l - lum(o + 4)) + Math.abs(l - lum(o + p.width * 4))
          const r = p.data[o] ?? 0
          const g = p.data[o + 1] ?? 0
          const b = p.data[o + 2] ?? 0
          const mx = Math.max(r, g, b)
          const mn = Math.min(r, g, b)
          sat += mx ? (mx - mn) / mx : 0
          if (r > 95 && g > 40 && b > 20 && mx - mn > 15 && Math.abs(r - g) > 15 && r > g && r > b) skin++
          n++
        }
      }
      if (n) score[gy * G + gx] = (edge / n) / 40 + (sat / n) * 0.35 + (skin / n) * 0.8
    }
  }

  // light blur so one noisy cell does not win
  const blur = new Float64Array(G * G)
  for (let y = 0; y < G; y++) {
    for (let x = 0; x < G; x++) {
      let s = 0
      let c = 0
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx
          const yy = y + dy
          if (xx >= 0 && yy >= 0 && xx < G && yy < G) {
            s += score[yy * G + xx] ?? 0
            c++
          }
        }
      }
      blur[y * G + x] = s / c
    }
  }

  const sorted = Array.from(blur).sort((a, b) => a - b)
  const cut = sorted[Math.floor(sorted.length * 0.72)] ?? 0
  let sx = 0
  let sy = 0
  let sw = 0
  for (let y = 0; y < G; y++) {
    for (let x = 0; x < G; x++) {
      const v = (blur[y * G + x] ?? 0) - cut
      if (v > 0) {
        sx += ((x + 0.5) / G) * v
        sy += ((y + 0.5) / G) * v
        sw += v
      }
    }
  }
  if (!sw) return { x: 0.5, y: 0.45 }
  const cx = sx / sw
  const cy = sy / sw
  // pull a little toward the centre (and slightly up, where faces usually are)
  const fx = cx * 0.75 + 0.5 * 0.25
  const fy = cy * 0.75 + 0.45 * 0.25
  return { x: Math.min(0.8, Math.max(0.2, fx)), y: Math.min(0.8, Math.max(0.2, fy)) }
}
