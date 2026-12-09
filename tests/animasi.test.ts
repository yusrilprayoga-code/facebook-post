// The animated videos (menu Video → Video animasi): the brief, the prompt, and the round trip through the production
// queue that Ruang Produksi and the secret-animation pipeline share. hasil-render and data/ are temporary folders.
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { animPage, animPrompt, animStage, clockText, defaultAnimOptions, defaultBrief, defaultProduct, fileRole, leftText, logText, nextAnimId, normalizeAnimOptions, progressLeft, SOLO_ID, transcriptText, wslPath } from '../shared/animasi'
import type { AnimView } from '../shared/animasi'
import { defaultBrand } from '../shared/brand'
import type { PostDoc } from '../shared/types'
import type { VideoScene } from '../shared/video/types'

const scene = (kind: VideoScene['kind'], text: string, big = ''): VideoScene => ({ kind, text, big, vo: '', seconds: 0 })

const post = {
  id: 'abc123def',
  headline: 'Lift Raksasa Setinggi *288 Meter* di Tengah Ngarai',
  caption: 'Lift ini menempel di tebing ngarai Zhangjiajie. 🤯\nNaiknya cuma 88 detik!\n😮😮\n#neotivee #faktaunik #china',
  hashtags: ['neotivee', 'faktaunik'],
  source: { kind: 'link', url: 'https://example.com/lift', site: 'example.com', author: 'Halaman Lain', text: 'Bailong Elevator is 326 m tall…' },
  credit: '',
} as unknown as PostDoc

describe('the brief', () => {
  it('takes the fact video\'s scenes: facts, numbers, list items, without the title card and the closing', () => {
    const brief = defaultBrief(post, {
      scenes: [
        scene('judul', 'Lift Raksasa *288 Meter*'),
        scene('fakta', 'Menempel di tebing ngarai Zhangjiajie'),
        scene('angka', 'waktu naik dari bawah ke atas', '88 detik'),
        scene('daftar', 'Kaca tembus pandang\nBisa 50 orang\n*Tiga* kabin'),
        scene('tutup', 'Berani naik?'),
      ],
    })
    expect(brief.split('\n')).toEqual([
      '• Lift Raksasa Setinggi 288 Meter di Tengah Ngarai',
      '• Menempel di tebing ngarai Zhangjiajie',
      '• 88 detik: waktu naik dari bawah ke atas',
      '- Kaca tembus pandang',
      '- Bisa 50 orang',
      '- Tiga kabin',
    ])
  })

  it('without a fact video: the headline and the caption\'s sentences, no hashtags or emoji-only lines', () => {
    expect(defaultBrief(post, null).split('\n')).toEqual([
      '• Lift Raksasa Setinggi 288 Meter di Tengah Ngarai',
      '• Lift ini menempel di tebing ngarai Zhangjiajie. 🤯',
      '• Naiknya cuma 88 detik!',
    ])
  })

  it('cleans the choices sent by the page', () => {
    const o = normalizeAnimOptions({ style: 'wayang' as never, aspect: '16:9' as never, seconds: 500, voice: 'vo', lang: 'en', subtitles: 'ya' as never, brief: '  satu\r\ndua  ' })
    expect(o).toEqual({ ...defaultAnimOptions(), seconds: 90, voice: 'vo', lang: 'en', brief: 'satu\ndua' })
    expect(normalizeAnimOptions(null)).toEqual(defaultAnimOptions())
    const ad = normalizeAnimOptions({ kind: 'iklan', voice: 'upload', style: 'tokoh', product: { name: '  Sisir   bulu ', points: 'a\r\nb', audience: 'x', avoid: 'y' }, transcript: ' [0:00.0] hai ' })
    expect([ad.kind, ad.voice, ad.style, ad.product.name, ad.product.points, ad.transcript]).toEqual(['iklan', 'upload', 'tokoh', 'Sisir bulu', 'a\nb', '[0:00.0] hai'])
    expect(normalizeAnimOptions({ kind: 'promo' as never, product: 'x' as never }).product).toEqual(defaultAnimOptions().product)
  })

  it('starts an ad from the product the post\'s cart video chose', () => {
    const idea = { product: 'Sisir bulu kucing', keywords: [], bridge: 'Bulu rontok nempel di sisir', why: 'Kucing jadi nggak gampang muntah bola bulu', audience: 'pemilik kucing', caution: 'jangan bilang bebas rontok selamanya' }
    expect(defaultProduct({ ideas: [idea], chosen: 0, product: { name: 'Sisir kucing 2 sisi' } })).toEqual({
      name: 'Sisir kucing 2 sisi',
      points: 'Bulu rontok nempel di sisir\nKucing jadi nggak gampang muntah bola bulu',
      audience: 'pemilik kucing',
      avoid: 'jangan bilang bebas rontok selamanya',
    })
    expect(defaultProduct({ ideas: [idea], chosen: -1, product: { name: '' } }).name).toBe('')
    expect(defaultProduct(null).name).toBe('')
  })

  it('writes a transcript as lines with their times', () => {
    expect(clockText(3.24)).toBe('0:03.2')
    expect(clockText(75)).toBe('1:15.0')
    expect(transcriptText([{ start: 0.2, text: 'Kamu  sering susah tidur?' }, { start: 3.25, text: ' ' }, { start: 61.5, text: 'Coba ini.' }])).toBe('[0:00.2] Kamu sering susah tidur?\n[1:01.5] Coba ini.')
  })
})

