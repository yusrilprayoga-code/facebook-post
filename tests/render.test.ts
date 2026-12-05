// Renders every template with the sample pictures into test-output/ (open the PNGs to check the designs)
// and a contact sheet of all of them.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createCanvas, loadImage } from '@napi-rs/canvas'
import { describe, expect, it } from 'vitest'
import { renderPng } from '../server/utils/raster'
import { defaultBrand, defaultTextStyle } from '../shared/brand'
import { writeCopy } from '../shared/copy'
import { mulberry32 } from '../shared/random'
import type { RenderDoc } from '../shared/render/draw'
import { makeKnobs } from '../shared/rotation'
import { TEMPLATES } from '../shared/templates'
import { analyse, fixture as fixtureFile, hasFixture, root, setupFonts } from './helpers'

const out = join(root, 'test-output')
const KUCING_OCR = 'SADAR KAMERA, KUCING OREN INI LANGSUNG NYARI SPOT DAN AMBIL POSE BIAR HASIL FOTONYA ESTETIK.'
const LIFT = 'China Bangun Lift Raksasa Setinggi 288 Meter di Tengah Ngarai, Perjalanan Siswa ke Sekolah Kini Hanya 30 Menit!'

describe('render', () => {
  it('draws every template', async () => {
    setupFonts()
    mkdirSync(out, { recursive: true })
    const brand = defaultBrand()
    // the cat source post is only on the studio laptop; elsewhere the neotivee sample stands in
    const cat = await analyse(hasFixture('contoh-sumber-kucing.png') ? 'contoh-sumber-kucing.png' : 'contoh-neotivee.png')
    const lift = await analyse('contoh-neotivee.png')
    const copy = writeCopy({ ocr: KUCING_OCR }, brand, 42)
    const files: string[] = []

    for (const [i, t] of TEMPLATES.entries()) {
      const knobs = makeKnobs(t.id, [], brand, mulberry32(100 + i))
      knobs.highlight = true
      const doc: RenderDoc = {
        templateId: t.id,
        knobs,
        headline: copy.headlines[i % copy.headlines.length] ?? 'Judul',
        label: copy.label,
        credit: i === 2 ? 'Foto: sumber asli' : '',
        text: defaultTextStyle(brand),
        photo: cat.photo,
      }
      const png = await renderPng(doc, brand, cat.img, null)
      const f = join(out, `${String(i + 1).padStart(2, '0')}-${t.id}.png`)
      writeFileSync(f, png)
      files.push(f)
    }

    // the neotivee sample re-made with klasik, to compare with the original post
    for (const weight of [700, 800, 900]) {
      const doc: RenderDoc = {
        templateId: 'klasik',
        knobs: { accent: '#FF3B30', logo: 'tr', side: 'left', panel: 0.65, tone: 'light', strip: true, highlight: false },
        headline: LIFT,
        label: 'INFO',
        credit: '',
        text: { ...defaultTextStyle(brand), weight },
        photo: lift.photo,
      }
      const f = join(out, `klasik-ulang-${weight}.png`)
      writeFileSync(f, await renderPng(doc, brand, lift.img, null))
      files.push(f)
    }

    // the original neotivee post next to the re-made ones (bottom half: the panel and the text)
    {
      const orig = await loadImage(fixtureFile('contoh-neotivee.png'))
      const w = 420
      const cmp = createCanvas(w * 4 + 50, 330)
      const c = cmp.getContext('2d')
      c.fillStyle = '#2b2b2b'
      c.fillRect(0, 0, cmp.width, cmp.height)
      const crop = (img: { width: number; height: number }, x: number) => {
        const sy = img.height * 0.6
        const sh = img.height * 0.4
        c.drawImage(img as never, 0, sy, img.width, sh, x, 10, w, (sh / img.width) * w)
      }
      crop(orig, 10)
      for (const [k, weight] of [700, 800, 900].entries()) crop(await loadImage(join(out, `klasik-ulang-${weight}.png`)), 20 + (k + 1) * (w + 10) - 10)
      writeFileSync(join(out, '_banding-klasik.png'), cmp.toBuffer('image/png'))
    }

    // contact sheet
    const cw = 360
    const chh = 450
    const cols = 3
    const rows = Math.ceil(files.length / cols)
    const sheet = createCanvas(cols * cw + (cols + 1) * 12, rows * chh + (rows + 1) * 12)
    const sctx = sheet.getContext('2d')
    sctx.fillStyle = '#2b2b2b'
    sctx.fillRect(0, 0, sheet.width, sheet.height)
    for (const [i, f] of files.entries()) {
      const img = await loadImage(f)
      sctx.drawImage(img, 12 + (i % cols) * (cw + 12), 12 + Math.floor(i / cols) * (chh + 12), cw, chh)
    }
    writeFileSync(join(out, '_lembar-kontak.png'), sheet.toBuffer('image/png'))
    expect(files.length).toBe(TEMPLATES.length + 3)
  })
})
