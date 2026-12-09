// Video motion (menu Video → Video motion): the choices, the prompt of both passes (the plan on the beat grid, then the
// code and the render), the plan Claude Code sends back, the stages, and the round trip through the production queue.
// hasil-render and data/ are temporary folders.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { SOLO_ID } from '../shared/animasi'
import { MOTION_STYLES, colorText, defaultMotionOptions, effectsVfx, isNoSubtitleFile, motionMissing, motionPage, motionPrompt, motionSize, motionSpan, motionStage, nextMotionId, normalizeMotionOptions, normalizePlan, placeText, subtitleText, toggleState, withNeeds } from '../shared/motion'
import type { MotionMedia, MotionOptions, MotionPromptInput } from '../shared/motion'

const video: MotionMedia = { name: 'review sisir.mp4', ext: 'mp4', seconds: 32.4, bytes: 9, uploadedAt: '2026-12-09T08:00:00Z', width: 1080, height: 1920, audio: true }
const song: MotionMedia = { name: 'mixkit-tech-house.mp3', ext: 'mp3', seconds: 130, bytes: 9, uploadedAt: '2026-12-09T08:01:00Z', width: 0, height: 0, audio: true }

describe('the choices', () => {
  it('cleans what the page sends', () => {
    const o = normalizeMotionOptions({
      states: ['toast', 'volume', 'nope', 'tombol', 'toast'] as never,
      color: 'neon' as never,
      accent: '#ffc800',
      palette: ['#ff0000', 'merah', '#FF0000', '#00ff00', '#0000FF', '#111111', '#222222', '#333333', '#444444'],
      mode: 'samping' as never,
      aspect: '16:9' as never,
      place: 'detik' as never,
      at: 12.345,
      sound: 'keras' as never,
      subtitle: 'kadang' as never,
      texts: ' Tombol: Lihat\r\n ',
    })
    // what a state grows out of comes along, in the chain's order
    expect(o.states).toEqual(['tombol', 'player', 'progress', 'volume', 'toast'])
    expect([o.color, o.accent, o.mode, o.aspect, o.sound, o.subtitle, o.texts]).toEqual(['mono', '#FFC800', 'atas', 'ikut', 'pelan', 'keduanya', 'Tombol: Lihat'])
    // a free palette: real colours only, each once, six at most, in the order picked
    expect(o.palette).toEqual(['#FF0000', '#00FF00', '#0000FF', '#111111', '#222222', '#333333'])
    // the first version's places: "from a second" is a span of one round now, "repeated" the whole video repeated
    expect([o.place, o.at, o.until, o.fill]).toEqual(['rentang', 12.3, 26.3, 'alur'])
    expect(normalizeMotionOptions({ place: 'ulang' as never })).toMatchObject({ place: 'penuh', fill: 'ulang' })
    expect(normalizeMotionOptions({ place: 'rentang', at: 3, until: 9.04 })).toMatchObject({ place: 'rentang', at: 3, until: 9 })
    expect(normalizeMotionOptions(null)).toEqual(defaultMotionOptions())
    expect(defaultMotionOptions()).toMatchObject({ style: 'editorial', color: 'mono', palette: [], place: 'penuh', fill: 'alur', subtitle: 'keduanya' })
    expect(normalizeMotionOptions({ style: 'vlog' as never }).style).toBe('editorial')
    expect(normalizeMotionOptions({ style: 'ui' }).style).toBe('ui')
    expect(normalizeMotionOptions({ accent: 'kuning' }).accent).toBe('#FFC800')
    expect(normalizeMotionOptions({ at: -4 }).at).toBe(0)
    expect(normalizeMotionOptions({ color: 'bebas', palette: 'merah' as never })).toMatchObject({ color: 'bebas', palette: [] })
  })

  it('places the UI: the whole video, one round at the start, or a span, in bars and rounds at 120 BPM', () => {
    const o = defaultMotionOptions()
    expect(motionSpan(o, video)).toEqual({ from: 0, to: 32.4, bars: 16, rounds: 1 }) // one flow over 32.4 s
    expect(motionSpan({ ...o, fill: 'ulang' }, video)).toEqual({ from: 0, to: 32.4, bars: 7, rounds: 3 })
    expect(motionSpan({ ...o, place: 'awal' }, video)).toEqual({ from: 0, to: 14, bars: 7, rounds: 1 })
    expect(motionSpan({ ...o, place: 'awal' }, { seconds: 9 })).toEqual({ from: 0, to: 9, bars: 5, rounds: 1 })
    expect(motionSpan({ ...o, place: 'rentang', at: 4.5, until: 20 }, video)).toEqual({ from: 4.5, to: 20, bars: 8, rounds: 1 })
    expect(motionSpan({ ...o, place: 'rentang', at: 10, until: 99 }, video)).toMatchObject({ from: 10, to: 32.4 })
    // one flow covers a short video whole; a long one repeats a flow of 64 bars at most
    expect(motionSpan(o, { seconds: 96 })).toEqual({ from: 0, to: 96, bars: 48, rounds: 1 })
    expect(motionSpan(o, { seconds: 300 })).toEqual({ from: 0, to: 300, bars: 64, rounds: 3 })
    // in a few words, for the list beside the stage
    expect(placeText(o)).toBe('awal sampai akhir')
    expect(placeText({ ...o, place: 'rentang', at: 4.5, until: 20, fill: 'ulang' })).toBe('0:04.5–0:20.0, diulang')
    expect(placeText({ ...o, place: 'awal', fill: 'ulang' })).toBe('di awal')
    expect(colorText({ color: 'bebas', accent: '#FFC800', palette: [] })).toBe('bebas, dipilih dari warna videonya')
    expect(colorText({ color: 'bebas', accent: '#FFC800', palette: ['#FF5A36', '#2F80ED'] })).toBe('bebas: #FF5A36, #2F80ED')
    expect(subtitleText('keduanya')).toBe('dengan dan tanpa subtitle')
    expect(isNoSubtitleFile('M01-sisir.tanpa-subtitle.mp4')).toBe(true)
    expect(isNoSubtitleFile('M01-sisir.mp4')).toBe(false)
  })

  it('keeps the chain whole: a state comes with the ones it grows out of, and goes with the ones that need it', () => {
    const all = defaultMotionOptions().states
    expect(all).toHaveLength(12)
    expect(toggleState(all, 'player')).toEqual(all.filter(s => !['player', 'progress', 'volume'].includes(s)))
    expect(toggleState(all, 'progress')).toEqual(all.filter(s => !['progress', 'volume'].includes(s)))
    expect(toggleState(['tombol', 'loader'], 'volume')).toEqual(['tombol', 'loader', 'player', 'progress', 'volume'])
    expect(withNeeds(['toast', 'tombol', 'x'])).toEqual(['tombol', 'toast'])
  })

  it('says what keeps a request from going', () => {
    const o = defaultMotionOptions()
    expect(motionMissing(o, null)).toBe('Upload videonya dulu.')
    expect(motionMissing(o, video)).toBe('')
    // the number of states only matters for the UI motion look
    expect(motionMissing({ ...o, style: 'ui', states: o.states.slice(0, 7) }, video)).toContain('paling sedikit 8')
    expect(motionMissing({ ...o, style: 'editorial', states: o.states.slice(0, 7) }, video)).toBe('')
    expect(motionMissing({ ...o, place: 'rentang', at: 40, until: 50 }, video)).toContain('sebelum video habis')
    expect(motionMissing({ ...o, place: 'rentang', at: 10, until: 10 }, video)).toBe('Detik selesai harus sesudah detik mulai.')
    expect(motionMissing({ ...o, place: 'rentang', at: 31.5, until: 60 }, video)).toContain('paling sedikit 2 detik')
    expect(motionMissing({ ...o, place: 'rentang', at: 4, until: 60 }, video)).toBe('') // past the end: up to the end
  })

  it('sizes the result: 9:16, the skill\'s square, or the video\'s own shape', () => {
    expect(motionSize('9:16', null)).toEqual({ w: 1080, h: 1920 })
    expect(motionSize('1:1', video)).toEqual({ w: 1440, h: 1440 })
    expect(motionSize('ikut', video)).toEqual({ w: 1080, h: 1920 })
    expect(motionSize('ikut', { width: 1920, height: 1080 })).toEqual({ w: 1920, h: 1080 })
    expect(motionSize('ikut', { width: 1080, height: 1440 })).toEqual({ w: 1440, h: 1920 })
    expect(motionSize('ikut', { width: 1000, height: 1050 })).toEqual({ w: 1440, h: 1440 })
    expect(motionSize('ikut', null)).toEqual({ w: 1080, h: 1920 })
  })
})

