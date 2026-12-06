// Free editing ("Edit bebas"): freezing a template into a post's own layers draws exactly the same picture, the
// text bound to the post still follows it, layers move/resize/turn/fade as the editor asks, new kinds (picture,
// oval, border) draw, and stored designs are cleaned before they are drawn. Sheets go to test-output/design/.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createCanvas } from '@napi-rs/canvas'
import { describe, expect, it } from 'vitest'
import { renderPng } from '../server/utils/raster'
import { applyPatch } from '../server/utils/validate'
import { defaultBrand, defaultTextStyle } from '../shared/brand'
import type { Ctx2D } from '../shared/render/ctx'
import { boundLayer, designLayers, duplicateLayer, freezeDesign, moveLayer, newImage, newShape, newText, normalizeDesign, resizeLayer } from '../shared/render/design'
import type { DesignDoc, DesignLayer } from '../shared/render/design'
import { buildLayers, designImages, layerBox, postLayers } from '../shared/render/draw'
import type { RenderDoc } from '../shared/render/draw'
import { makeKnobs } from '../shared/rotation'
import { mulberry32 } from '../shared/random'
import { TEMPLATES } from '../shared/templates'
import type { PostDoc } from '../shared/types'
import { analyse, root, setupFonts } from './helpers'

const out = join(root, 'test-output', 'design')
const brand = defaultBrand()

function doc(templateId: string, p: Partial<RenderDoc> = {}): RenderDoc {
  const knobs = makeKnobs(templateId, [], brand, mulberry32(7))
  knobs.highlight = true
  return {
    templateId, knobs, headline: 'Pasangan di China Gelar *Pesta Nikah* Bareng 200 Anjing', label: 'unik', credit: 'Foto: sumber asli',
    text: defaultTextStyle(brand), photo: null, ...p,
  }
}

const measure = () => createCanvas(10, 10).getContext('2d') as unknown as Ctx2D

/** How many pixels differ noticeably between two PNGs of the same size. */
async function diffPixels(a: Buffer, b: Buffer): Promise<number> {
  const { loadImage } = await import('@napi-rs/canvas')
  const [ia, ib] = await Promise.all([loadImage(a), loadImage(b)])
  const ca = createCanvas(ia.width, ia.height)
  const cb = createCanvas(ib.width, ib.height)
  ca.getContext('2d').drawImage(ia, 0, 0)
  cb.getContext('2d').drawImage(ib, 0, 0)
  const pa = ca.getContext('2d').getImageData(0, 0, ia.width, ia.height).data
  const pb = cb.getContext('2d').getImageData(0, 0, ib.width, ib.height).data
  let n = 0
  for (let i = 0; i < pa.length; i += 4) {
    if (Math.abs((pa[i] ?? 0) - (pb[i] ?? 0)) + Math.abs((pa[i + 1] ?? 0) - (pb[i + 1] ?? 0)) + Math.abs((pa[i + 2] ?? 0) - (pb[i + 2] ?? 0)) > 30) n++
  }
  return n
}