describe('ids, paths, files, stages', () => {
  it('takes the next free explainer id, past folders and queued requests', () => {
    expect(nextAnimId([])).toBe('E01')
    expect(nextAnimId(['E01', 'F03', 'S01', '_antrian', 'E02.json', 'studi-yt-x.json'])).toBe('E03')
    expect(nextAnimId(['E01', 'E03'])).toBe('E02')
  })

  it('turns a Windows path into the one WSL sees', () => {
    expect(wslPath('E:\\facebook-project\\hasil-render')).toBe('/mnt/e/facebook-project/hasil-render')
    expect(wslPath('/home/x/y')).toBe('/home/x/y')
  })

  it('knows the files the pipeline leaves', () => {
    expect(fileRole('E02', 'E02-lift-VO.mp4')).toBe('vo')
    expect(fileRole('E02', 'E02-lift-tanpa-VO.mp4')).toBe('tanpa')
    expect(fileRole('E02', 'E02-lift.mp4')).toBe('video')
    expect(fileRole('E02', 'E02-lift.cover.jpg')).toBe('cover')
    expect(fileRole('E02', 'E02-lift.srt')).toBe('srt')
    expect(fileRole('E02', 'captions-E02.md')).toBe('captions')
    expect(fileRole('E02', 'catatan-E02.md')).toBe('catatan')
    expect(fileRole('E02', 'notes.txt')).toBe('other')
  })

  it('reads the stage from the queue and the steps', () => {
    const steps = (states: Record<string, AnimView['steps'][number]['state']>) => ['naskah', 'suara', 'salin'].map(key => ({ key, label: key, state: states[key] ?? 'todo', seconds: null, result: null }))
    const q = (state: 'menunggu' | 'diterima' | 'selesai' | 'gagal') => ({ state, acceptedAt: null, finishedAt: null })
    expect(animStage(q('menunggu'), steps({}), false)).toBe('antre')
    expect(animStage(q('diterima'), steps({ naskah: 'running' }), false)).toBe('dikerjakan')
    expect(animStage(null, steps({ naskah: 'done', suara: 'running' }), false)).toBe('dikerjakan')
    expect(animStage(q('selesai'), steps({ salin: 'done' }), true)).toBe('siap')
    expect(animStage(q('diterima'), steps({ suara: 'failed' }), false)).toBe('gagal')
    expect(animStage(null, steps({}), false)).toBe('hilang')
  })

  it('estimates the time left from the pace so far, and only once there is enough to go on', () => {
    const p = { done: 868, total: 2004, since: '2026-12-06T21:58:48+07:00', at: '2026-12-06T22:24:38+07:00' }
    // 1550 s for 868 frames -> 1136 frames more at the same pace
    expect(progressLeft(p)).toBe(Math.round((1136 * 1550) / 868))
    expect(progressLeft({ ...p, at: '2026-12-06T21:58:58+07:00' })).toBeNull() // 10 s in: too soon
    expect(progressLeft({ ...p, done: 0 })).toBeNull()
    expect(progressLeft({ ...p, done: 2004 })).toBeNull()
    expect(progressLeft({ ...p, since: null })).toBeNull()
    expect(leftText(30)).toBe('kurang dari 1 mnt')
    expect(leftText(2028)).toBe('± 34 mnt')
    expect(leftText(3900)).toBe('± 1 jam 5 mnt')
  })

  it('words a history line with its step', () => {
    expect(logText({ t: '', step: 'render', event: 'start', text: null })).toBe('Render dimulai')
    expect(logText({ t: '', step: 'naskah', event: 'done', text: '137 kata' })).toBe('Naskah selesai: 137 kata')
    expect(logText({ t: '', step: 'render', event: 'fix', text: 'frame 130 ke atas dirender ulang' })).toBe('Render diperbaiki: frame 130 ke atas dirender ulang')
    expect(logText({ t: '', step: null, event: 'note', text: 'Permintaan diterima' })).toBe('Permintaan diterima')
    expect(logText({ t: '', step: 'cek', event: 'failed', text: null })).toBe('Cek gagal')
  })
})