describe('the prompt', () => {
  const input = (o: Partial<MotionOptions> = {}): MotionPromptInput => ({
    id: 'M01',
    title: 'Motion · Sisir kucing',
    postId: 'abc123def',
    headline: 'Sisir kucing',
    pageName: 'neotivee',
    options: { ...defaultMotionOptions(), style: 'ui', ...o }, // the UI motion look unless a test says otherwise
    hasilDir: 'E:\\facebook-project\\hasil-render',
    video: { path: 'E:\\facebook-project\\photo-post\\data\\motion\\M01\\video.mp4', media: video },
    song: { path: 'E:\\facebook-project\\photo-post\\data\\motion\\M01\\lagu.mp3', media: song },
  })

  it('pass 1 asks for the state list on the beat grid, and no code yet', () => {
    const p = motionPrompt(input(), 'rencana')
    expect(p).toContain('VIDEO MOTION: M01 "Motion · Sisir kucing"')
    expect(p).toContain('post abc123def')
    expect(p).toContain('/mnt/e/facebook-project/photo-post/data/motion/M01/video.mp4 (review sisir.mp4, 0:32.4, 1080×1920, ada suara)')
    expect(p).toContain('/mnt/e/facebook-project/photo-post/data/motion/M01/lagu.mp3 (mixkit-tech-house.mp3, 2:10.0)')
    expect(p).toContain('Tombol → Loader → Centang → Dynamic island → Music player → Geser progress → Volume slider → Toggle → Tab → Grafik → ⌘K → Toast')
    expect(p).toContain('FASE 1: RENCANA')
    expect(p).toContain('Jangan menulis kode animasi dulu')
    expect(p).toContain('/mnt/e/facebook-project/hasil-render/M01/data/rencana.json')
    expect(p).toContain('status.py /mnt/e/facebook-project/hasil-render M01 start naskah')
    expect(p).toContain('Berhenti di sini')
    expect(p).not.toContain('FASE 2')
    // the skill's rules travel with every request
    for (const rule of ['seek(t)', 'Pegas = respons langkah', 'tepi depan meregang', 'manipulasi langsung', 'numpy', '4 subframe', 'tmix', 'satu frame per ketukan', 'will-change', 'Frame terakhir harus identik', 'Geist', 'Dilarang: easing memantul']) {
      expect(p).toContain(rule)
    }
    expect(p).toContain('Warna: hitam-putih murni')
    expect(p).toContain('UI DI ATAS VIDEO')
    expect(p).toContain('Hasil: 1080×1920, 60 fps, dua file (dengan dan tanpa subtitle)')
    // by default: from the start to the end, one flow, and both files
    expect(p).toContain('Penempatan: dari awal sampai akhir video (0:00.0–0:32.4): satu alur panjang ±16 bar')
    expect(p).toContain('±16 bar × 4 ketukan')
    expect(p).toContain('"until": <detik selesai di video>, "rounds"')
    expect(p).not.toContain('Di luar rentang UI')
    expect(p).toContain('Subtitle: dua versi, dengan subtitle dan tanpa subtitle')
    expect(p).toContain('SUBTITLE (dua versi')
    expect(p).toContain('whisper large-v3-turbo')
    expect(p).toContain('sisakan zona subtitle')
    expect(p).not.toContain('tanpa-subtitle.mp4') // the files are listed with the render
  })

  it('pass 2 renders the approved plan, with the change asked for, and says where the result goes', () => {
    const p = motionPrompt(input({ color: 'aksen', accent: '#FF3B30', mode: 'dalam', aspect: '1:1', fill: 'ulang', sound: 'mati', texts: 'Toast: Tersimpan' }), 'render', 'grafik lebih lama')
    expect(p).toContain('FASE 2: KODE DAN RENDER')
    expect(p).toContain('grafik lebih lama')
    expect(p).toContain('ketukan-01.jpg')
    expect(p).toContain('frames_progress.py')
    expect(p).toContain('end salin 0')
    expect(p).toContain('satu aksen #FF3B30')
    expect(p).toContain('VIDEO DI DALAM BENTUK')
    expect(p).toContain('putaran ±7 bar diulang ±3×')
    expect(p).toContain('Suara asli video: dimatikan')
    expect(p).toContain('Toast: Tersimpan')
    expect(p).not.toContain('FASE 1')
    // both files from one render, and the subtitles follow the speech even when it is muted
    expect(p).toContain('M01-<slug>.mp4, 1440×1440, 60 fps, dengan subtitle')
    expect(p).toContain('M01-<slug>.tanpa-subtitle.mp4')
    expect(p).toContain('M01-<slug>.srt')
    expect(p).toContain('dua kali: dengan subtitle dan tanpa subtitle')
    expect(p).toContain('subtitle tetap mengikuti ucapannya')
    expect(p).toContain(`kata yang sedang diucapkan boleh beraksen #FF3B30`)
  })

  it('free colours, a span, and no subtitles: the prompt says so and lists one file', () => {
    const p = motionPrompt(input({ color: 'bebas', palette: ['#FF5A36', '#2F80ED'], place: 'rentang', at: 4.5, until: 20, subtitle: 'tanpa' }), 'render')
    expect(p).toContain('Warna: bebas: #FF5A36, #2F80ED')
    expect(p).toContain('warna bebas dari palet pembuat: #FF5A36, #2F80ED')
    expect(p).toContain('isi solid dari paletnya')
    expect(p).toContain('Penempatan: rentang 0:04.5–0:20.0 video: satu alur panjang ±8 bar')
    expect(p).toContain('Di luar rentang UI, videonya tampil bersih')
    expect(p).toContain('Subtitle: tidak dipakai')
    expect(p).not.toContain('SUBTITLE (')
    expect(p).not.toContain('.srt')
    expect(p).not.toContain('tanpa-subtitle.mp4')
    // free colours without a palette are picked from the video
    expect(motionPrompt(input({ color: 'bebas' }), 'rencana')).toContain('susun sendiri palet 3–5 warna yang serasi dengan warna videonya')
    // a video without sound has nothing to write as subtitles
    const mute = motionPrompt({ ...input(), video: { path: 'E:\\x\\video.mp4', media: { ...video, audio: false } } }, 'render')
    expect(mute).toContain('Subtitle: tidak ada (videonya tanpa suara)')
    expect(mute).not.toContain('.srt')
  })

  it('the editorial look asks for an edit (segments), cut-outs behind the speaker, scenes and its own subtitles', () => {
    const p1 = motionPrompt(input({ style: 'editorial' }), 'rencana')
    expect(p1).toContain('Gaya: editorial, seperti contoh video pembuat')
    expect(p1).toContain('FASE 1: RENCANA SUNTINGAN')
    expect(p1).toContain('Robust Video Matting')
    expect(p1).toContain('Tulisan raksasa di BELAKANG pembicara')
    expect(p1).toContain('Poppins putih tanpa pelat')
    // made with the video-motion skill: one data file and one command per step
    expect(p1).toContain('skills/video-motion/SKILL.md')
    expect(p1).toContain('run.sh new renders/motion-m01 /mnt/')
    expect(p1).toContain(' editorial\n')
    expect(p1).toContain('"outputs": "keduanya"')
    expect(p1).toContain('examples/m01.json')
    expect(p1).toContain('run.sh build renders/motion-m01')
    expect(p1).toContain('out/rencana.json')
    // nothing of the UI motion look's beat grid
    expect(p1).not.toContain('State UI (')
    expect(p1).not.toContain('Cara gabung')
    expect(p1).not.toContain('seek(t)')
    const p2 = motionPrompt(input({ style: 'editorial' }), 'render', 'kartu lebih besar')
    expect(p2).toContain('FASE 2: BANGUN DAN RENDER')
    expect(p2).toContain('kartu lebih besar')
    expect(p2).toContain('run.sh stills renders/motion-m01')
    expect(p2).toContain('run.sh all renders/motion-m01 (matte, lapisan, suara')
    expect(p2).toContain('dua file: dengan dan tanpa subtitle')
    expect(p2).toContain('run.sh publish renders/motion-m01')
    expect(p2).toContain('Suara pembuat tetap utuh')
    expect(p2).toContain('M01-<slug>.tanpa-subtitle.mp4')
  })

  it('color grading is off unless chosen, and the prompt says so either way', () => {
    expect(defaultMotionOptions().grade).toBe('tanpa')
    expect(normalizeMotionOptions({ grade: 'sepia' as never }).grade).toBe('tanpa')
    const off = motionPrompt(input({ style: 'editorial' }), 'render')
    expect(off).toContain('- Color grading: tanpa, warna rekaman tetap seperti aslinya (jangan di-grade)')
    expect(off).toContain('"grade": null')
    expect(off).toContain('gabung dengan efek visual, tanpa grade')
    const on = motionPrompt(input({ style: 'podcast', grade: 'pakai' }), 'render')
    expect(on).toContain('- Color grading: pakai, grade sinematik pada rekaman saja')
    expect(on).toContain('"grade": {"strength": 0.6}')
    expect(on).toContain('gabung dengan efek visual dan grade')
  })

  it('visual effects: glare, zoom blur and glitch to start, no shake or flash; each one a button, sent to the skill', () => {
    expect(defaultMotionOptions().effects).toEqual(['glare', 'zoomblur', 'glitch'])
    // unknown ids drop, the order follows the list, an empty choice stays empty
    expect(normalizeMotionOptions({ effects: ['kilat', 'nope', 'glare'] as never }).effects).toEqual(['glare', 'kilat'])
    expect(normalizeMotionOptions({ effects: [] }).effects).toEqual([])
    expect(effectsVfx(['glare', 'zoomblur', 'glitch'])).toBe('{"glare": 1, "zoomblur": 1, "glitch": 1, "shake": 0, "flash": 0}')
    const p = motionPrompt(input({ style: 'editorial' }), 'render')
    expect(p).toContain('- Efek visual: glare transisi, zoom blur, glitch (tanpa getar, kilat)')
    expect(p).toContain('"vfx": {"glare": 1, "zoomblur": 1, "glitch": 1, "shake": 0, "flash": 0}')
    const all = motionPrompt(input({ style: 'podcast', effects: ['getar', 'kilat'] }), 'render')
    expect(all).toContain('- Efek visual: getar, kilat (tanpa glare transisi, zoom blur, glitch)')
    expect(all).toContain('"shake": 1, "flash": 1')
  })

  it('the podcast look: hero captions in gold script, a window on cream paper with stickers, the same skill', () => {
    expect(MOTION_STYLES.map(s => s.id)).toEqual(['editorial', 'podcast', 'ui'])
    expect(normalizeMotionOptions({ style: 'podcast' }).style).toBe('podcast')
    const p1 = motionPrompt(input({ style: 'podcast' }), 'rencana')
    expect(p1).toContain('Gaya: podcast, seperti contoh video podcast pembuat')
    expect(p1).toContain('ARAH: GAYA PODCAST')
    expect(p1).toContain('kertas krem')
    expect(p1).toContain('Playfair Display italic')
    expect(p1).toContain(' podcast\n')
    expect(p1).toContain('examples/podcast-demo.json')
    expect(p1).not.toContain('Tulisan raksasa di BELAKANG pembicara')
    expect(p1).not.toContain('Poppins putih tanpa pelat')
    expect(p1).not.toContain('State UI (')
    const p2 = motionPrompt(input({ style: 'podcast' }), 'render')
    expect(p2).toContain('run.sh all renders/motion-m01')
    // no song: the state list is not asked for
    expect(motionMissing({ ...normalizeMotionOptions({ style: 'podcast' }), states: [] }, video)).toBe('')
  })

  it('a plan asked again carries the change; without a post or a song it says so', () => {
    const p = motionPrompt({ ...input({ place: 'rentang', at: 4.5, until: 20 }), postId: null, headline: '', song: null }, 'rencana', 'toggle lebih awal')
    expect(p).toContain('Video motion baru, tanpa post')
    expect(p).toContain('PERUBAHAN YANG DIMINTA')
    expect(p).toContain('toggle lebih awal')
    expect(p).toContain('Lagu: tidak ada')
    expect(p).toContain('rentang 0:04.5–0:20.0 video')
    expect(p).not.toContain('Judul post')
  })
})

