// The animated videos (menu Video → Video animasi): the brief, the prompt, and the round trip through the production
// queue that Ruang Produksi and the secret-animation pipeline share. hasil-render and data/ are temporary folders.
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { animPrompt, animStage, defaultAnimOptions, defaultBrief, fileRole, nextAnimId, normalizeAnimOptions, wslPath } from '../shared/animasi'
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
    writeFileSync(join(dir, 'data', 'status.json'), JSON.stringify({ id: 'E02', updated: '2026-12-06T13:05:00+07:00', steps: { naskah: { state: 'done', seconds: 300 }, suara: { state: 'running' } }, history: [] }))
    writeFileSync(join(dir, 'data', 'progress.json'), JSON.stringify({ stage: 'suara', label: 'Suara narasi', done: 3, total: 8 }))
    let [v] = await api.animViews('abc123def')
    expect(v?.stage).toBe('dikerjakan')
    expect(v?.current).toBe('suara')
    expect(v?.progress).toEqual({ label: 'Suara narasi', done: 3, total: 8 })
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

  it('refuses without hasil-render', async () => {
    vi.stubEnv('NUXT_HASIL_DIR', join(tmp, 'tidak-ada'))
    await expect(api.requestAnimation(post, brand, null, null, { brief: '• x' })).rejects.toMatchObject({ statusCode: 409 })
    vi.stubEnv('NUXT_HASIL_DIR', hasil)
  })
})
