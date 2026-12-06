// The cart video's timeline as a video editor has it: segments of clips at a speed and a volume, split, trimmed,
// moved; subtitles following them; the ffmpeg graph with speed, volume and music; and, with ffmpeg installed, a
// real render of an edited timeline plus the editor's light copies and frame strips.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { loadImage } from '@napi-rs/canvas'
import { describe, expect, it } from 'vitest'
import { cartArgs, clipInSeconds, encodeCart, probeClip, tempoChain } from '../server/utils/videoCart'
import { findFfmpeg } from '../server/utils/videoEncode'
import { ensureProxy, ensureStrip } from '../server/utils/videoMedia'
import { registerVideoFonts } from '../server/utils/videoRender'
import { cartSeconds, normalizeCart, normalizeMusic } from '../shared/video/plan'
import {
  MIN_SEGMENT, STRIP_H, STRIP_W, autoSegments, captionsOn, duplicateSegment, insertClip, insertIndexAt, moveSegment, normalizeEdit, normalizeMarks,
  removeSegment, segmentAt, segmentStarts, segmentsOf, snapTime, splitAt, stripFrames, timecode, timelineLength, toggleMark, trimAtPlayhead,
  trimSegment, tuneSegment,
} from '../shared/video/timeline'
import { normalizeTracks } from '../shared/video/plan'
import type { Clip, Segment } from '../shared/video/types'
import { root } from './helpers'

const out = join(root, 'test-output', 'video')
const ffmpeg = findFfmpeg()

const clip = (id: string, seconds: number, extra: Partial<Clip> = {}): Clip => ({ id, ext: 'mp4', name: `${id}.mp4`, seconds, width: 720, height: 1280, audio: true, hdr: false, bytes: 1, ...extra })
const seg = (id: string, c: string, from: number, to: number, speed = 1, volume = 1): Segment => ({ id, clip: c, from, to, speed, volume })

describe('the timeline before any editing', () => {
  it('follows the clips, whole or their speech parts', () => {
    const clips = [clip('a', 4, { keep: [[0.5, 1.5], [2, 3.5]] }), clip('b', 2)]
    expect(autoSegments(clips, false).map(s => [s.clip, s.from, s.to])).toEqual([['a', 0, 4], ['b', 0, 2]])
    expect(autoSegments(clips, true).map(s => [s.clip, s.from, s.to])).toEqual([['a', 0.5, 1.5], ['a', 2, 3.5], ['b', 0, 2]])
    expect(cartSeconds({ clips, auto: { trim: true } })).toBe(4.5)
  })

  it('uses the edited timeline once there is one, leaving out clips that are gone', () => {
    const clips = [clip('a', 4), clip('b', 2)]
    const edit = { segments: [seg('x', 'b', 0, 2), seg('y', 'gone', 0, 1), seg('z', 'a', 1, 3, 2)] }
    expect(segmentsOf({ clips, auto: { trim: false }, edit }).map(s => s.id)).toEqual(['x', 'z'])
    // 2 s of b, then 2 s of a at double speed = 1 s
    expect(cartSeconds({ clips, auto: { trim: false }, edit })).toBe(3)
  })
})

