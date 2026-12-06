// The cart video's timeline, as a video editor has it: segments in order, each a piece of one clip (from, to: the
// clip's own seconds) played at a speed and a volume. Until the creator edits it, it follows the clips (with
// "Potong jeda", only their speech parts); the first split, trim, move, speed or volume change writes it down.
// Pure: the editor's timeline and player, the preview frames, the subtitles and the render share it.
import { clipParts } from './edit'
import type { Caption, CartEdit, CartVideo, Clip, Segment } from './types'

export const MIN_SEGMENT = 0.2 // seconds of clip a segment keeps at least

/** What is chosen on the editor's timeline: a segment, a card, or the music. */
export type TimelinePick = { kind: 'seg' | 'card'; i: number } | { kind: 'music'; i: 0 } | null
export const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2] as const
export const MAX_SEGMENTS = 60

const r3 = (n: number) => Math.round(n * 1000) / 1000
const r2 = (n: number) => Math.round(n * 100) / 100
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

let seq = 0
export function segmentId(): string {
  seq = (seq + 1) % 1e6
  return `s${Date.now().toString(36)}${seq.toString(36)}`
}

type ClipTime = Pick<Clip, 'id' | 'seconds' | 'keep'>

/** The segments the clips give before any editing: each clip whole, or its speech parts when trimming is on. */
export function autoSegments(clips: ClipTime[], trim: boolean): Segment[] {
  return clips.flatMap(c => clipParts(c, trim).map(([a, b], k): Segment => ({ id: `${c.id}-${k}`, clip: c.id, from: a, to: b, speed: 1, volume: 1 })))
}

/** The timeline of a cart video: the edited one, else the one the clips give. */
export function segmentsOf(cart: { clips: ClipTime[]; auto?: Pick<CartVideo['auto'], 'trim'>; edit?: CartEdit | null }): Segment[] {
  if (!cart.edit) return autoSegments(cart.clips, cart.auto?.trim ?? false)
  const ids = new Set(cart.clips.map(c => c.id))
  return cart.edit.segments.filter(s => ids.has(s.clip))
}

/** Seconds a segment lasts in the video. */
export const segmentLength = (s: Pick<Segment, 'from' | 'to' | 'speed'>) => (s.to - s.from) / s.speed

export function timelineLength(segs: Segment[]): number {
  return r2(segs.reduce((a, s) => a + segmentLength(s), 0))
}

/** When each segment starts in the video. */
export function segmentStarts(segs: Segment[]): number[] {
  let t = 0
  return segs.map((s) => {
    const at = t
    t += segmentLength(s)
    return at
  })
}

/** The segment playing at moment t of the video, where it starts, and the clip's own time shown there. */
export function segmentAt(segs: Segment[], t: number): { seg: Segment; index: number; start: number; local: number } | null {
  let start = 0
  for (const [index, seg] of segs.entries()) {
    const len = segmentLength(seg)
    if (t < start + len) return { seg, index, start, local: seg.from + Math.max(0, t - start) * seg.speed }
    start += len
  }
  const last = segs[segs.length - 1]
  if (!last) return null
  return { seg: last, index: segs.length - 1, start: start - segmentLength(last), local: Math.max(last.from, last.to - 0.05) }
}

/** Cut the segment under moment t in two (not within MIN_SEGMENT of its ends). */
export function splitAt(segs: Segment[], t: number): Segment[] {
  const at = segmentAt(segs, t)
  if (!at) return segs
  const { seg, index, local } = at
  if (local - seg.from < MIN_SEGMENT || seg.to - local < MIN_SEGMENT) return segs
  const a: Segment = { ...seg, to: r3(local) }
  const b: Segment = { ...seg, id: segmentId(), from: r3(local) }
  return [...segs.slice(0, index), a, b, ...segs.slice(index + 1)]
}

/** A segment's start or end moved to another moment of its clip. */
export function trimSegment(segs: Segment[], index: number, edge: 'start' | 'end', clipTime: number, clipSeconds: number): Segment[] {
  const s = segs[index]
  if (!s) return segs
  const next: Segment = edge === 'start'
    ? { ...s, from: r3(clamp(clipTime, 0, s.to - MIN_SEGMENT)) }
    : { ...s, to: r3(clamp(clipTime, s.from + MIN_SEGMENT, clipSeconds)) }
  return segs.map((x, i) => (i === index ? next : x))
}