describe('freezing a template', () => {
  it('marks the text that comes from the post as bound', () => {
    // "pita" shows the category label and the page address as labels of their own
    const d = doc('pita')
    const design = freezeDesign(buildLayers(d, brand), d, brand, 'pita')
    expect(design.base).toBe('pita')
    expect(new Set(design.layers.map(l => l.id)).size).toBe(design.layers.length)
    const byBind = Object.fromEntries(design.layers.filter(l => l.bind).map(l => [l.bind, l.name]))
    expect(byBind).toEqual({ headline: 'Judul', label: 'Label kategori', credit: 'Kredit foto', page: 'Alamat halaman' })
    expect(design.layers.find(l => l.kind === 'photo')?.name).toBe('Foto')
    // "klasik" writes the page address up the side of the headline block: that follows the brand too
    const k = doc('klasik')
    const head = freezeDesign(buildLayers(k, brand), k, brand, 'klasik').layers.find(l => l.bind === 'headline')
    expect(head?.kind === 'text' && head.extras?.vlabel && head.pageExtra).toBe(true)
  })

  it('draws exactly the template picture, for every template', async () => {
    setupFonts()
    const photo = (await analyse('contoh-neotivee.png'))
    for (const t of TEMPLATES) {
      const d = doc(t.id, { photo: photo.photo })
      const frozen = { ...d, design: freezeDesign(buildLayers(d, brand), d, brand, t.id) }
      const [a, b] = await Promise.all([renderPng(d, brand, photo.img, null, 360), renderPng(frozen, brand, photo.img, null, 360)])
      expect(await diffPixels(a, b), t.id).toBe(0)
    }
  }, 60_000)

  it('keeps following the post: a new headline, label or page address shows in the frozen picture', () => {
    const d = doc('siaran')
    const design = freezeDesign(buildLayers(d, brand), d, brand, 'siaran')
    const later = { ...d, headline: 'Judul Baru *Hasil Terjemahan*', label: 'kisah', credit: '' }
    const layers = designLayers(design, later, { ...brand, pageUrl: 'facebook.com/halamanbaru' })
    const texts = layers.flatMap(l => ('text' in l ? [l.text] : []))
    expect(texts).toContain('Judul Baru *Hasil Terjemahan*')
    expect(texts).toContain('KISAH')
    expect(texts.some(t => /HALAMANBARU|halamanbaru/.test(t))).toBe(true)
    expect(texts).not.toContain(d.headline)
  })
})

describe('changing layers', () => {
  const text: DesignLayer = { ...newText('Montserrat', '#FFFFFF', { x: 540, y: 675 }), id: 'a1' }

  it('moves every kind of layer', () => {
    const moved = moveLayer(text, 10, -20)
    expect(moved.kind === 'text' && moved.rect).toMatchObject({ x: 230, y: 575 })
    const line = moveLayer({ kind: 'line', x1: 0, y1: 0, x2: 100, y2: 0, width: 4, color: '#000', id: 'l', name: 'Garis' }, 5, 5)
    expect(line).toMatchObject({ x1: 5, y1: 5, x2: 105, y2: 5 })
    const label = moveLayer({ kind: 'label', x: 10, y: 10, anchor: 'tl', text: 'A', font: 'Montserrat', size: 20, weight: 700, color: '#000', id: 'b', name: 'L' }, 3, 4)
    expect(label).toMatchObject({ x: 13, y: 14 })
    const shape = moveLayer({ kind: 'shape', points: [[0, 0], [10, 0], [0, 10]], color: '#000', id: 's', name: 'S' }, 1, 2)
    expect(shape.kind === 'shape' && shape.points).toEqual([[1, 2], [11, 2], [1, 12]])
  })

  it('changes layers held in a reactive proxy, as the editor holds them', () => {
    // structuredClone refuses proxies (DataCloneError): the editor's drags failed silently with it
    const reactive = new Proxy(text, {})
    expect(() => structuredClone(reactive)).toThrow()
    expect(moveLayer(reactive, 5, 5).kind === 'text' && moveLayer(reactive, 5, 5).rect.x).toBe(225)
    const r = resizeLayer(new Proxy(text, {}), { x: 220, y: 595, w: 640, h: 160 }, { x: 220, y: 595, w: 320, h: 160 })
    expect(r.kind === 'text' && r.rect.w).toBe(320)
    expect(duplicateLayer(new Proxy(text, {})).id).not.toBe(text.id)
  })

  it('resizes boxes, and grows letters only when a corner is dragged', () => {
    const from = { x: 220, y: 595, w: 640, h: 160 }
    const wider = resizeLayer(text, from, { x: 220, y: 595, w: 800, h: 160 })
    expect(wider.kind === 'text' && [wider.rect.w, wider.style.maxSize]).toEqual([800, 64])
    const bigger = resizeLayer(text, from, { x: 220, y: 595, w: 960, h: 240 }, 1.5)
    expect(bigger.kind === 'text' && [bigger.rect.w, bigger.rect.h, bigger.style.maxSize]).toEqual([960, 240, 96])
    const label = resizeLayer({ kind: 'label', x: 100, y: 100, anchor: 'tl', text: 'A', font: 'Montserrat', size: 20, weight: 700, color: '#000', padX: 10, id: 'b', name: 'L' }, { x: 100, y: 100, w: 50, h: 24 }, { x: 100, y: 100, w: 100, h: 48 }, 2)
    expect(label).toMatchObject({ size: 40, padX: 20, x: 100, y: 100 })
  })

  it('copies a bound text as plain words, a little to the side', () => {
    const d = doc('klasik')
    const head = freezeDesign(buildLayers(d, brand), d, brand, 'klasik').layers.find(l => l.bind === 'headline') as DesignLayer
    const copy = duplicateLayer(head, 'Kata yang tampil')
    expect(copy.id).not.toBe(head.id)
    expect(copy.bind).toBeUndefined()
    expect(copy.kind === 'text' && copy.text).toBe('Kata yang tampil')
    expect(copy.kind === 'text' && head.kind === 'text' && copy.rect.x - head.rect.x).toBe(24)
  })

  it('measures boxes for labels, side text, the logo and lines', () => {
    const ctx = measure()
    const assets = { photo: null, logo: null }
    const lbl = layerBox(ctx, { kind: 'label', x: 100, y: 200, anchor: 'bl', text: 'facebook.com/neotivee', font: 'Montserrat', size: 22, weight: 600, color: '#000' }, brand, assets)
    expect(lbl.y + lbl.h).toBeCloseTo(200)
    expect(lbl.w).toBeGreaterThan(150)
    const v = layerBox(ctx, { kind: 'vlabel', cx: 30, cy: 500, text: 'facebook.com/neotivee', font: 'Montserrat', size: 22, weight: 600, color: '#000', dir: 'up' }, brand, assets)
    expect(v.h).toBeGreaterThan(v.w)
    expect(v.y + v.h / 2).toBeCloseTo(500)
    const logo = layerBox(ctx, { kind: 'logo', x: 986, y: 60, h: 64, anchor: 'tr' }, brand, assets)
    expect(logo.x + logo.w).toBeCloseTo(986)
    const line = layerBox(ctx, { kind: 'line', x1: 100, y1: 300, x2: 500, y2: 300, width: 2, color: '#000' }, brand, assets)
    expect(line).toEqual({ x: 100, y: 294, w: 400, h: 12 })
  })
})