describe('the prompt', () => {
  const base = {
    id: 'E02',
    title: 'Lift Raksasa Setinggi 288 Meter',
    post,
    pageName: 'neotivee',
    palette: ['#FFC800', '#FF3B30'],
    hasilDir: 'E:\\facebook-project\\hasil-render',
    photo: 'E:\\facebook-project\\photo-post\\data\\media\\abc.jpg',
  }

  it('carries the brief, the choices, the sources, the progress commands and the rules of a fact page', () => {
    const p = animPrompt({ ...base, options: { ...defaultAnimOptions(), brief: '• Lift 288 meter\n• Naik 88 detik', note: 'Bandingkan dengan Monas' } })
    expect(p.startsWith('VIDEO: E02 "Lift Raksasa Setinggi 288 Meter"')).toBe(true)
    expect(p).toContain('• Lift 288 meter\n• Naik 88 detik')
    expect(p).toContain('Motion graphics 3D')
    expect(p).toContain('9:16, 1080×1920')
    expect(p).toContain('Durasi target: 30 detik')
    expect(p).toContain('E02-<slug>-VO.mp4 dan E02-<slug>-tanpa-VO.mp4')
    expect(p).toContain('#FFC800, #FF3B30')
    expect(p).toContain('Bandingkan dengan Monas')
    expect(p).toContain('https://example.com/lift')
    expect(p).toContain('/mnt/e/facebook-project/photo-post/data/media/abc.jpg')
    expect(p).toContain('status.py /mnt/e/facebook-project/hasil-render E02 start naskah --title "Lift Raksasa Setinggi 288 Meter"')
    expect(p).toContain('frames_progress.py /mnt/e/facebook-project/hasil-render E02 <folder frame> <jumlah frame>')
    expect(p).toContain('renders/edu-piksel')
    expect(p).toMatch(/Fakta harus benar/)
    expect(p).toMatch(/Tanpa keranjang kuning/)
    expect(p).toMatch(/jangan tampilkan foto itu/)
    expect(p).toContain('captions-E02.md')
    expect(p).toContain('#neotivee #faktaunik')
    expect(p).not.toContain('<ID>')
  })

  it('follows the choices: one file, English, subtitles, free colours; a sky event brings its own sources', () => {
    const p = animPrompt({
      ...base,
      photo: null,
      options: { ...defaultAnimOptions(), style: 'diorama', aspect: '1:1', seconds: 45, voice: 'tanpa', lang: 'en', subtitles: true, palette: 'bebas', brief: '• Hujan meteor' },
      moment: { about: 'Geminid, 13–14 Desember 2026.', facts: 'Puncak 13–14 Des, hingga 120 meteor per jam.', sources: [{ label: 'NASA', url: 'https://science.nasa.gov/geminids' }] },
    })
    expect(p).toContain('Diorama 3D')
    expect(p).toContain('1:1, 1080×1080')
    expect(p).toContain('E02-<slug>.mp4,')
    expect(p).toContain('tanpa VO (musik dan efek suara saja)')
    expect(p).toContain('bahasa Inggris')
    expect(p).toContain('Subtitle di gambar: ya')
    expect(p).toContain('Palet: bebas')
    expect(p).toContain('- NASA: https://science.nasa.gov/geminids')
    expect(p).toContain('Fakta yang boleh dipakai: Puncak 13–14 Des')
    expect(p).not.toContain('Foto post')
    expect(p).toContain('2. Gambar buatan sendiri: tanpa foto, logo, watermark')
  })

  const vo = { path: 'E:\\facebook-project\\photo-post\\data\\animasi\\E05\\vo.m4a', vo: { name: 'iklan sisir.m4a', ext: 'm4a', seconds: 27.4, bytes: 400_000, uploadedAt: '2026-12-06T10:00:00Z' } }
  const product = { name: 'Sisir bulu kucing', points: 'Bulu rontok nempel di sisir\nNggak bikin kucing kesakitan', audience: 'pemilik kucing', avoid: 'bebas rontok selamanya' }

  it('an ad made to the creator\'s own voice-over: their file as it is, the product, honest claims, no cart', () => {
    const p = animPrompt({ ...base, id: 'E05', title: 'Iklan Sisir bulu kucing', vo, options: { ...defaultAnimOptions(), kind: 'iklan', voice: 'upload', product, transcript: '[0:00.2] Kucingmu rontok terus?\n[0:02.0] Coba sisir ini.' } })
    expect(p).toContain('- Jenis: iklan produk (animasi): Sisir bulu kucing')
    expect(p).toContain('- Durasi: ikut VO (0:27.4)')
    expect(p).not.toContain('Durasi target')
    expect(p).toContain('VO DARI PEMBUAT')
    expect(p).toContain('- File: /mnt/e/facebook-project/photo-post/data/animasi/E05/vo.m4a (iklan sisir.m4a, 0:27.4)')
    expect(p).toContain('  [0:00.2] Kucingmu rontok terus?')
    expect(p).toMatch(/jangan membuat narasi baru dengan suara AI/)
    expect(p).toMatch(/Ukur waktu tiap kata dari audionya/)
    expect(p).toMatch(/Bayangkan satu adegan untuk tiap frasa/)
    expect(p).toContain('PRODUK YANG DIIKLANKAN')
    expect(p).toContain('  Nggak bikin kucing kesakitan')
    expect(p).toContain('- Jangan diklaim: bebas rontok selamanya')
    expect(p).toMatch(/Ceritanya ikut VO/)
    expect(p).toMatch(/Klaim produk hanya dari VO dan poin produk/)
    expect(p).toMatch(/Tanpa keranjang kuning/)
    expect(p).toMatch(/Jangan memakai foto resmi, foto penjual, atau logo merek lain/)
    expect(p).toContain('E05-<slug>.mp4 (dengan VO pembuat)')
    expect(p).toMatch(/langkah suara = membersihkan VO itu/)
    expect(p).toMatch(/unggah tanpa keranjang kuning/)
    // an ad has no fact sources, and the creator's voice needs no numbers spelled out
    expect(p).not.toContain('SUMBER')
    expect(p).not.toContain('ISI YANG DICERITAKAN')
    expect(p).not.toContain('Angka untuk suara')
  })

  it('an ad without a voice-over: the maker writes the narration from the product; characters in Blender', () => {
    const p = animPrompt({ ...base, options: { ...defaultAnimOptions(), kind: 'iklan', style: 'tokoh', product } })
    expect(p).toMatch(/Tulis naskah narasinya sendiri dari poin produk/)
    expect(p).toMatch(/mesin Blender dengan tokoh 3D seperti F06 dan S01/)
    expect(p).not.toContain('renders/edu-piksel')
    expect(p).not.toContain('VO DARI PEMBUAT')
    expect(p).toContain('Durasi target: 30 detik')
  })

  it('a video without a post (Video animasi baru) names no post, and has no empty sections', () => {
    const solo = { id: SOLO_ID, headline: '', caption: '', hashtags: ['neotivee'], source: { kind: 'paste' }, credit: '' } as unknown as PostDoc
    const ad = animPrompt({ ...base, post: solo, photo: null, vo, options: { ...defaultAnimOptions(), kind: 'iklan', voice: 'upload', product } })
    expect(ad).toContain('- Dari: Studio Post neotivee (menu Video → Video animasi baru, tanpa post)')
    expect(ad).not.toContain('Judul post')
    expect(ad).not.toContain('Hubungkan dengan fakta post')
    expect(ad).toContain('VO DARI PEMBUAT')
    expect(ad).toContain('(dari post: #neotivee)')
    const facts = animPrompt({ ...base, post: solo, photo: null, options: { ...defaultAnimOptions(), brief: '• Gunung tertinggi di Jawa: Semeru' } })
    expect(facts).toContain('ISI YANG DICERITAKAN (sudah dicek pembuat; satu fakta per baris)\n• Gunung tertinggi di Jawa: Semeru')
    expect(facts).not.toContain('SUMBER')
  })

  it('a general video has no product and no facts to tick off: it follows the voice-over, or the idea', () => {
    const withVo = animPrompt({ ...base, vo, options: { ...defaultAnimOptions(), kind: 'umum', voice: 'upload' } })
    expect(withVo).toContain('- Jenis: umum: cerita bebas, tanpa produk')
    expect(withVo).toContain('CERITA\nCeritanya ikut VO')
    expect(withVo).toContain('VO DARI PEMBUAT')
    expect(withVo).toContain('3. Tanpa keranjang kuning dan tanpa produk: video ini konten umum')
    expect(withVo).toMatch(/yang mengikuti VO dari pembuat/)
    expect(withVo).not.toContain('PRODUK YANG DIIKLANKAN')
    expect(withVo).not.toContain('ISI YANG DICERITAKAN')
    const idea = animPrompt({ ...base, options: { ...defaultAnimOptions(), kind: 'umum', idea: 'Kucing yang takut hujan, sampai suatu hari pelangi muncul' } })
    expect(idea).toContain('IDE CERITA DARI PEMBUAT\nKucing yang takut hujan')
    expect(idea).toMatch(/Tulis naskah narasinya sendiri dari ide ini/)
    expect(idea).toMatch(/dari ide cerita di atas/)
    expect(idea).toContain('Durasi target: 30 detik')
  })

  it('a fact explainer to the creator\'s voice-over keeps the facts to check against', () => {
    const p = animPrompt({ ...base, vo, options: { ...defaultAnimOptions(), voice: 'upload', brief: '• Lift 288 meter' } })
    expect(p).toContain('VO DARI PEMBUAT')
    expect(p).toContain('- Belum ada transkrip: dengarkan audionya dan tulis sendiri.')
    expect(p).toContain('ISI YANG DICERITAKAN')
    expect(p).toContain('1. Fakta harus benar: pakai hanya isi dan angka dari VO, "Isi yang diceritakan", dan sumbernya.')
    expect(p).toContain('SUMBER')
    // asked for a voice-over but none came: as without one
    expect(animPrompt({ ...base, options: { ...defaultAnimOptions(), voice: 'upload', brief: '• x' } })).not.toContain('VO DARI PEMBUAT')
  })
})