/** A segment taken from one place in the order and put at another. */
export function moveSegment(segs: Segment[], from: number, to: number): Segment[] {
  if (from === to || !segs[from]) return segs
  const out = [...segs]
  const [s] = out.splice(from, 1) as [Segment]
  out.splice(clamp(to, 0, out.length), 0, s)
  return out
}

export function removeSegment(segs: Segment[], index: number): Segment[] {
  return segs.filter((_, i) => i !== index)
}

/** A segment's speed, volume or mirroring. */
export function tuneSegment(segs: Segment[], index: number, p: Partial<Pick<Segment, 'speed' | 'volume' | 'flip'>>): Segment[] {
  return segs.map((s, i) => {
    if (i !== index) return s
    const next: Segment = { ...s, ...(p.speed !== undefined ? { speed: clamp(p.speed, 0.25, 4) } : {}), ...(p.volume !== undefined ? { volume: clamp(p.volume, 0, 2) } : {}) }
    if (p.flip !== undefined) {
      if (p.flip) next.flip = true
      else delete next.flip
    }
    return next
  })
}

/**
 * Delete left or right of the playhead (Q / W in video editors): the segment under moment t loses what plays
 * before it, or after it; the timeline closes up. Also where the playhead lands: at the cut. Null when the playhead
 * sits too close to the segment's edge to cut anything.
 */
export function trimAtPlayhead(segs: Segment[], t: number, side: 'left' | 'right'): { segs: Segment[]; t: number } | null {
  const at = segmentAt(segs, t)
  if (!at) return null
  const { seg, index, start, local } = at
  if (side === 'left') {
    if (local - seg.from < 0.02 || seg.to - local < MIN_SEGMENT) return null
    return { segs: segs.map((s, i) => (i === index ? { ...s, from: r3(local) } : s)), t: r2(start) }
  }
  if (seg.to - local < 0.02 || local - seg.from < MIN_SEGMENT) return null
  return { segs: segs.map((s, i) => (i === index ? { ...s, to: r3(local) } : s)), t: r2(start + (local - seg.from) / seg.speed) }
}

/** A copy of a segment right after it. */
export function duplicateSegment(segs: Segment[], index: number): Segment[] {
  const s = segs[index]
  if (!s || segs.length >= MAX_SEGMENTS) return segs
  return [...segs.slice(0, index + 1), { ...s, id: segmentId() }, ...segs.slice(index + 1)]
}

/** A clip from the media put into the timeline at `index` (whole, or its speech parts when trimming is on). */
export function insertClip(segs: Segment[], index: number, clip: ClipTime, trim: boolean): Segment[] {
  const add = autoSegments([clip], trim).map(s => ({ ...s, id: segmentId() }))
  const room = Math.max(0, MAX_SEGMENTS - segs.length)
  const at = clamp(index, 0, segs.length)
  return [...segs.slice(0, at), ...add.slice(0, room), ...segs.slice(at)]
}

/** The segment boundary nearest to moment t: where a clip dropped there goes in. */
export function insertIndexAt(segs: Segment[], t: number): number {
  const starts = segmentStarts(segs)
  let best = segs.length
  let gap = Number.POSITIVE_INFINITY
  for (let i = 0; i <= segs.length; i++) {
    const at = i < segs.length ? (starts[i] ?? 0) : timelineLength(segs)
    if (Math.abs(at - t) < gap) {
      gap = Math.abs(at - t)
      best = i
    }
  }
  return best
}

// ---------- markers, snapping, timecode ----------

export const MAX_MARKS = 50

/** Markers made safe: numbers in the video, rounded, in order, not two on the same spot. */
export function normalizeMarks(raw: unknown): number[] {
  if (!Array.isArray(raw)) return []
  const out: number[] = []
  for (const v of [...raw].filter((x): x is number => typeof x === 'number' && Number.isFinite(x)).map(x => r2(clamp(x, 0, 3600))).sort((a, b) => a - b)) {
    if (!out.length || v - (out[out.length - 1] as number) >= 0.05) out.push(v)
  }
  return out.slice(0, MAX_MARKS)
}

