// The cart video's automatic edit: where the creator speaks (ffmpeg's silencedetect), the edited timeline that cuts
// the silences, subtitles from what is said (Gemini, here a local mock), fact cards moved to their words, and the
// ffmpeg graph that puts it together. With ffmpeg installed, a generated clip with a long pause is cut, evened out,
// subtitled and encoded. How the session upload orders files is in affiliate.test.ts.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import { createServer } from 'node:http'
import type { IncomingMessage, Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { geminiAudioPlan } from '../server/utils/ai'
import type { AiConfig, AiPlan } from '../server/utils/ai'
import { TRANSCRIPT_SYSTEM, detectSpeech, parseSilences, parseTranscript, speechParts, transcribeClip } from '../server/utils/videoAutoEdit'
import { cardSeed, cartArgs, cartPreview, encodeCart, layOverlays, probeClip } from '../server/utils/videoCart'
import { findFfmpeg } from '../server/utils/videoEncode'
import { SUB_Y, VW, cardImage, registerVideoFonts, subtitleImage } from '../server/utils/videoRender'
import { chunkCaptions, clipLength, clipParts, editedCaptions, sourceAt, syncCards, toEdited } from '../shared/video/edit'
import { cartSeconds } from '../shared/video/plan'
import type { Caption, OverlayCard } from '../shared/video/types'
import { root } from './helpers'

const out = join(root, 'test-output', 'video')
const ffmpeg = findFfmpeg()
const ranges = (...r: Array<[number, number]>) => r

/** A generated phone clip: a tone, 1.5 s of silence, a tone again, like talking, pausing, talking (4 s). */
function pauseClip(): string {
  const file = join(out, 'klip-jeda.mp4')
  if (existsSync(file)) return file
  mkdirSync(out, { recursive: true })
  const r = spawnSync(ffmpeg!, [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-f', 'lavfi', '-i', 'testsrc2=size=720x1280:rate=30:duration=4',
    '-f', 'lavfi', '-i', 'aevalsrc=\'if(between(t,1,2.5),0,0.4*sin(2*PI*330*t))\':s=44100:d=4',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', file,
  ], { encoding: 'utf8' })
  if (r.status !== 0) throw new Error(r.stderr)
  return file
}

describe('where the creator speaks', () => {
  it('reads silencedetect\'s report, an open silence running to the end', () => {
    const log = [
      '[silencedetect @ 000001] silence_start: -0.0213',
      '[silencedetect @ 000001] silence_end: 0.82 | silence_duration: 0.84',
      'size=N/A time=00:00:03.00 bitrate=N/A speed= 400x',
      '[silencedetect @ 000001] silence_start: 2.1',
      '[silencedetect @ 000001] silence_end: 3.2 | silence_duration: 1.1',
      '[silencedetect @ 000001] silence_start: 5.5',
    ].join('\n')
    expect(parseSilences(log)).toEqual([[0, 0.82], [2.1, 3.2], [5.5, Infinity]])
    expect(parseSilences('')).toEqual([])
  })

  it('keeps the speech: the empty start and end go, long pauses shrink to a breath, short ones stay', () => {
    // quiet until 0.82, a 1.1 s pause, a 0.4 s pause (kept: speech keeps its rhythm), quiet from 5.5 to the end
    expect(speechParts(6, [[0, 0.82], [2.1, 3.2], [4, 4.4], [5.5, Infinity]])).toEqual([[0.7, 2.22], [3.08, 5.62]])
    // all quiet, or no silence at all: the whole clip stays
    expect(speechParts(3, [[0, Infinity]])).toEqual([[0, 3]])
    expect(speechParts(3, [])).toEqual([[0, 3]])
  })

  it.skipIf(!ffmpeg)('finds the pause in a real clip', async () => {
    const parts = await detectSpeech(ffmpeg!, pauseClip(), 4, true)
    expect(parts).toHaveLength(2)
    expect(parts[0]![0]).toBe(0)
    expect(parts[0]![1]).toBeCloseTo(1.12, 1)
    expect(parts[1]![0]).toBeCloseTo(2.38, 1)
    expect(parts[1]![1]).toBeCloseTo(4, 1)
    // a clip without sound keeps all of it
    expect(await detectSpeech(ffmpeg!, pauseClip(), 4, false)).toEqual([[0, 4]])
  })
})

describe('the edited timeline', () => {
  const clips = [{ seconds: 4, keep: ranges([0.5, 1.5], [2, 3.5]) }, { seconds: 2 }]

  it('measures clips with and without their cut parts', () => {
    expect(clipLength(clips[0]!, true)).toBeCloseTo(2.5)
    expect(clipLength(clips[0]!, false)).toBe(4)
    expect(clipParts(clips[1]!, true)).toEqual([[0, 2]])
    expect(cartSeconds({ clips: clips.map((c, i) => ({ ...c, id: `k${i}`, ext: 'mp4', name: '', width: 1, height: 1, audio: true, hdr: false, bytes: 1 })), auto: { trim: true, loud: true, subs: true } })).toBeCloseTo(4.5)
  })

  it('finds where a moment of the edited video comes from', () => {
    expect(sourceAt(clips, true, 0.2)).toMatchObject({ index: 0 })
    expect(sourceAt(clips, true, 0.2)!.local).toBeCloseTo(0.7)
    expect(sourceAt(clips, true, 1.2)!.local).toBeCloseTo(2.2) // the second part
    expect(sourceAt(clips, true, 2.7)).toMatchObject({ index: 1 })
    expect(sourceAt(clips, true, 2.7)!.local).toBeCloseTo(0.2)
    expect(sourceAt(clips, false, 4.5)!.local).toBeCloseTo(0.5) // untrimmed: plain clip lengths
    expect(sourceAt(clips, true, 99)).toMatchObject({ index: 1, local: 1.95 }) // past the end: the last frame
    expect(sourceAt([], true, 1)).toBeNull()
  })

  it('places a moment of a clip on the edited timeline, or nowhere when it was cut', () => {
    expect(toEdited(clips, true, 0, 2.5)).toBeCloseTo(1.5)
    expect(toEdited(clips, true, 0, 1.8)).toBeNull()
    expect(toEdited(clips, true, 1, 1)).toBeCloseTo(3.5)
    expect(toEdited(clips, false, 1, 1)).toBeCloseTo(5)
  })
})

describe('subtitles and cards', () => {
  it('cuts what is said into pieces of at most four words, sharing the time by length', () => {
    const pieces = chunkCaptions([
      { start: 0, end: 3, text: 'Lagi cari mainan kucing yang bikin dia nggak bosan?' },
      { start: 3.2, end: 3.1, text: 'mundur' }, // ends before it starts: dropped
      { start: 4, end: 5, text: '   ' },
    ])
    expect(pieces.map(p => p.text)).toEqual(['Lagi cari mainan', 'kucing yang bikin', 'dia nggak bosan?'])
    expect(pieces[0]!.start).toBe(0)
    expect(pieces[1]!.start).toBe(pieces[0]!.end)
    expect(pieces[2]!.end).toBeCloseTo(3, 1)
  })

  it('moves subtitles onto the edited timeline, drops what was cut, never shows two at once', () => {
    const clips = [
      { seconds: 4, keep: ranges([0.5, 1.5], [2, 3.5]), words: [{ start: 0.6, end: 1.4, text: 'satu' }, { start: 1.6, end: 1.9, text: 'dipotong' }, { start: 2.2, end: 3, text: 'dua' }] },
      { seconds: 2, words: [{ start: 0.1, end: 0.9, text: 'tiga' }] },
    ]
    expect(editedCaptions(clips, true)).toEqual([
      { start: 0.1, end: 0.9, text: 'satu' },
      { start: 1.2, end: 2, text: 'dua' },
      { start: 2.6, end: 3.4, text: 'tiga' },
    ])
    expect(editedCaptions(clips, false).map(c => c.text)).toEqual(['satu', 'dipotong', 'dua', 'tiga'])
    const overlapping = editedCaptions([{ seconds: 3, words: [{ start: 0, end: 1, text: 'a' }, { start: 0.8, end: 1.5, text: 'b' }] }], false)
    expect(overlapping).toEqual([{ start: 0, end: 0.8, text: 'a' }, { start: 0.8, end: 1.5, text: 'b' }])
  })

  it('moves each card to the moment its words are said, in order, and leaves the others', () => {
    const caps: Caption[] = [
      { start: 0.4, end: 1.2, text: 'Lagi cari mainan' },
      { start: 1.2, end: 2, text: 'kucing interaktif?' },
      { start: 5, end: 6, text: 'Bulunya lembut banget' },
      { start: 8, end: 9, text: 'mainan kucing lagi' },
    ]
    const cards: OverlayCard[] = [
      { text: 'Cari *mainan kucing*?', start: 0, seconds: 2, place: 'atas' },
      { text: 'Bulu *lembut*', start: 3, seconds: 2, place: 'bawah' },
      { text: 'Tidak disebut', start: 7, seconds: 2, place: 'atas' },
      { text: 'Mainan lagi', start: 9.5, seconds: 1, place: 'bawah' },
    ]
    const synced = syncCards(cards, caps)
    expect(synced.map(c => c.start)).toEqual([0.4, 5, 7, 8])
    expect(synced[2]).toBe(cards[2]) // untouched
    expect(syncCards(cards, [])).toEqual(cards)
  })

  it('gives each card time to be read before the next one comes, even when its words come up again at once', () => {
    const caps: Caption[] = [
      { start: 0.1, end: 0.5, text: 'Lagi cari sisir' },
      { start: 0.5, end: 0.9, text: 'bulu kucing?' },
      { start: 2.6, end: 3.7, text: 'Bulu rontoknya kebawa semua' },
    ]
    const cards: OverlayCard[] = [
      { text: 'Cari *sisir bulu kucing*?', start: 0, seconds: 3, place: 'atas' },
      { text: 'Sisir bulu kucing', start: 3, seconds: 5, place: 'bawah' },
    ]
    expect(syncCards(cards, caps).map(c => c.start)).toEqual([0.1, 2.6])
  })

  it('puts subtitles low, or just above a card at the bottom, and fades only the cards', () => {
    registerVideoFonts(join(root, 'public', 'fonts'))
    const cards: OverlayCard[] = [
      { text: 'Ini bukunya', start: 1, seconds: 2, place: 'bawah' },
      { text: 'Bayi gajah *nempel terus*', start: 0, seconds: 1, place: 'atas' },
      { text: 'Sudah habis', start: 6, seconds: 1, place: 'atas' }, // after the end
    ]
    const captions: Caption[] = [
      { start: 0, end: 0.8, text: 'tanpa kartu di bawah' },
      { start: 1.5, end: 2.5, text: 'di atas kartu' },
      { start: 9, end: 10, text: 'kelewat' },
    ]
    const laid = layOverlays(cards, captions, 5)
    expect(laid).toHaveLength(4)
    expect(laid.map(o => o.fade)).toEqual([true, true, false, false])
    const [free, above] = laid.slice(2)
    const freeImg = subtitleImage('tanpa kartu di bawah')
    expect(free!.y).toBe(Math.round(SUB_Y - freeImg.h / 2))
    expect(free!.x).toBe(Math.round((VW - freeImg.w) / 2))
    const card = cardImage('Ini bukunya', 'bawah', cardSeed(cards[0]!, 0))
    expect(above!.y + subtitleImage('di atas kartu').h).toBeLessThanOrEqual(card.top - 27)
    expect([above!.start, above!.end]).toEqual([1.5, 2.5])
  })

  it('shows a subtitle in the preview only while it is said', async () => {
    registerVideoFonts(join(root, 'public', 'fonts'))
    const caps: Caption[] = [{ start: 0.5, end: 1.5, text: 'halo semua' }]
    const none = await cartPreview(null, [], [], 1, 3, 270)
    expect((await cartPreview(null, [], caps, 1, 3, 270)).equals(none)).toBe(false)
    expect((await cartPreview(null, [], caps, 2, 3, 270)).equals(none)).toBe(true)
  })
})

describe('the edit in ffmpeg', () => {
  it('trims the kept parts out of each clip, joins them, and evens the sound', () => {
    const args = cartArgs(
      [
        { file: 'a.mp4', seconds: 6, audio: true, hdr: false, parts: ranges([0.7, 2.22], [3.08, 5.62]) },
        { file: 'b.mov', seconds: 2, audio: false, hdr: false, parts: ranges([0.2, 1.4]) },
        { file: 'c.mp4', seconds: 3, audio: true, hdr: false, parts: ranges([0, 3]) },
      ],
      [{ png: 's.png', x: 100, y: 1100, start: 1, end: 2, fade: false }],
      'out.mp4',
      false,
      true,
    )
    const graph = args[args.indexOf('-filter_complex') + 1]!
    expect(graph).toContain('split=2[vs0_0][vs0_1]')
    expect(graph).toContain('asplit=2[as0_0][as0_1]')
    expect(graph).toContain('[vs0_1]trim=start=3.080:end=5.620,setpts=PTS-STARTPTS[v0_1]')
    expect(graph).toContain('[as0_0]atrim=start=0.700:end=2.220,asetpts=PTS-STARTPTS[a0_0]')
    // a clip without sound gets silence as long as its part
    expect(graph).toContain('anullsrc=r=44100:cl=stereo,atrim=duration=1.200[a1_0]')
    // a clip kept whole is not cut
    expect(graph).not.toContain('[vs2_0]')
    expect(graph).toContain('concat=n=4:v=1:a=1[vc][ac]')
    expect(graph).toContain('[ac]loudnorm=I=-14:TP=-1.5:LRA=11')
    const maps = args.flatMap((a, i) => (a === '-map' ? [args[i + 1]] : []))
    expect(maps).toEqual(['[o0]', '[al]'])
    // subtitles come and go without fading
    expect(graph).not.toContain('fade=t=in')
  })

  it.skipIf(!ffmpeg)('cuts the long pause out of a real clip, evens the sound and draws subtitles and a card', async () => {
    registerVideoFonts(join(root, 'public', 'fonts'))
    const clip = pauseClip()
    const info = probeClip(ffmpeg!, clip)
    expect(info).toMatchObject({ video: true, audio: true, width: 720, height: 1280 })
    const parts = await detectSpeech(ffmpeg!, clip, info.seconds, info.audio)
    const kept = parts.reduce((a, [s, e]) => a + (e - s), 0)
    expect(kept).toBeGreaterThan(2.5)
    expect(kept).toBeLessThan(3)

    const file = join(out, 'keranjang-edit.mp4')
    const seen: number[] = []
    const secs = await encodeCart(ffmpeg!, [{ file: clip, seconds: info.seconds, audio: true, hdr: false, parts }], [
      { text: 'Cari *mainan kucing*?', start: 0.1, seconds: 1.5, place: 'atas' },
    ], file, p => seen.push(p), { captions: [{ start: 0.2, end: 1, text: 'lagi cari mainan' }, { start: 1.3, end: 2.4, text: 'ini dia' }], loud: true })
    expect(secs).toBeCloseTo(kept, 2)
    expect(seen.at(-1)).toBe(1)
    const probe = spawnSync(ffmpeg!, ['-hide_banner', '-i', file], { encoding: 'utf8' }).stderr
    const dur = /Duration: 00:00:(\d+\.\d+)/.exec(probe)
    expect(Number(dur?.[1])).toBeCloseTo(kept, 0)
    expect(probe).toMatch(/Video: h264.*1080x1920/)
    expect(probe).toMatch(/Audio: aac/)
    // about as loud as TikTok videos: -14 LUFS, give or take (a short tone is a hard case for loudnorm)
    const loud = spawnSync(ffmpeg!, ['-hide_banner', '-nostats', '-i', file, '-af', 'ebur128=framelog=quiet', '-f', 'null', '-'], { encoding: 'utf8' }).stderr
    const lufs = Number(/I:\s+(-?[\d.]+) LUFS/.exec(loud.slice(loud.lastIndexOf('Summary')))?.[1])
    expect(lufs).toBeGreaterThan(-18)
    expect(lufs).toBeLessThan(-10)
  }, 120_000)
})

interface Seen { url: string; headers: IncomingMessage['headers']; body: any }

describe('subtitles from what is said (Gemini, mocked)', () => {
  const seen: Seen[] = []
  let server: Server
  let base = ''
  const keyBefore = process.env.GEMINI_API_KEY

  beforeAll(async () => {
    server = createServer((req, res) => {
      let raw = ''
      req.on('data', c => (raw += c))
      req.on('end', () => {
        seen.push({ url: req.url ?? '', headers: req.headers, body: raw ? JSON.parse(raw) : null })
        if (req.url !== '/gemini/models/gemini-dengar:generateContent') {
          res.writeHead(404, { 'content-type': 'application/json' })
          return res.end('{"error":{"message":"unknown model"}}')
        }
        const answer = {
          segments: [
            { start: 0.1, end: 0.9, text: 'Lagi cari mainan kucing interaktif?' },
            { start: 2.6, end: 3.4, text: 'Ini dia.' },
            { start: 9, end: 10, text: 'di luar klip' },
          ],
        }
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(answer) }] }, finishReason: 'STOP' }] }))
      })
    })
    await new Promise<void>(r => server.listen(0, '127.0.0.1', r))
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
    process.env.GEMINI_API_KEY = 'test-gemini-key'
  })

  afterAll(async () => {
    if (keyBefore === undefined) delete process.env.GEMINI_API_KEY
    else process.env.GEMINI_API_KEY = keyBefore
    await new Promise(r => server.close(r))
  })

  it('listens with Gemini only (the one service that hears audio), on its default model', () => {
    const cfg: AiConfig = { aiModel: 'claude-x', aiEffort: 'medium', geminiModel: 'gemini-cepat', geminiBaseUrl: 'https://g.example/v1beta//', nvidiaModel: 'n/m', nvidiaBaseUrl: 'https://n.example/v1' }
    expect(geminiAudioPlan(cfg, () => false)).toBeNull()
    expect(geminiAudioPlan(cfg, p => p !== 'gemini')).toBeNull()
    expect(geminiAudioPlan(cfg, p => p === 'gemini')).toEqual({ provider: 'gemini', model: 'gemini-cepat', effort: 'low', baseUrl: 'https://g.example/v1beta' })
  })

  it('reads the transcript out of an answer: inside the clip, in time order, no emoji', () => {
    const fenced = '```json\n{"segments": [{"start": 2, "end": 2.5, "text": "dua"}, {"start": 0.2, "end": 0.8, "text": "satu 🙂"}, '
      + '{"start": "x", "end": 1, "text": "rusak"}, {"start": 3.8, "end": 5, "text": "akhir"}]}\n```'
    expect(parseTranscript(fenced, 4)).toEqual([
      { start: 0.2, end: 0.8, text: 'satu' },
      { start: 2, end: 2.5, text: 'dua' },
      { start: 3.8, end: 4, text: 'akhir' },
    ])
    expect(parseTranscript('{"segments": []}', 4)).toEqual([])
    expect(parseTranscript('{}', 4)).toEqual([])
  })

  it.skipIf(!ffmpeg)('sends the clip\'s sound as a small MP3 and cuts the timed transcript into subtitles', async () => {
    seen.length = 0
    const plan: AiPlan = { provider: 'gemini', model: 'gemini-dengar', effort: 'low', baseUrl: `${base}/gemini` }
    const words = await transcribeClip(ffmpeg!, pauseClip(), 4, plan)
    expect(seen).toHaveLength(1)
    const req = seen[0]!
    expect(req.headers['x-goog-api-key']).toBe('test-gemini-key')
    const [audio, text] = req.body.contents[0].parts
    expect(audio.inlineData.mimeType).toBe('audio/mp3')
    const mp3 = Buffer.from(audio.inlineData.data, 'base64')
    expect(mp3.length).toBeGreaterThan(5_000)
    expect(mp3.length).toBeLessThan(60_000) // mono at 48 kb/s: about 6 KB a second
    const id3 = mp3.subarray(0, 3).toString('latin1') === 'ID3'
    const frameSync = mp3[0] === 0xff && ((mp3[1] ?? 0) & 0xe0) === 0xe0
    expect(id3 || frameSync).toBe(true)
    expect(text.text).toBe('Durasi audio: 4.0 detik.')
    expect(req.body.systemInstruction.parts[0].text).toBe(TRANSCRIPT_SYSTEM)
    expect(req.body.generationConfig.responseMimeType).toBe('application/json')
    expect(req.body.generationConfig.responseJsonSchema.required).toEqual(['segments'])
    expect(words).toEqual([
      { start: 0.1, end: 0.48, text: 'Lagi cari mainan' },
      { start: 0.48, end: 0.9, text: 'kucing interaktif?' },
      { start: 2.6, end: 3.4, text: 'Ini dia.' },
    ])
    // a model name that is not one is never put in the URL
    await expect(transcribeClip(ffmpeg!, pauseClip(), 4, { ...plan, model: 'models/../../lain' })).rejects.toThrow(/tidak valid/)
    expect(seen).toHaveLength(1)
  }, 120_000)
})
