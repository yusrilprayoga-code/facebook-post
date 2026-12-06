// The cart video's edited timeline: with trimming on, each clip keeps only its speech parts (silences and the
// empty start and end are cut), the clips follow one another, and subtitles and fact cards are timed on that
// edited timeline. Pure: the server renders with it, the page previews with it.
import type { Caption, Clip, OverlayCard } from './types'

const r2 = (n: number) => Math.round(n * 100) / 100
const r1 = (n: number) => Math.round(n * 10) / 10

type Timed = Pick<Clip, 'seconds' | 'keep'>

/** The parts of a clip that stay, clip-local seconds. */
export function clipParts(c: Timed, trim: boolean): Array<[number, number]> {
  return trim && c.keep?.length ? c.keep : [[0, c.seconds]]
}

/** Seconds a clip lasts in the edited video. */
export function clipLength(c: Timed, trim: boolean): number {
  return clipParts(c, trim).reduce((a, [s, e]) => a + (e - s), 0)
}

/** Where a moment of the edited video comes from: which clip, and the time inside its file. */
export function sourceAt<C extends Timed>(clips: C[], trim: boolean, t: number): { clip: C; index: number; local: number } | null {
  let start = 0
  for (const [index, c] of clips.entries()) {
    for (const [a, b] of clipParts(c, trim)) {
      if (t < start + (b - a)) return { clip: c, index, local: a + Math.max(0, t - start) }
      start += b - a
    }
  }
  const last = clips[clips.length - 1]
  if (!last) return null
  const parts = clipParts(last, trim)
  const end = (parts[parts.length - 1] as [number, number])[1]
  return { clip: last, index: clips.length - 1, local: Math.max(0, end - 0.05) }
}

/** A moment of clip `index` (its own seconds) on the edited timeline, or null when that moment was cut. */
export function toEdited(clips: Timed[], trim: boolean, index: number, local: number): number | null {
  let start = 0
  for (let i = 0; i < clips.length; i++) {
    for (const [a, b] of clipParts(clips[i] as Timed, trim)) {
      if (i === index && local >= a && local <= b) return start + (local - a)
      start += b - a
    }
  }
  return null
}

/** Transcript segments in short subtitle pieces (at most `maxWords` words), the time shared out by length. */
export function chunkCaptions(segments: Caption[], maxWords = 4): Caption[] {
  const out: Caption[] = []
  for (const s of segments) {
    const words = s.text.split(/\s+/).filter(Boolean)
    if (!words.length || s.end <= s.start) continue
    const per = Math.ceil(words.length / Math.ceil(words.length / maxWords))
    const pieces: string[] = []
    for (let i = 0; i < words.length; i += per) pieces.push(words.slice(i, i + per).join(' '))
    const total = pieces.reduce((a, p) => a + p.length, 0) || 1
    let t = s.start
    for (const p of pieces) {
      const d = (s.end - s.start) * (p.length / total)
      out.push({ start: r2(t), end: r2(t + d), text: p })
      t += d
    }
  }
  return out
}

/** The subtitles on the edited timeline: pieces said in a cut part are dropped, the rest moved; never two at once. */
export function editedCaptions(clips: Array<Timed & Pick<Clip, 'words'>>, trim: boolean): Caption[] {
  const out: Caption[] = []
  clips.forEach((c, i) => {
    for (const w of c.words ?? []) {
      const at = toEdited(clips, trim, i, (w.start + w.end) / 2)
      if (at === null) continue
      const half = (w.end - w.start) / 2
      out.push({ start: r2(Math.max(0, at - half)), end: r2(at + half), text: w.text })
    }
  })
  out.sort((a, b) => a.start - b.start)
  for (let k = 1; k < out.length; k++) {
    const prev = out[k - 1] as Caption
    if ((out[k] as Caption).start < prev.end) prev.end = (out[k] as Caption).start
  }
  return out.filter(c => c.end - c.start >= 0.15)
}

const STOP = new Set(['yang', 'ini', 'itu', 'dan', 'atau', 'dari', 'untuk', 'dengan', 'juga', 'bisa', 'ada', 'nggak', 'tidak', 'lagi',
  'cari', 'aku', 'kamu', 'kita', 'mereka', 'sama', 'banget', 'kayak', 'gini', 'jadi', 'buat', 'sudah', 'udah', 'akan', 'pakai'])

const norm = (s: string) => ` ${s.toLocaleLowerCase('id-ID').replace(/\*/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `

/**
 * Cards moved to the moment their words are said: for each card, in order, the first subtitle piece with one of
 * the card's own words, once the previous card has had time to be read (1.2 to 2.5 s: a product name said twice in
 * one sentence does not pull two cards into it). Cards whose words are never said keep their time.
 */
export function syncCards(cards: OverlayCard[], captions: Caption[]): OverlayCard[] {
  let from = 0
  return cards.map((card) => {
    const words = norm(card.text).trim().split(' ').filter(w => w.length >= 4 && !STOP.has(w))
    const hit = words.length ? captions.find(c => c.start >= from - 0.01 && words.some(w => norm(c.text).includes(` ${w} `))) : undefined
    if (!hit) return card
    from = hit.start + Math.max(1.2, Math.min(card.seconds, 2.5))
    return { ...card, start: r1(hit.start) }
  })
}