describe('drawing what free editing adds', () => {
  it('draws a picture in a round frame with a ring, an oval, a turned box and a faded text', async () => {
    setupFonts()
    mkdirSync(out, { recursive: true })
    const photo = await analyse('contoh-neotivee.png')
    const d = doc('klasik', { photo: photo.photo })
    const base = freezeDesign(buildLayers(d, brand), d, brand, 'klasik')
    const pic = { ...newImage('pic-1.png', 600, 600, { x: 860, y: 260 }, 300), radius: 150, border: { width: 10, color: '#FFFFFF' } } as DesignLayer
    const oval: DesignLayer = { ...newShape('lingkaran', '#00B37A', { x: 180, y: 180 }), stroke: { width: 8, color: '#FFFFFF' } } as DesignLayer
    const box: DesignLayer = { ...newShape('kotak', '#FFD400', { x: 540, y: 120 }), rot: 15 }
    const faded: DesignLayer = { ...newText('Montserrat', '#FFFFFF', { x: 540, y: 520 }, 'Teks *baru* di atas foto'), opacity: 0.6 }
    const design: DesignDoc = { ...base, layers: [...base.layers, pic, oval, box, faded] }
    expect(designImages({ design })).toEqual(['pic-1.png'])
    const plain = await renderPng(d, brand, photo.img, null, 540)
    const edited = await renderPng({ ...d, design }, brand, photo.img, null, 540, { 'pic-1.png': photo.img })
    writeFileSync(join(out, 'edit-bebas.png'), edited)
    expect(await diffPixels(plain, edited)).toBeGreaterThan(20_000)
    // a picture that is gone draws its placeholder instead of failing
    const missing = await renderPng({ ...d, design }, brand, photo.img, null, 270, {})
    expect(missing.length).toBeGreaterThan(1000)
  }, 60_000)

  it('leaves hidden layers out, and the photo frames follow the design', () => {
    const d = doc('klasik')
    const design = freezeDesign(buildLayers(d, brand), d, brand, 'klasik')
    const hidden = { ...design, layers: design.layers.map(l => (l.kind === 'photo' ? { ...l, hidden: true } : l)) }
    expect(postLayers({ ...d, design: hidden }, brand).some(l => l.kind === 'photo')).toBe(false)
    expect(postLayers({ ...d, design }, brand).filter(l => l.kind === 'photo')).toHaveLength(1)
  })
})