// ---------------------------------------------------------------- the round trip, on temporary folders
describe('the production queue', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'animasi-'))
  const data = join(tmp, 'data')
  const hasil = join(tmp, 'hasil-render')
  let api: typeof import('../server/utils/animasi')
  const brand = { ...defaultBrand(), pageName: 'neotivee', palette: ['#FFC800', '#FF3B30'] }
  const watcher = 'E:/facebook-project/transform-ui/scripts/antrian-watch.mjs'

  beforeAll(async () => {
    mkdirSync(data, { recursive: true })
    mkdirSync(join(hasil, 'E01'), { recursive: true }) // the first explainer, made by hand
    mkdirSync(join(hasil, '_antrian'), { recursive: true })
    writeFileSync(join(hasil, '_antrian', 'S02.json'), '{"id":"S02","state":"selesai"}')
    vi.stubEnv('NUXT_HASIL_DIR', hasil)
    vi.stubGlobal('studioPaths', () => ({ data }))
    vi.stubGlobal('mediaFile', () => null)
    vi.stubGlobal('createError', (o: { statusCode: number; message: string }) => Object.assign(new Error(o.message), o))
    api = await import('../server/utils/animasi')
  })
  afterAll(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
    rmSync(tmp, { recursive: true, force: true })
  })

  const queued = (id: string) => JSON.parse(readFileSync(join(hasil, '_antrian', `${id}.json`), 'utf8'))

  it('writes a request like the Produksi button does, with the next free id', async () => {
    const v = await api.requestAnimation(post, brand, null, null, { ...defaultAnimOptions(), brief: '• Lift 288 meter' })
    expect(v.id).toBe('E02')
    expect(v.stage).toBe('antre')
    expect(v.title).toBe('Lift Raksasa Setinggi 288 Meter di Tengah Ngarai')
    const q = queued('E02')
    expect(q).toMatchObject({ id: 'E02', type: 'produksi', state: 'menunggu', accepted_at: null, finished_at: null, alur: null })
    expect(q.prompt).toBe(v.prompt)
    expect(q.source).toContain('post abc123def')
    // the studio keeps its own record (the queue file may go)
    const store = JSON.parse(readFileSync(join(data, 'animasi.json'), 'utf8'))
    expect(store.items.map((i: { id: string; postId: string }) => `${i.id}:${i.postId}`)).toEqual(['E02:abc123def'])
  })

  it.skipIf(!existsSync(watcher))('wakes the Claude Code chat: Ruang Produksi\'s queue watcher reports it', async () => {
    const out = await new Promise<string>((resolve) => {
      const p = spawn(process.execPath, [watcher, join(hasil, '_antrian')])
      let s = ''
      p.stdout.on('data', (d) => {
        s += d
      })
      setTimeout(() => {
        p.kill()
        resolve(s)
      }, 1500)
    })
    expect(out).toContain('PERMINTAAN PRODUKSI E02 "Lift Raksasa Setinggi 288 Meter di Tengah Ngarai"')
    expect(out).not.toContain('S02')
  })

  it('follows the pipeline: steps and progress while it is made, then the files and the caption', async () => {
    const dir = join(hasil, 'E02')
    mkdirSync(join(dir, 'data'), { recursive: true })
    // what status.py writes after `start naskah`, `end naskah 0`, `start suara`
    writeFileSync(join(hasil, '_antrian', 'E02.json'), JSON.stringify({ ...queued('E02'), state: 'diterima', accepted_at: '2026-12-06T13:00:00+07:00' }))
    const history = [
      { t: '2026-12-06T13:00:00+07:00', step: 'naskah', event: 'start' },
      { t: '2026-12-06T13:05:00+07:00', step: 'naskah', event: 'done', text: 'naskah = VO pembuat (137 kata)' },
      null, // (a broken line is skipped)
      { t: '2026-12-06T13:05:00+07:00', step: 'suara', event: 'start' },
    ]
    writeFileSync(join(dir, 'data', 'status.json'), JSON.stringify({ id: 'E02', updated: '2026-12-06T13:05:00+07:00', steps: { naskah: { state: 'done', seconds: 300 }, suara: { state: 'running' } }, history }))
    writeFileSync(join(dir, 'data', 'progress.json'), JSON.stringify({ stage: 'suara', label: 'Suara narasi', done: 3, total: 8 }))
    let [v] = await api.animViews('abc123def')
    expect(v?.stage).toBe('dikerjakan')
    expect(v?.current).toBe('suara')
    expect(v?.progress).toEqual({ label: 'Suara narasi', done: 3, total: 8, unit: null, since: null, at: null, frame: null, preview: null })
    expect(v?.log.map(l => `${l.step}:${l.event}`)).toEqual(['suara:start', 'naskah:done', 'naskah:start']) // newest first
    expect(v?.log[1]?.text).toBe('naskah = VO pembuat (137 kata)')

    // a frame render (frames_progress.py): the count, its clock, and the newest frame's small picture
    writeFileSync(join(dir, 'data', 'progress.json'), JSON.stringify({ stage: 'gambar', label: 'Merender gambar', done: 868, total: 2004, unit: 'frame', since: '2026-12-06T21:58:48+07:00', at: '2026-12-06T22:24:38+07:00', frame: 866 }))
    mkdirSync(join(dir, 'data', 'pratinjau'), { recursive: true })
    writeFileSync(join(dir, 'data', 'pratinjau', 'proses.jpg'), 'jpg')
    ;[v] = await api.animViews('abc123def')
    expect(v?.progress).toMatchObject({ done: 868, total: 2004, unit: 'frame', frame: 866 })
    expect(v?.progress?.preview).toBeGreaterThan(0)
    expect(api.progressPreview('E02')).toBe(join(dir, 'data', 'pratinjau', 'proses.jpg'))
    rmSync(join(dir, 'data', 'pratinjau'), { recursive: true })
    expect(v?.steps.map(s => `${s.key}:${s.state}`).slice(0, 3)).toEqual(['naskah:done', 'suara:running', 'cek:todo'])
    expect(v?.steps.some(s => s.key === 'latar')).toBe(false) // the Blender step only when it ran

    // finished: the copy step done, the request "selesai", the files in place
    writeFileSync(join(hasil, '_antrian', 'E02.json'), JSON.stringify({ ...queued('E02'), state: 'selesai', finished_at: '2026-12-06T14:00:00+07:00' }))
    const steps = Object.fromEntries(['naskah', 'suara', 'cek', 'sampul', 'render', 'catatan', 'salin'].map(k => [k, { state: 'done', seconds: 60 }]))
    writeFileSync(join(dir, 'data', 'status.json'), JSON.stringify({ id: 'E02', steps, history: [] }))
    rmSync(join(dir, 'data', 'progress.json'))
    writeFileSync(join(dir, 'data', 'video.json'), JSON.stringify({ duration: 29.6 }))
    for (const f of ['E02-lift-VO.mp4', 'E02-lift-tanpa-VO.mp4', 'E02-lift.cover.jpg', 'E02-lift.srt']) writeFileSync(join(dir, f), 'x')
    writeFileSync(join(dir, 'captions-E02.md'), 'Lift setinggi 288 meter!\r\n#neotivee\r\n')
    ;[v] = await api.animViews('abc123def')
    expect(v?.stage).toBe('siap')
    expect(v?.duration).toBe(29.6)
    expect(v?.caption).toBe('Lift setinggi 288 meter!\n#neotivee')
    expect(v?.files.map(f => f.role).sort()).toEqual(['captions', 'cover', 'srt', 'tanpa', 'vo'])
    const f = await api.animFile('E02', 'E02-lift-VO.mp4')
    expect(f.abs).toBe(join(dir, 'E02-lift-VO.mp4'))
    await expect(api.animFile('E02', '../_antrian/E02.json')).rejects.toThrow('File tidak ditemukan')
    // made: it belongs to the pipeline now, not to be taken back
    await expect(api.cancelAnimation('E02')).rejects.toMatchObject({ statusCode: 409 })
  })

  it('takes a request back while it waits, and forgets one that left the queue without a result', async () => {
    const a = await api.requestAnimation(post, brand, null, null, { ...defaultAnimOptions(), brief: '• satu' })
    const b = await api.requestAnimation(post, brand, null, null, { ...defaultAnimOptions(), brief: '• dua' })
    expect([a.id, b.id]).toEqual(['E03', 'E04'])
    await api.cancelAnimation('E03')
    expect(existsSync(join(hasil, '_antrian', 'E03.json'))).toBe(false)
    // cancelled from Ruang Produksi: the queue file is gone, nothing was made
    rmSync(join(hasil, '_antrian', 'E04.json'))
    expect((await api.animViews('abc123def')).find(x => x.id === 'E04')?.stage).toBe('hilang')
    await api.cancelAnimation('E04')
    expect((await api.animViews()).map(x => x.id)).toEqual(['E02'])
    // the freed numbers are taken again, the made one is not
    expect((await api.requestAnimation(post, brand, null, null, { ...defaultAnimOptions(), brief: '• tiga' })).id).toBe('E03')
    await expect(api.cancelAnimation('F03')).rejects.toMatchObject({ statusCode: 404 })
  })

  it('sends the creator\'s voice-over with the request, and gives it back to the form when taken back', async () => {
    const draft = join(data, 'animasi', '_draft', 'abc123def')
    mkdirSync(draft, { recursive: true })
    writeFileSync(join(draft, 'vo.m4a'), 'suara')
    writeFileSync(join(draft, 'vo.json'), JSON.stringify({ name: 'iklan sisir.m4a', ext: 'm4a', seconds: 27.4, bytes: 5, uploadedAt: '2026-12-06T10:00:00Z' }))
    const ad = { ...defaultAnimOptions(), kind: 'iklan' as const, voice: 'upload' as const, product: { name: 'Sisir bulu kucing', points: '', audience: '', avoid: '' } }
    // an ad needs its product's name
    await expect(api.requestAnimation(post, brand, null, null, { ...ad, product: { ...ad.product, name: ' ' } })).rejects.toMatchObject({ statusCode: 400 })
    expect(existsSync(join(draft, 'vo.m4a'))).toBe(true)

    const v = await api.requestAnimation(post, brand, null, null, ad)
    const sent = join(data, 'animasi', v.id, 'vo.m4a')
    expect(v.title).toBe('Iklan Sisir bulu kucing')
    expect(v.vo).toMatchObject({ name: 'iklan sisir.m4a', seconds: 27.4 })
    expect(existsSync(sent)).toBe(true)
    expect(existsSync(draft)).toBe(false)
    expect(queued(v.id).prompt).toContain(`- File: ${wslPath(sent)} (iklan sisir.m4a, 0:27.4)`)
    expect((await api.sentVoFile(v.id)).abs).toBe(sent)
    expect(await api.draftVo('abc123def')).toBeNull()

    // another post without a voice-over cannot ask for one
    await expect(api.requestAnimation({ ...post, id: 'zzz999zzz' } as PostDoc, brand, null, null, ad)).rejects.toMatchObject({ statusCode: 400 })

    await api.cancelAnimation(v.id)
    expect(existsSync(sent)).toBe(false)
    expect(existsSync(join(draft, 'vo.m4a'))).toBe(true)
    expect((await api.draftVo('abc123def'))?.seconds).toBe(27.4)
    await expect(api.sentVoFile(v.id)).rejects.toMatchObject({ statusCode: 404 })
    // a made-up post folder name is refused, not created
    await expect(api.draftVo('../etc')).rejects.toMatchObject({ statusCode: 400 })
  })

  it('makes videos without a post: titled after the product or the first fact, the voice-over kept under "mandiri"', async () => {
    const solo = api.soloPost(brand)
    expect([solo.id, solo.headline, solo.photo]).toEqual([SOLO_ID, '', null])
    // a fact video needs its facts typed in: there is no post to take them from
    await expect(api.requestAnimation(solo, brand, null, null, { ...defaultAnimOptions(), brief: '' })).rejects.toMatchObject({ statusCode: 400 })
    const f = await api.requestAnimation(solo, brand, null, null, { ...defaultAnimOptions(), brief: '• Semeru gunung tertinggi di Jawa\n• 3.676 meter' })
    expect([f.postId, f.title]).toEqual([SOLO_ID, 'Semeru gunung tertinggi di Jawa'])
    const draft = join(data, 'animasi', '_draft', SOLO_ID)
    mkdirSync(draft, { recursive: true })
    writeFileSync(join(draft, 'vo.mp3'), 'suara')
    writeFileSync(join(draft, 'vo.json'), JSON.stringify({ name: 'iklan.mp3', ext: 'mp3', seconds: 12, bytes: 5, uploadedAt: '2026-12-06T10:00:00Z' }))
    const ad = await api.requestAnimation(solo, brand, null, null, { ...defaultAnimOptions(), kind: 'iklan', voice: 'upload', product: { name: 'Lampu tidur bulan', points: '', audience: '', avoid: '' } })
    expect([ad.postId, ad.title, ad.vo?.name]).toEqual([SOLO_ID, 'Iklan Lampu tidur bulan', 'iklan.mp3'])
    expect(existsSync(join(data, 'animasi', ad.id, 'vo.mp3'))).toBe(true)
    expect((await api.animViews(SOLO_ID)).map(v => v.id)).toEqual([ad.id, f.id])
    expect(animPage(SOLO_ID)).toBe('/video/animasi')
    expect(animPage('abc123def')).toBe('/video/abc123def?tab=animasi')
  })

  it('makes general videos: nothing to fill in with a voice-over, titled after the idea, the words, or the file', async () => {
    const solo = api.soloPost(brand)
    const general = { ...defaultAnimOptions(), kind: 'umum' as const }
    // without a voice-over the story needs at least an idea
    await expect(api.requestAnimation(solo, brand, null, null, general)).rejects.toMatchObject({ statusCode: 400 })
    const withIdea = await api.requestAnimation(solo, brand, null, null, { ...general, idea: '• Kucing yang takut hujan\n• lalu melihat pelangi' })
    expect(withIdea.title).toBe('Kucing yang takut hujan')
    const draft = join(data, 'animasi', '_draft', SOLO_ID)
    const putVo = (name: string) => {
      mkdirSync(draft, { recursive: true })
      writeFileSync(join(draft, 'vo.m4a'), 'suara')
      writeFileSync(join(draft, 'vo.json'), JSON.stringify({ name, ext: 'm4a', seconds: 20, bytes: 5, uploadedAt: '2026-12-06T10:00:00Z' }))
    }
    putVo('cerita-kucing_hujan.m4a')
    const fromFile = await api.requestAnimation(solo, brand, null, null, { ...general, voice: 'upload' })
    expect(fromFile.title).toBe('cerita kucing hujan')
    expect(fromFile.prompt).toContain('CERITA\nCeritanya ikut VO')
    putVo('rekaman.m4a')
    const fromWords = await api.requestAnimation(solo, brand, null, null, { ...general, voice: 'upload', transcript: '[0:00.2] Kucing ini takut hujan\n[0:02.0] Sampai suatu hari' })
    expect(fromWords.title).toBe('Kucing ini takut hujan')
  })

  it('refuses without hasil-render', async () => {
    vi.stubEnv('NUXT_HASIL_DIR', join(tmp, 'tidak-ada'))
    await expect(api.requestAnimation(post, brand, null, null, { brief: '• x' })).rejects.toMatchObject({ statusCode: 409 })
    vi.stubEnv('NUXT_HASIL_DIR', hasil)
  })
})