describe('the plan and the stages', () => {
  it('reads the plan Claude Code writes, and nothing else', () => {
    const raw = {
      bpm: 119.84,
      beat: 0.5007,
      downbeat: 1.234,
      bars: 7,
      length: 14.02,
      at: 0,
      beats: [{ n: 1, bar: 1, t: 0, state: 'tombol', what: 'kursor masuk' }, { n: 2, t: 0.5, state: 'loader', what: 'klik' }, 'x'],
      notes: ['ok', 3, ''],
    }
    const p = normalizePlan(raw)
    expect(p?.bpm).toBe(119.8)
    expect(p?.downbeat).toBe(1.23)
    expect(p?.beats).toHaveLength(2)
    expect(p?.beats[1]).toMatchObject({ n: 2, bar: 1, t: 0.5, label: 'Loader', what: 'klik' })
    expect(p?.notes).toEqual(['ok'])
    // where the UI is in the video, and how many times the round plays
    expect([p?.at, p?.until, p?.rounds]).toEqual([0, 14.02, 1])
    expect(normalizePlan({ ...raw, until: 58.5, rounds: 4.2 })).toMatchObject({ until: 58.5, rounds: 4 })
    expect(normalizePlan({ ...raw, rounds: 0 })?.rounds).toBe(1)
    expect(normalizePlan({ beats: Array.from({ length: 300 }, (_, k) => ({ n: k + 1, state: 'tombol' })) })?.beats).toHaveLength(256)
    // an editorial plan: segments and no beats
    const ed = normalizePlan({ at: 0, until: 96, segments: [
      { from: 0, to: 7.7, kind: 'A', name: 'pembuka', what: 'nama perusahaan di belakangmu', behind: 'GOOGLE', card: 'Peringatan serius', transition: '' },
      { from: 7.7, to: 12.7, kind: 'B', what: 'bola dunia', transition: 'sapuan lengkung' },
      { from: 5, to: 4, kind: 'A' }, 'x',
    ] })
    expect(ed?.segments.map(g => [g.kind, g.from, g.to])).toEqual([['A', 0, 7.7], ['B', 7.7, 12.7]])
    expect(ed?.segments[0]).toMatchObject({ name: 'pembuka', behind: 'GOOGLE', card: 'Peringatan serius' })
    expect(ed?.length).toBe(12.7)
    expect(ed?.beats).toEqual([])
    expect(normalizePlan(null)).toBeNull()
    expect(normalizePlan({ beats: [] })).toBeNull()
    expect(normalizePlan('rencana')).toBeNull()
  })

  it('reads the stage from the queue\'s pass, the plan and the steps', () => {
    const none: Array<{ key: string; state: string }> = []
    expect(motionStage({ state: 'menunggu', fase: 'rencana' }, none, false, false)).toBe('antre')
    expect(motionStage({ state: 'diterima', fase: 'rencana' }, [{ key: 'naskah', state: 'running' }], false, false)).toBe('rencana')
    expect(motionStage({ state: 'diterima', fase: 'rencana' }, [{ key: 'naskah', state: 'done' }], true, false)).toBe('setuju')
    expect(motionStage({ state: 'menunggu', fase: 'render' }, none, true, false)).toBe('antre')
    expect(motionStage({ state: 'diterima', fase: 'render' }, none, true, false)).toBe('dikerjakan')
    expect(motionStage({ state: 'selesai', fase: 'render' }, none, true, true)).toBe('siap')
    expect(motionStage({ state: 'diterima', fase: 'render' }, [{ key: 'render', state: 'failed' }], true, false)).toBe('gagal')
    expect(motionStage(null, none, false, false)).toBe('hilang')
    expect(motionStage(null, none, false, true)).toBe('siap')
  })

  it('takes the next free motion id and opens the right page', () => {
    expect(nextMotionId(['E01', 'M01', 'M02.json', 'F03', 'studi-yt-x.json'])).toBe('M03')
    expect(nextMotionId([])).toBe('M01')
    expect(motionPage('abc123def')).toBe('/video/abc123def?tab=motion')
    expect(motionPage(SOLO_ID)).toBe('/video/motion')
  })
})