describe('keeping stored designs sane', () => {
  it('drops what is not a layer and keeps numbers, colours and names in range', () => {
    const d = normalizeDesign({
      v: 1, base: 'klasik',
      layers: [
        { kind: 'fill', rect: { x: 0, y: 0, w: 100, h: 50 }, color: 'url(javascript:alert(1))', id: 'ok1', name: 'Kotak', rot: 999, opacity: 7 },
        { kind: 'script', id: 'x' },
        { kind: 'image', rect: { x: 0, y: 0, w: 10, h: 10 }, src: '../../etc/passwd', id: 'bad' },
        { kind: 'image', rect: { x: 0, y: 0, w: 10, h: 10 }, src: 'mx1a2b-3c4d.png', id: 'img', zoom: 99 },
        { kind: 'text', rect: { x: 1, y: 2, w: 3, h: 4 }, text: 'x'.repeat(5000), style: { font: 'Comic Sans', maxSize: 9999, minSize: -4 }, id: 'ok1', bind: 'whatever' },
        { kind: 'fill', rect: { x: 0, y: 0, w: 0, h: 50 }, color: '#fff', id: 'flat' },
        { kind: 'line', x1: 'a', y1: 0, x2: 50, y2: 0, width: 1e9, color: 'rgba(0,0,0,0.5)', id: 'ln' },
      ],
    })!
    expect(d.layers.map(l => l.kind)).toEqual(['fill', 'image', 'text', 'line'])
    const [fill, img, text, line] = d.layers as [DesignLayer, DesignLayer, DesignLayer, DesignLayer]
    expect(fill.kind === 'fill' && fill.color).toBe('#FFFFFF')
    expect([fill.rot, fill.opacity]).toEqual([360, 1])
    expect(img.kind === 'image' && img.zoom).toBe(8)
    expect(text.id).not.toBe('ok1') // the same id twice is made unique
    expect(text.kind === 'text' && [text.text.length, text.style.font, text.style.maxSize, text.style.minSize]).toEqual([2000, 'Montserrat', 400, 6])
    expect(text.bind).toBeUndefined()
    expect(line.kind === 'line' && [line.x1, line.width, line.color]).toEqual([0, 200, 'rgba(0,0,0,0.5)'])
    expect(normalizeDesign(null)).toBeNull()
    expect(normalizeDesign({ layers: 'x' })).toBeNull()
    expect(normalizeDesign({ layers: Array.from({ length: 200 }, (_, i) => ({ kind: 'fill', rect: { x: 0, y: 0, w: 5, h: 5 }, color: '#000', id: `f${i}` })) })!.layers).toHaveLength(80)
  })

  it('saves through the editor\'s patch: cleaned, or null for the template again', () => {
    const post = { ...doc('klasik'), id: 'p1', design: null } as unknown as PostDoc
    const withDesign = applyPatch(post, { design: { layers: [{ kind: 'fill', rect: { x: 0, y: 0, w: 10, h: 10 }, color: '#123456', id: 'a' }, { kind: 'nope' }] } })
    expect(withDesign.design?.layers).toHaveLength(1)
    expect(applyPatch(withDesign, { design: null }).design).toBeNull()
    expect(applyPatch(withDesign, { headline: 'x' }).design?.layers).toHaveLength(1) // other edits keep it
  })

  it('reads the bound words for a layer', () => {
    const l = boundLayer({ kind: 'label', x: 0, y: 0, anchor: 'tl', text: 'LAMA', font: 'Montserrat', size: 20, weight: 700, color: '#000', id: 'k', name: 'Label', bind: 'label', upper: true }, { headline: '', label: 'kisah', credit: '' }, brand)
    expect(l.kind === 'label' && l.text).toBe('KISAH')
  })
})
