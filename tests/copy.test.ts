import { describe, expect, it } from 'vitest'
import { defaultBrand } from '../shared/brand'
import { cleanText, similarity, titleCase, writeCopy } from '../shared/copy'
import { stripMarks } from '../shared/render/text'

const brand = defaultBrand()
const KUCING_OCR = 'SADAR KAMERA, KUCING OREN\nINI LANGSUNG NYARI SPOT\nDAN AMBIL POSE BIAR HASIL\nFOTONYA ESTETIK.'
const LIFT = 'China Bangun Lift Raksasa Setinggi 288 Meter di Tengah Ngarai, Perjalanan Siswa ke Sekolah Kini Hanya 30 Menit!'

describe('offline copy writer', () => {
  it('cleans OCR capitals and crumbs', () => {
    expect(cleanText(`f ${KUCING_OCR} #kucing 😹`)).toBe('sadar kamera, kucing oren ini langsung nyari spot dan ambil pose biar hasil fotonya estetik.')
  })

  it('title-cases like the neotivee posts', () => {
    expect(titleCase('china bangun lift raksasa setinggi 288 meter di tengah ngarai')).toBe('China Bangun Lift Raksasa Setinggi 288 Meter di Tengah Ngarai')
  })

  for (const [name, source] of [['kucing (OCR)', { ocr: KUCING_OCR }], ['lift (post text)', { text: LIFT }]] as const) {
    it(`writes different but close headlines: ${name}`, () => {
      const a = writeCopy(source, brand, 42)
      const b = writeCopy(source, brand, 42)
      expect(a).toEqual(b) // seeded
      console.log(`\n=== ${name} [${a.category} / ${a.label}]\n${a.headlines.map(h => `  - ${h}`).join('\n')}\n--- caption\n${a.caption}\n${a.hashtags.join(' ')}\n`)
      expect(a.headlines.length).toBeGreaterThanOrEqual(4)
      const base = cleanText(source.ocr ?? source.text ?? '')
      for (const h of a.headlines) {
        expect(stripMarks(h).toLowerCase()).not.toBe(base.toLowerCase())
        expect(similarity(h, base)).toBeLessThan(0.95)
      }
      expect(a.hashtags).toContain('#neotivee')
      expect(a.caption).not.toContain('#')
      const c = writeCopy(source, brand, 7)
      expect(c.headlines.join('|')).not.toBe(a.headlines.join('|'))
    })
  }
})