describe('editing the timeline', () => {
  const segs = [seg('a1', 'a', 0, 4), seg('b1', 'b', 1, 3, 2)] // 4 s, then 1 s at 2×

  it('finds what plays at a moment, speed included', () => {
    expect(segmentStarts(segs)).toEqual([0, 4])
    expect(segmentAt(segs, 1.5)).toMatchObject({ index: 0, local: 1.5 })
    expect(segmentAt(segs, 4.5)).toMatchObject({ index: 1, start: 4, local: 2 }) // half a second at 2× = 1 s of clip
    expect(segmentAt(segs, 99)).toMatchObject({ index: 1 })
    expect(segmentAt([], 1)).toBeNull()
    expect(timelineLength(segs)).toBe(5)
  })

  it('splits at the playhead, but not right at an edge', () => {
    const two = splitAt(segs, 2.5)
    expect(two.map(s => [s.clip, s.from, s.to])).toEqual([['a', 0, 2.5], ['a', 2.5, 4], ['b', 1, 3]])
    expect(two[1]!.id).not.toBe(two[0]!.id)
    expect(timelineLength(two)).toBe(5)
    expect(splitAt(segs, 0.1)).toBe(segs)
    expect(splitAt(segs, 4 - MIN_SEGMENT / 2)).toBe(segs)
  })

  it('trims within the clip and keeps a minimum length', () => {
    expect(trimSegment(segs, 0, 'start', 1.2, 4)[0]).toMatchObject({ from: 1.2, to: 4 })
    expect(trimSegment(segs, 0, 'start', 3.99, 4)[0]).toMatchObject({ from: 3.8 })
    expect(trimSegment(segs, 0, 'start', -2, 4)[0]).toMatchObject({ from: 0 })
    expect(trimSegment(segs, 1, 'end', 9, 3)[1]).toMatchObject({ to: 3 })
    expect(trimSegment(segs, 1, 'end', 0, 3)[1]).toMatchObject({ to: 1.2 })
  })

  it('moves, removes, and changes speed and volume within limits', () => {
    expect(moveSegment(segs, 0, 1).map(s => s.id)).toEqual(['b1', 'a1'])
    expect(moveSegment(segs, 1, 0).map(s => s.id)).toEqual(['b1', 'a1'])
    expect(moveSegment(segs, 0, 0)).toBe(segs)
    expect(removeSegment(segs, 0).map(s => s.id)).toEqual(['b1'])
    expect(tuneSegment(segs, 0, { speed: 9, volume: -1 })[0]).toMatchObject({ speed: 4, volume: 0 })
    expect(tuneSegment(segs, 0, { volume: 1.5 })[0]).toMatchObject({ speed: 1, volume: 1.5 })
  })

  it('puts the subtitles where their segment plays them, sped up and reordered', () => {
    const clips = [
      { id: 'a', words: [{ start: 0.2, end: 0.8, text: 'satu' }, { start: 2.2, end: 2.8, text: 'dua' }] },
      { id: 'b', words: [{ start: 1.4, end: 2.0, text: 'tiga' }, { start: 0.1, end: 0.5, text: 'dipotong' }] },
    ]
    // b's 1–3 at 2× first (1 s), then a's 2–4 (2 s): "dipotong" is outside b's piece, "satu" outside a's
    const caps = captionsOn([seg('b', 'b', 1, 3, 2), seg('a', 'a', 2, 4)], clips)
    expect(caps).toEqual([{ start: 0.2, end: 0.5, text: 'tiga' }, { start: 1.2, end: 1.8, text: 'dua' }])
  })

  it('cleans a stored timeline: known clips, inside them, sane numbers, unique ids', () => {
    const clips = [clip('a', 4), clip('b', 2)]
    const edit = normalizeEdit({
      segments: [
        { id: 'x', clip: 'a', from: -1, to: 99, speed: 10, volume: 5 },
        { id: 'x', clip: 'b', from: 1.95, to: 1.96 },
        { id: 'y', clip: 'nope', from: 0, to: 1 },
        'junk',
      ],
    }, clips)!
    expect(edit.segments).toHaveLength(2)
    expect(edit.segments[0]).toMatchObject({ clip: 'a', from: 0, to: 4, speed: 4, volume: 2 })
    expect(edit.segments[1]!.id).not.toBe('x')
    expect(edit.segments[1]!.to - edit.segments[1]!.from).toBeGreaterThanOrEqual(MIN_SEGMENT - 0.001)
    expect(normalizeEdit({ segments: [] }, clips)).toBeNull()
    expect(normalizeEdit(null, clips)).toBeNull()
    // a cart read from disk keeps both
    const cart = normalizeCart({ clips: clips.map(c => ({ ...c, id: `${c.id}1234567` })), edit: { segments: [{ id: 's1', clip: 'a1234567', from: 1, to: 2, speed: 1, volume: 1 }] }, music: { id: 'abcdef0123456789', ext: 'mp3', name: 'lagu.mp3', seconds: 30, volume: 9 } } as never)
    expect(cart.edit?.segments).toHaveLength(1)
    expect(cart.music).toMatchObject({ ext: 'mp3', volume: 1.5 })
    expect(normalizeMusic({ id: '../x', ext: 'mp3', seconds: 3 })).toBeNull()
    expect(normalizeMusic({ id: 'abcdef0123456789', ext: 'exe', seconds: 3 })).toBeNull()
  })
})