/** A marker at t, or the one already within 0.1 s of it taken away (M in video editors). */
export function toggleMark(marks: number[], t: number): number[] {
  const near = marks.findIndex(m => Math.abs(m - t) < 0.1)
  return near >= 0 ? marks.filter((_, i) => i !== near) : normalizeMarks([...marks, t])
}

/** t pulled to the nearest point within `tolerance` seconds, or left as it is. */
export function snapTime(t: number, points: number[], tolerance: number): number {
  let best = t
  let gap = tolerance
  for (const p of points) {
    const d = Math.abs(p - t)
    if (d <= gap) {
      gap = d
      best = p
    }
  }
  return best
}

/** 00:00:07:03: hours, minutes, seconds and frames, as video editors show the playhead. */
export function timecode(t: number, fps = 30): string {
  const frames = Math.max(0, Math.round(t * fps))
  const p2 = (n: number) => String(n).padStart(2, '0')
  const s = Math.floor(frames / fps)
  return `${p2(Math.floor(s / 3600))}:${p2(Math.floor(s / 60) % 60)}:${p2(s % 60)}:${p2(frames % fps)}`
}

/**
 * The subtitles on the timeline: each piece said inside a segment, at the moment that segment plays it (speed
 * included); pieces said in cut parts drop out; never two at once.
 */
export function captionsOn(segs: Segment[], clips: Array<Pick<Clip, 'id' | 'words'>>): Caption[] {
  const words = new Map(clips.map(c => [c.id, c.words ?? []]))
  const out: Caption[] = []
  let start = 0
  for (const s of segs) {
    for (const w of words.get(s.clip) ?? []) {
      const mid = (w.start + w.end) / 2
      if (mid < s.from || mid > s.to) continue
      out.push({ start: r2(start + (Math.max(w.start, s.from) - s.from) / s.speed), end: r2(start + (Math.min(w.end, s.to) - s.from) / s.speed), text: w.text })
    }
    start += segmentLength(s)
  }
  out.sort((a, b) => a.start - b.start)
  for (let k = 1; k < out.length; k++) {
    const prev = out[k - 1] as Caption
    if ((out[k] as Caption).start < prev.end) prev.end = (out[k] as Caption).start
  }
  return out.filter(c => c.end - c.start >= 0.15)
}

// ---------- the editor's pictures of a clip ----------

/** The strip of small frames under a clip on the timeline: 9:16 frames 54×96, at most 120 of them. Both even:
 *  ffmpeg's crop rounds an odd width down on 4:2:0 video, and every frame would then be a pixel narrower. */
export const STRIP_W = 54
export const STRIP_H = 96
export function stripStep(seconds: number): number {
  return Math.max(1, seconds / 119)
}
export function stripFrames(seconds: number): number {
  return Math.floor(seconds / stripStep(seconds)) + 1
}

/** Stored segments made safe: known clips only, inside the clip, sane speed and volume; null when none are left. */
export function normalizeEdit(raw: unknown, clips: Array<Pick<Clip, 'id' | 'seconds'>>): CartEdit | null {
  if (!raw || typeof raw !== 'object' || !Array.isArray((raw as CartEdit).segments)) return null
  const byId = new Map(clips.map(c => [c.id, c]))
  const seen = new Set<string>()
  const segments: Segment[] = []
  for (const s of (raw as { segments: unknown[] }).segments.slice(0, MAX_SEGMENTS)) {
    if (!s || typeof s !== 'object') continue
    const x = s as Partial<Segment>
    const clip = typeof x.clip === 'string' ? byId.get(x.clip) : undefined
    if (!clip) continue
    const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d)
    const from = clamp(num(x.from, 0), 0, Math.max(0, clip.seconds - MIN_SEGMENT))
    const to = clamp(num(x.to, clip.seconds), from + Math.min(MIN_SEGMENT, clip.seconds), clip.seconds)
    let id = typeof x.id === 'string' && /^[a-z0-9-]{1,40}$/i.test(x.id) ? x.id : segmentId()
    if (seen.has(id)) id = segmentId()
    seen.add(id)
    segments.push({ id, clip: clip.id, from: r3(from), to: r3(to), speed: clamp(num(x.speed, 1), 0.25, 4), volume: clamp(num(x.volume, 1), 0, 2), ...(x.flip === true ? { flip: true } : {}) })
  }
  return segments.length ? { segments } : null
}