describe('the production queue', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'motion-'))
  const data = join(tmp, 'data')
  const hasil = join(tmp, 'hasil-render')
  let api: typeof import('../server/utils/motion')

  beforeAll(async () => {
    mkdirSync(join(hasil, 'M01'), { recursive: true }) // a motion video made by hand
    mkdirSync(join(hasil, '_antrian'), { recursive: true })
    vi.stubEnv('NUXT_HASIL_DIR', hasil)
    vi.stubGlobal('studioPaths', () => ({ data }))
    vi.stubGlobal('createError', (o: { statusCode: number; message: string }) => Object.assign(new Error(o.message), o))
    api = await import('../server/utils/motion')
  })
  afterAll(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
    rmSync(tmp, { recursive: true, force: true })
  })

  const queued = (id: string) => JSON.parse(readFileSync(join(hasil, '_antrian', `${id}.json`), 'utf8'))
  const taken = (id: string) => writeFileSync(join(hasil, '_antrian', `${id}.json`), JSON.stringify({ ...queued(id), state: 'diterima' })) // what status.py's first `start` does
  const putDraft = (post: string, kind: 'video' | 'lagu', m: MotionMedia) => {
    const d = join(data, 'motion', '_draft', post)
    mkdirSync(d, { recursive: true })
    writeFileSync(join(d, `${kind}.${m.ext}`), 'x')
    writeFileSync(join(d, `${kind}.json`), JSON.stringify(m))
  }
  const post = { id: 'abc123def', headline: 'Sisir kucing' }

  it('refuses without a video, then queues the plan pass with the video and song moved along', async () => {
    await expect(api.requestMotion(post, 'neotivee', defaultMotionOptions())).rejects.toMatchObject({ statusCode: 400 })
    putDraft('abc123def', 'video', video)
    putDraft('abc123def', 'lagu', song)
    const v = await api.requestMotion(post, 'neotivee', defaultMotionOptions())
    expect(v.id).toBe('M02') // M01 is a folder already
    expect(v.stage).toBe('antre')
    expect(v.title).toBe('Motion · Sisir kucing')
    const q = queued('M02')
    expect(q).toMatchObject({ id: 'M02', type: 'produksi', state: 'menunggu', fase: 'rencana', accepted_at: null })
    expect(q.prompt).toBe(v.prompt)
    expect(q.prompt).toContain('FASE 1')
    expect(q.prompt).toContain('/data/motion/M02/video.mp4')
    expect(q.source).toContain('post abc123def')
    expect(existsSync(join(data, 'motion', 'M02', 'video.mp4'))).toBe(true)
    expect(existsSync(join(data, 'motion', 'M02', 'lagu.mp3'))).toBe(true)
    expect((await api.draftMotionMedia('abc123def')).video).toBeNull()
  })

  it('shows the plan for approval, takes a change, and queues the render pass once approved', async () => {
    const dir = join(hasil, 'M02', 'data')
    mkdirSync(dir, { recursive: true })
    taken('M02')
    let [v] = await api.motionViews('abc123def')
    expect(v?.stage).toBe('rencana')
    const plan = { bpm: 120, beat: 0.5, downbeat: 0.4, bars: 7, length: 14, at: 0, beats: [{ n: 1, bar: 1, t: 0, state: 'tombol', what: 'kursor masuk' }] }
    writeFileSync(join(dir, 'rencana.json'), JSON.stringify(plan))
    ;[v] = await api.motionViews('abc123def')
    expect(v?.stage).toBe('setuju')
    expect(v?.plan?.beats[0]?.label).toBe('Tombol')

    // a change to the plan: the plan pass again, and the old plan no longer counts
    await expect(api.reviseMotion('M02', '  ')).rejects.toMatchObject({ statusCode: 400 })
    v = await api.reviseMotion('M02', 'toggle lebih awal')
    expect(v.stage).toBe('antre')
    expect(queued('M02')).toMatchObject({ state: 'menunggu', fase: 'rencana' })
    expect(queued('M02').prompt).toContain('toggle lebih awal')
    taken('M02')
    ;[v] = await api.motionViews('abc123def')
    expect(v?.stage).toBe('rencana')
    const later = new Date(Date.now() + 5000)
    writeFileSync(join(dir, 'rencana.json'), JSON.stringify({ ...plan, notes: ['toggle di ketukan 15'] }))
    utimesSync(join(dir, 'rencana.json'), later, later)
    ;[v] = await api.motionViews('abc123def')
    expect(v?.stage).toBe('setuju')
    expect(v?.plan?.notes).toEqual(['toggle di ketukan 15'])

    // approved: the render pass
    v = await api.approveMotion('M02', 'grafik lebih lama')
    expect([v.stage, v.fase]).toEqual(['antre', 'render'])
    const q = queued('M02')
    expect(q).toMatchObject({ state: 'menunggu', fase: 'render' })
    expect(q.prompt).toContain('FASE 2')
    expect(q.prompt).toContain('grafik lebih lama')
    expect(q.approved_at).toBeTruthy()
    await expect(api.approveMotion('M02')).rejects.toMatchObject({ statusCode: 409 })

    // being made: the pictures checked per beat, then the result
    taken('M02')
    mkdirSync(join(dir, 'pratinjau'), { recursive: true })
    for (const n of ['01', '02', '10']) writeFileSync(join(dir, 'pratinjau', `ketukan-${n}.jpg`), 'jpg')
    ;[v] = await api.motionViews('abc123def')
    expect(v?.stage).toBe('dikerjakan')
    expect(v?.frames).toEqual([1, 2, 10])
    expect(await api.motionBeatFrame('M02', 10)).toBe(join(dir, 'pratinjau', 'ketukan-10.jpg'))
    await expect(api.motionBeatFrame('M02', 3)).rejects.toMatchObject({ statusCode: 404 })
    writeFileSync(join(hasil, '_antrian', 'M02.json'), JSON.stringify({ ...queued('M02'), state: 'selesai' }))
    writeFileSync(join(hasil, 'M02', 'M02-sisir.mp4'), 'x')
    writeFileSync(join(hasil, 'M02', 'M02-sisir.tanpa-subtitle.mp4'), 'x')
    ;[v] = await api.motionViews('abc123def')
    expect(v?.stage).toBe('siap')
    expect(v?.files.map(f => [f.name, f.role])).toEqual([['M02-sisir.mp4', 'video'], ['M02-sisir.tanpa-subtitle.mp4', 'video']])
    expect((await api.motionFile('M02', 'M02-sisir.mp4')).abs).toBe(join(hasil, 'M02', 'M02-sisir.mp4'))
    await expect(api.motionFile('M02', '../_antrian/M02.json')).rejects.toThrow('File tidak ditemukan')
    await expect(api.cancelMotion('M02')).rejects.toMatchObject({ statusCode: 409 })
  })

  it('takes a request back while it waits: the video goes back to the form', async () => {
    putDraft('abc123def', 'video', video)
    const v = await api.requestMotion({ id: 'abc123def', headline: '' }, 'neotivee', defaultMotionOptions())
    expect([v.id, v.title, v.song]).toEqual(['M03', 'Motion · review sisir', null])
    await api.cancelMotion('M03')
    expect(existsSync(join(hasil, '_antrian', 'M03.json'))).toBe(false)
    expect((await api.draftMotionMedia('abc123def')).video?.name).toBe('review sisir.mp4')
    expect((await api.motionViews()).map(x => x.id)).toEqual(['M02'])
    await expect(api.cancelMotion('E03')).rejects.toMatchObject({ statusCode: 404 })
  })

  it('keeps a video without a post under "mandiri"', async () => {
    putDraft(SOLO_ID, 'video', video)
    const v = await api.requestMotion({ id: SOLO_ID, headline: '' }, 'neotivee', defaultMotionOptions())
    expect([v.id, v.postId]).toEqual(['M03', SOLO_ID])
    expect(queued('M03').source).toContain('Video motion baru')
    expect(queued('M03').prompt).toContain('tanpa post')
  })
})
