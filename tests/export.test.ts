// The export sizes: HD (the post's own 1080×1350) and 4K (3072×3840), each drawn at its size, so the 4K file is
// the HD post with more detail (not an enlarged copy) and its shadows are as soft as in HD.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createCanvas, loadImage } from '@napi-rs/canvas'
import { describe, expect, it } from 'vitest'
import { renderPng } from '../server/utils/raster'
import { defaultBrand, defaultTextStyle, normalizeBrand } from '../shared/brand'
import { setShadow } from '../shared/render/ctx'
import type { Ctx2D } from '../shared/render/ctx'
import type { RenderDoc } from '../shared/render/draw'
import { exportDims, exportFiles, exportSuffix, exportWidth } from '../shared/render/export'
import { getTemplate } from '../shared/templates'
import { analyse, root, setupFonts } from './helpers'

const SIZE = { w: 1080, h: 1350 }

describe('export sizes', () => {
  it('HD is the post\'s own size, 4K has 3840 pixels on the long side', () => {
    expect(exportWidth('hd', SIZE)).toBe(1080)
    expect(exportWidth('4k', SIZE)).toBe(3072)
    expect(exportDims('hd', SIZE)).toBe('1080×1350')
    expect(exportDims('4k', SIZE)).toBe('3072×3840')
    expect(exportFiles('both')).toEqual(['4k', 'hd'])
    expect(exportFiles('4k')).toEqual(['4k'])
    expect(exportSuffix('4k')).toBe('-4k')
    expect(exportSuffix('hd')).toBe('')
    expect(normalizeBrand({}).exportSize).toBe('both')
    expect(normalizeBrand({ exportSize: '8k' as never }).exportSize).toBe('both')
    expect(normalizeBrand({ exportSize: 'hd' }).exportSize).toBe('hd')
  })

  it('scales a shadow with the canvas (the canvas itself does not)', () => {
    const ctx = { shadowColor: '', shadowBlur: 0, shadowOffsetX: 0, shadowOffsetY: 0, getTransform: () => ({ a: 3072 / 1080, b: 0 }) } as unknown as Ctx2D
    setShadow(ctx, 'rgba(0,0,0,0.5)', 10, 4)
    expect(ctx.shadowBlur).toBeCloseTo(28.44, 1)
    expect(ctx.shadowOffsetY).toBeCloseTo(11.38, 1)
    // turned or mirrored: the same scale
    const turned = { getTransform: () => ({ a: 0, b: -2 }) } as unknown as Ctx2D
    setShadow(turned, '#000', 5, 1)
    expect(turned.shadowBlur).toBe(10)
    // a context without getTransform (a test stand-in): as given
    const plain = {} as Ctx2D
    setShadow(plain, '#000', 5, 1)
    expect(plain.shadowBlur).toBe(5)
  })

  it('draws the 4K file as the HD post with more detail, shadows and all', async () => {
    setupFonts()
    const brand = defaultBrand()
    const pic = await analyse('contoh-neotivee.png')
    const doc: RenderDoc = {
      templateId: 'klasik',
      knobs: { accent: '#FF3B30', logo: 'tr', side: 'left', panel: 0.65, tone: 'light', strip: true, highlight: true },
      headline: 'Lift Raksasa Setinggi *288 Meter* di Tengah Ngarai',
      label: 'INFO',
      credit: '',
      // a strong shadow under the letters, to see that it scales too
      text: { ...defaultTextStyle(brand), shadow: { color: 'rgba(0,0,0,0.85)', blur: 18, y: 6 } },
      photo: pic.photo,
    }
    const t = getTemplate(doc.templateId).size
    const hd = await renderPng(doc, brand, pic.img, null, exportWidth('hd', t))
    const uhd = await renderPng(doc, brand, pic.img, null, exportWidth('4k', t))
    const a = await loadImage(hd)
    const b = await loadImage(uhd)
    expect([a.width, a.height]).toEqual([1080, 1350])
    expect([b.width, b.height]).toEqual([3072, 3840])
    mkdirSync(join(root, 'test-output'), { recursive: true })
    writeFileSync(join(root, 'test-output', 'ekspor-4k.png'), uhd)

    // the 4K file brought down to HD looks like the HD file: same layout, same shadow
    const c = createCanvas(1080, 1350)
    const ctx = c.getContext('2d')
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(b, 0, 0, 1080, 1350)
    const down = ctx.getImageData(0, 0, 1080, 1350).data
    const c2 = createCanvas(1080, 1350)
    const ctx2 = c2.getContext('2d')
    ctx2.drawImage(a, 0, 0)
    const ref = ctx2.getImageData(0, 0, 1080, 1350).data
    let diff = 0
    for (let i = 0; i < ref.length; i += 4) diff += Math.abs((ref[i] ?? 0) - (down[i] ?? 0)) + Math.abs((ref[i + 1] ?? 0) - (down[i + 1] ?? 0)) + Math.abs((ref[i + 2] ?? 0) - (down[i + 2] ?? 0))
    const mean = diff / ((ref.length / 4) * 3)
    expect(mean).toBeLessThan(4)

    // and it is not an enlarged copy: it holds detail the HD file has no room for
    const big = createCanvas(3072, 3840)
    const bctx = big.getContext('2d')
    bctx.imageSmoothingQuality = 'high'
    bctx.drawImage(a, 0, 0, 3072, 3840)
    const up = bctx.getImageData(0, 0, 3072, 3840).data
    const c3 = createCanvas(3072, 3840)
    const ctx3 = c3.getContext('2d')
    ctx3.drawImage(b, 0, 0)
    const native = ctx3.getImageData(0, 0, 3072, 3840).data
    // sharpness: the energy of the steps between neighbours (squared, so a crisp edge counts more than the same
    // edge smeared over a few pixels by enlarging), larger in the native 4K file
    const edge = (px: Uint8ClampedArray, w: number) => {
      let s = 0
      for (let y = 0; y < 3840; y += 7) {
        for (let x = 1; x < w; x += 3) {
          const d = (px[(y * w + x) * 4] ?? 0) - (px[(y * w + x - 1) * 4] ?? 0)
          s += d * d
        }
      }
      return s
    }
    expect(edge(native, 3072)).toBeGreaterThan(edge(up, 3072) * 1.3)
  }, 60_000)
})