describe('a video editor\'s tools', () => {
  const segs = [seg('a1', 'a', 0, 4), seg('b1', 'b', 1, 3, 2)] // 4 s, then 1 s at 2×

  it('deletes left or right of the playhead and puts the playhead at the cut (Q / W)', () => {
    const left = trimAtPlayhead(segs, 1.5, 'left')!
    expect(left.segs[0]).toMatchObject({ from: 1.5, to: 4 })
    expect(left.t).toBe(0)
    const right = trimAtPlayhead(segs, 1.5, 'right')!
    expect(right.segs[0]).toMatchObject({ from: 0, to: 1.5 })
    expect(right.t).toBe(1.5)
    // in the sped-up segment: half a second of video is a second of clip
    expect(trimAtPlayhead(segs, 4.5, 'left')!.segs[1]).toMatchObject({ from: 2, to: 3 })
    expect(trimAtPlayhead(segs, 4.5, 'right')!).toMatchObject({ t: 4.5 })
    // on an edge there is nothing to cut
    expect(trimAtPlayhead(segs, 0, 'left')).toBeNull()
    expect(trimAtPlayhead([], 1, 'right')).toBeNull()
  })

  it('duplicates a segment right after it, and puts a clip in at a boundary', () => {
    const two = duplicateSegment(segs, 0)
    expect(two.map(s => s.clip)).toEqual(['a', 'a', 'b'])
    expect(two[1]!.id).not.toBe('a1')
    const clips = [clip('c', 3, { keep: [[0.5, 1], [2, 2.8]] })]
    expect(insertClip(segs, 1, clips[0]!, false).map(s => [s.clip, s.from, s.to])).toEqual([['a', 0, 4], ['c', 0, 3], ['b', 1, 3]])
    expect(insertClip(segs, 9, clips[0]!, true).map(s => s.clip)).toEqual(['a', 'b', 'c', 'c'])
    // dropped at 4.2 s: nearest boundary is the second segment's start
    expect(insertIndexAt(segs, 4.2)).toBe(1)
    expect(insertIndexAt(segs, 4.9)).toBe(2)
    expect(insertIndexAt(segs, 0.4)).toBe(0)
  })

  it('mirrors a segment, and keeps it through saving', () => {
    const flipped = tuneSegment(segs, 0, { flip: true })
    expect(flipped[0]!.flip).toBe(true)
    expect(tuneSegment(flipped, 0, { flip: false })[0]).not.toHaveProperty('flip')
    expect(normalizeEdit({ segments: flipped }, [clip('a', 4), clip('b', 3)])!.segments[0]!.flip).toBe(true)
    expect(normalizeEdit({ segments: [{ ...segs[0], flip: 'yes' }] }, [clip('a', 4)])!.segments[0]).not.toHaveProperty('flip')
  })

  it('keeps markers tidy, toggles one with M, snaps, and shows a timecode', () => {
    expect(normalizeMarks([3, -1, 2.004, 2, 'x', 9999])).toEqual([0, 2, 3, 3600])
    expect(toggleMark([1, 2], 2.05)).toEqual([1])
    expect(toggleMark([1, 2], 3)).toEqual([1, 2, 3])
    expect(snapTime(2.04, [1, 2, 3], 0.1)).toBe(2)
    expect(snapTime(2.5, [1, 2, 3], 0.1)).toBe(2.5)
    expect(timecode(7.1)).toBe('00:00:07:03')
    expect(timecode(3725.5)).toBe('01:02:05:15')
  })

  it('stores the lanes switched off, all on unless said otherwise', () => {
    expect(normalizeTracks(undefined)).toEqual({ videoMuted: false, musicMuted: false, textHidden: false })
    expect(normalizeTracks({ musicMuted: true, textHidden: 'yes' })).toEqual({ videoMuted: false, musicMuted: true, textHidden: false })
  })
})

