import { describe, expect, it } from 'vitest'
import { cleanTitle, readMeta } from '../server/utils/source'
import { exportBaseName } from '../shared/files'
import { fitKnobs } from '../shared/rotation'
import { TEMPLATES } from '../shared/templates'

describe('link reader', () => {
  it('reads og tags and decodes entities', () => {
    const html = `<html><head>
      <meta property="og:title" content="Kucing Oren &amp; Kamera">
      <meta property="og:image" content="https://scontent.xx.fbcdn.net/v/t39/abc.jpg?x=1&amp;y=2">
      <meta content="https://example.com/b.jpg" property="og:image:secure_url">
      <meta name='description' content='Teks &quot;deskripsi&quot; &#128049;'>
    </head></html>`
    const { meta, images } = readMeta(html)
    expect(meta['og:title']).toBe('Kucing Oren & Kamera')
    expect(images).toEqual(['https://scontent.xx.fbcdn.net/v/t39/abc.jpg?x=1&y=2', 'https://example.com/b.jpg'])
    expect(meta.description).toBe('Teks "deskripsi" 🐱')
  })

  it('drops the site name from page titles, nothing else', () => {
    expect(cleanTitle('Lift Raksasa Dibangun di Ngarai - Kompas.com', ['Kompas.com', 'www.kompas.com'])).toBe('Lift Raksasa Dibangun di Ngarai')
    expect(cleanTitle('Kucing - Wikipedia bahasa Indonesia, ensiklopedia bebas', [undefined, 'id.wikipedia.org'])).toBe('Kucing')
    expect(cleanTitle('Viral! Kucing Oren Pasang Pose | detikNews', ['detikNews', 'news.detik.com'])).toBe('Viral! Kucing Oren Pasang Pose')
    expect(cleanTitle('Timnas U-23 - Laga Penentuan Malam Ini', ['Bola', 'www.bola.net'])).toBe('Timnas U-23 - Laga Penentuan Malam Ini')
    expect(cleanTitle('Berita Satu Bagian', ['Situs', 'situs.co.id'])).toBe('Berita Satu Bagian')
  })
})

describe('export names and template switching', () => {
  it('names files after the page and the headline', () => {
    expect(exportBaseName('neotivee', 'Kucing Oren *Pasang* Pose', 'abc123')).toBe('neotivee-kucing-oren-pasang-pose-abc123')
    // longer than 48 characters: cut at the last whole word
    expect(exportBaseName('neotivee', 'Sadar Kamera, *Kucing Oren* Ini Langsung Pasang Pose', 'abc123')).toBe('neotivee-sadar-kamera-kucing-oren-ini-langsung-pasang-abc123')
    const long = exportBaseName('neotivee', 'China Bangun Lift Raksasa Setinggi 288 Meter di Tengah Ngarai Perjalanan Siswa', 'x1')
    expect(long).toBe('neotivee-china-bangun-lift-raksasa-setinggi-288-meter-di-x1')
    expect(exportBaseName('neotivee', '', 'x2')).toBe('neotivee-post-x2')
  })

  it('keeps knobs a template supports and replaces the rest', () => {
    const knobs = { accent: '#1E6BFF', logo: 'tl' as const, side: 'right' as const, panel: 0.3, tone: 'dark' as const, strip: true, highlight: false }
    for (const t of TEMPLATES) {
      const k = fitKnobs(t.id, knobs, 5)
      expect(k.accent).toBe('#1E6BFF')
      expect(k.panel).toBe(0.3)
      expect(t.space.tone).toContain(k.tone)
      expect(t.space.logo).toContain(k.logo)
      expect(t.space.side).toContain(k.side)
      expect(t.space.strip).toContain(k.strip)
      expect(t.space.highlight).toContain(k.highlight)
    }
  })
})