describe('the edit in ffmpeg', () => {
  it('mirrors a segment with hflip', () => {
    const args = cartArgs([{ file: 'a.mp4', seconds: 4, audio: true, hdr: false, parts: [[0, 4]], flip: true }], [], 'out.mp4', false)
    const graph = args[args.indexOf('-filter_complex') + 1]!
    expect(graph).toContain('setsar=1,hflip,fps=30')
  })

  it('chains atempo within 0.5–2 for any speed', () => {
    expect(tempoChain(1)).toBe('')
    expect(tempoChain(2)).toBe(',atempo=2.0000')
    expect(tempoChain(4)).toBe(',atempo=2,atempo=2.0000')
    expect(tempoChain(0.25)).toBe(',atempo=0.5,atempo=0.5000')
    expect(clipInSeconds({ file: 'a', seconds: 10, audio: true, hdr: false, parts: [[2, 6]], speed: 2 })).toBe(2)
  })

  it('speeds up, turns down and mixes music under the voice', () => {
    const args = cartArgs(
      [
        { file: 'a.mp4', seconds: 6, audio: true, hdr: false, parts: [[1, 5]], speed: 2, volume: 0.5 },
        { file: 'b.mov', seconds: 2, audio: false, hdr: false, parts: [[0, 2]], speed: 0.5 },
        { file: 'c.mp4', seconds: 3, audio: true, hdr: false, parts: [[0, 3]] },
      ],
      [{ png: 'k.png', x: 0, y: 0, start: 0, end: 1, fade: true }],
      'out.mp4', false, true, { file: 'lagu.mp3', volume: 0.25, total: 9 },
    )
    const graph = args[args.indexOf('-filter_complex') + 1]!
    expect(graph).toContain('trim=start=1.000:end=5.000,setpts=PTS-STARTPTS,setpts=PTS/2.0000,fps=30[v0_0]')
    expect(graph).toContain('asetpts=PTS-STARTPTS,atempo=2.0000,volume=0.500[a0_0]')
    // a clip without sound at half speed: twice as much silence
    expect(graph).toContain('anullsrc=r=44100:cl=stereo,atrim=duration=4.000[a1_0]')
    // the plain clip stays uncut
    expect(graph).toContain('[2:v]scale=')
    expect(graph).not.toContain('[vs2_0]')
    // music: the fourth input, looped, cut to the video, faded, under the voice, then evened out
    const i = args.indexOf('lagu.mp3')
    expect(args.slice(i - 3, i + 1)).toEqual(['-stream_loop', '-1', '-i', 'lagu.mp3'])
    expect(graph).toContain('[3:a]aresample=44100')
    expect(graph).toContain('atrim=duration=9.000')
    expect(graph).toContain('afade=t=out:st=7.50:d=1.5[mus]')
    expect(graph).toContain('[ac][mus]amix=inputs=2:duration=first:dropout_transition=0:normalize=0[am]')
    expect(graph).toContain('[am]loudnorm=I=-14')
    // the card is the fifth input
    expect(graph).toContain('[4:v]format=rgba')
  })

  it.skipIf(!ffmpeg)('renders an edited timeline: reordered, sped up, with music; and makes the editor\'s copies', async () => {
    mkdirSync(out, { recursive: true })
    registerVideoFonts(join(root, 'public', 'fonts'))
    const a = join(out, 'tl-a.mp4')
    const b = join(out, 'tl-b.mp4')
    const music = join(out, 'tl-musik.wav')
    spawnSync(ffmpeg!, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=720x1280:rate=30:duration=4', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', a])
    spawnSync(ffmpeg!, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=25:duration=3', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', b])
    spawnSync(ffmpeg!, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=660:duration=2', music])
    const pa = probeClip(ffmpeg!, a)
    const pb = probeClip(ffmpeg!, b)
    // b's last 2 s first, then a's 0–4 at 2× (2 s): 4 s in all
    const segs = [seg('1', 'b', 1, 3), seg('2', 'a', 0, 4, 2, 0.8)]
    const files: Record<string, { file: string; p: ReturnType<typeof probeClip> }> = { a: { file: a, p: pa }, b: { file: b, p: pb } }
    const clips = segs.map(s => ({ file: files[s.clip]!.file, seconds: files[s.clip]!.p.seconds, audio: files[s.clip]!.p.audio, hdr: false, parts: [[s.from, s.to]] as Array<[number, number]>, speed: s.speed, volume: s.volume }))
    const file = join(out, 'keranjang-timeline.mp4')
    const secs = await encodeCart(ffmpeg!, clips, [{ text: 'Belah, *urutkan*, percepat', start: 0.2, seconds: 1.5, place: 'atas' }], file, () => undefined, { loud: true, music: { file: music, volume: 0.3 } })
    expect(secs).toBeCloseTo(4, 2)
    const probe = spawnSync(ffmpeg!, ['-hide_banner', '-i', file], { encoding: 'utf8' }).stderr
    const dur = Number(/Duration: 00:00:(\d+\.\d+)/.exec(probe)?.[1])
    expect(dur).toBeGreaterThan(3.8)
    expect(dur).toBeLessThan(4.3)
    expect(probe).toMatch(/Video: h264.*1080x1920/)
    expect(probe).toMatch(/Audio: aac/)

    // the editor's light copy and frame strip
    const proxy = join(out, 'tl-a.proxy.mp4')
    const strip = join(out, 'tl-a.strip.jpg')
    rmSync(proxy, { force: true })
    rmSync(strip, { force: true })
    const [p1, p2] = await Promise.all([ensureProxy(ffmpeg!, a, proxy, { hdr: false, audio: true }), ensureProxy(ffmpeg!, a, proxy, { hdr: false, audio: true })])
    expect(p1).toBe(proxy)
    expect(p2).toBe(proxy)
    expect(probeClip(ffmpeg!, proxy)).toMatchObject({ video: true, width: 540, height: 960, audio: true })
    await ensureStrip(ffmpeg!, b, strip, { hdr: false, seconds: pb.seconds })
    expect(existsSync(strip)).toBe(true)
    const img = await loadImage(strip)
    expect([img.width, img.height]).toEqual([STRIP_W * stripFrames(pb.seconds), STRIP_H])
  }, 120_000)
})
