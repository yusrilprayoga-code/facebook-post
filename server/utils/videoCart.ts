// The cart video ("video keranjang"): the creator's own clips one after another, cover-scaled to 1080×1920 at
// 30 fps with their own sound (their voice), and the studio's paper fact cards laid over them. The automatic edit
// cuts silences, evens the loudness and burns in subtitles of what is said. Phone HDR footage (HLG/PQ) is
// tone-mapped to normal video so it does not come out grey. Everything runs through ffmpeg.
import { spawn, spawnSync } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createCanvas, loadImage } from '@napi-rs/canvas'
import { hashString } from '../../shared/random'
import type { Caption, OverlayCard } from '../../shared/video/types'
import { SUB_Y, VH, VW, cardImage, subtitleImage } from './videoRender'

export const CART_FPS = 30

// ---------- what is in a file ----------

export interface ProbeResult {
  video: boolean
  seconds: number
  width: number // as shown: rotation applied
  height: number
  rotation: number
  audio: boolean
  hdr: boolean
}

/** Reads `ffmpeg -i` output (it prints the streams to stderr). Cover art ("attached pic") is not the video. */
export function parseProbe(text: string): ProbeResult {
  const dur = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(text)
  const seconds = dur ? Number(dur[1]) * 3600 + Number(dur[2]) * 60 + Number(dur[3]) : 0
  const vline = text.split('\n').find(l => /Stream #\d+:\d+.*: Video: /.test(l) && !/attached pic/.test(l)) ?? ''
  let width = 0
  let height = 0
  const size = /, (\d{2,5})x(\d{2,5})/.exec(vline)
  if (size) {
    width = Number(size[1])
    height = Number(size[2])
  }
  const rot = /rotation of (-?\d+(?:\.\d+)?) degrees/.exec(text) ?? /rotate\s*:\s*(-?\d+)/.exec(text)
  const rotation = rot ? Math.round(Number(rot[1])) : 0
  if (Math.abs(rotation) % 180 === 90) [width, height] = [height, width]
  return {
    video: !!vline && width > 0,
    seconds: Math.round(seconds * 100) / 100,
    width,
    height,
    rotation,
    audio: /Stream #\d+:\d+.*: Audio: /.test(text),
    hdr: /arib-std-b67|smpte2084/.test(vline),
  }
}

export function probeClip(ffmpeg: string, file: string): ProbeResult {
  const r = spawnSync(ffmpeg, ['-hide_banner', '-i', file], { encoding: 'utf8', timeout: 30000, windowsHide: true })
  return parseProbe(r.stderr ?? '')
}

let toneMapOk: boolean | undefined

/** zscale + tonemap are in most full ffmpeg builds (gyan.dev, BtbN); without them HDR clips are just converted. */
export function canToneMap(ffmpeg: string): boolean {
  if (toneMapOk === undefined) {
    const r = spawnSync(ffmpeg, ['-hide_banner', '-filters'], { encoding: 'utf8', timeout: 15000, windowsHide: true })
    toneMapOk = / zscale /.test(r.stdout ?? '') && / tonemap /.test(r.stdout ?? '')
  }
  return toneMapOk
}

export const TONEMAP = 'zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p,'

/** Phone footage → the cart video's picture: HDR tone-mapped, cover-scaled and cropped to 9:16. */
export function videoChain(hdr: boolean, toneMap: boolean): string {
  return `${hdr && toneMap ? TONEMAP : ''}scale=${VW}:${VH}:force_original_aspect_ratio=increase:flags=lanczos,crop=${VW}:${VH},setsar=1`
}

// ---------- one frame (previews) ----------

/** A frame of a clip at `t` seconds of its own file, as the cart video shows it, PNG bytes. */
export function clipFrame(ffmpeg: string, file: string, t: number, hdr: boolean, flip = false): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const args = ['-hide_banner', '-loglevel', 'error', '-ss', Math.max(0, t).toFixed(3), '-i', file, '-frames:v', '1', '-vf', `${videoChain(hdr, canToneMap(ffmpeg))}${flip ? ',hflip' : ''}`, '-f', 'image2pipe', '-vcodec', 'png', 'pipe:1']
    const p = spawn(ffmpeg, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
    const out: Buffer[] = []
    let err = ''
    p.stdout.on('data', (d: Buffer) => out.push(d))
    p.stderr.on('data', (d: Buffer) => (err += d.toString()))
    p.on('error', reject)
    p.on('close', (code) => {
      const buf = Buffer.concat(out)
      if (code === 0 && buf.length) resolve(buf)
      else reject(new Error(`Frame tidak bisa diambil: ${err.trim().split('\n').pop() || `kode ${code}`}`))
    })
  })
}

export const cardSeed = (card: OverlayCard, i: number) => hashString(`${i}:${card.text}`)

// ---------- what goes over the footage ----------

export interface OverlayIn {
  png: string // a file, or '' while only previewing
  x: number
  y: number
  start: number
  end: number
  fade: boolean // paper cards fade in and out; subtitles just appear
}

interface Laid { img: { c: import('@napi-rs/canvas').Canvas }; x: number; y: number; start: number; end: number; fade: boolean }

/** The cards and subtitles of the edited video, placed: a subtitle moves up above a bottom card that is up with it. */
export function layOverlays(cards: OverlayCard[], captions: Caption[], total: number): Laid[] {
  const out: Laid[] = []
  const bottoms: Array<{ start: number; end: number; top: number }> = []
  cards.forEach((card, i) => {
    if (card.start >= total) return
    const img = cardImage(card.text, card.place, cardSeed(card, i))
    const end = Math.min(total, card.start + card.seconds)
    out.push({ img, x: img.x, y: img.y, start: card.start, end, fade: true })
    if (card.place === 'bawah') bottoms.push({ start: card.start, end, top: img.top })
  })
  for (const cap of captions) {
    if (cap.start >= total) continue
    const img = subtitleImage(cap.text)
    const below = bottoms.filter(b => b.start < cap.end && b.end > cap.start)
    const centre = below.length ? Math.min(...below.map(b => b.top)) - 28 - img.h / 2 : SUB_Y
    out.push({ img, x: Math.round((VW - img.w) / 2), y: Math.round(centre - img.h / 2), start: cap.start, end: Math.min(total, cap.end), fade: false })
  }
  return out
}

/** The preview: the footage at `t` with what is over it at that moment, JPEG at width `w`. */
export async function cartPreview(png: Buffer | null, cards: OverlayCard[], captions: Caption[], t: number, total: number, w: number): Promise<Buffer> {
  const c = createCanvas(VW, VH)
  const ctx = c.getContext('2d')
  if (png) ctx.drawImage(await loadImage(png), 0, 0, VW, VH)
  else {
    ctx.fillStyle = '#1C1F25'
    ctx.fillRect(0, 0, VW, VH)
  }
  for (const o of layOverlays(cards, captions, Math.max(total, t + 1))) {
    if (t >= o.start && t <= o.end) ctx.drawImage(o.img.c, o.x, o.y)
  }
  const out = createCanvas(w, Math.round((w * VH) / VW))
  const octx = out.getContext('2d')
  octx.imageSmoothingQuality = 'high'
  octx.drawImage(c, 0, 0, out.width, out.height)
  return out.toBuffer('image/jpeg', 86)
}

// ---------- the whole video ----------

export interface CartClipIn {
  file: string
  seconds: number
  audio: boolean
  hdr: boolean
  parts?: Array<[number, number]> // what to keep, seconds of the file; missing = all of it
  speed?: number // 0.25..4 (1 = as recorded)
  volume?: number // 0..2
  flip?: boolean // mirrored left to right
}

/** Music under the voice: the file (looped when shorter), its volume, and how long the video is. */
export interface CartMusicIn {
  file: string
  volume: number
  total: number
}

/** atempo steps for a speed (each step kept within 0.5..2, which every ffmpeg accepts). */
export function tempoChain(speed: number): string {
  if (Math.abs(speed - 1) < 1e-3) return ''
  const steps: string[] = []
  let s = speed
  while (s > 2) {
    steps.push('atempo=2')
    s /= 2
  }
  while (s < 0.5) {
    steps.push('atempo=0.5')
    s /= 0.5
  }
  steps.push(`atempo=${s.toFixed(4)}`)
  return `,${steps.join(',')}`
}

/** Seconds a clip input lasts in the video: its parts, at its speed. */
export const clipInSeconds = (c: CartClipIn) => (c.parts?.length ? c.parts.reduce((x, [s, e]) => x + (e - s), 0) : c.seconds) / (c.speed ?? 1)

/**
 * ffmpeg arguments: each clip scaled once, cut into the parts to keep, sped up or slowed down, its sound turned
 * up or down; all parts joined with their sound; music mixed under the voice; the loudness evened when asked;
 * cards and subtitles on top.
 */
export function cartArgs(clips: CartClipIn[], overlays: OverlayIn[], out: string, toneMap: boolean, loud = false, music: CartMusicIn | null = null): string[] {
  const inputs: string[] = []
  const graph: string[] = []
  const joined: string[] = []
  clips.forEach((c, i) => {
    inputs.push('-i', c.file)
    const parts = c.parts?.length ? c.parts : [[0, c.seconds] as [number, number]]
    const speed = c.speed ?? 1
    const vol = c.volume ?? 1
    const plain = Math.abs(speed - 1) < 1e-3 && Math.abs(vol - 1) < 1e-3
    const whole = plain && parts.length === 1 && (parts[0] as [number, number])[0] <= 0.01 && (parts[0] as [number, number])[1] >= c.seconds - 0.01
    const k = parts.length
    const vin = `[${i}:v]${videoChain(c.hdr, toneMap)}${c.flip ? ',hflip' : ''},fps=${CART_FPS},format=yuv420p`
    const ain = `[${i}:a]aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo`
    if (whole) {
      graph.push(`${vin}[v${i}_0]`)
      graph.push(c.audio ? `${ain}[a${i}_0]` : `anullsrc=r=44100:cl=stereo,atrim=duration=${c.seconds.toFixed(3)}[a${i}_0]`)
    } else {
      const fast = Math.abs(speed - 1) < 1e-3 ? '' : `,setpts=PTS/${speed.toFixed(4)},fps=${CART_FPS}`
      const loudness = Math.abs(vol - 1) < 1e-3 ? '' : `,volume=${vol.toFixed(3)}`
      graph.push(k > 1 ? `${vin},split=${k}${parts.map((_, n) => `[vs${i}_${n}]`).join('')}` : `${vin}[vs${i}_0]`)
      if (c.audio) graph.push(k > 1 ? `${ain},asplit=${k}${parts.map((_, n) => `[as${i}_${n}]`).join('')}` : `${ain}[as${i}_0]`)
      parts.forEach(([a, b], n) => {
        graph.push(`[vs${i}_${n}]trim=start=${a.toFixed(3)}:end=${b.toFixed(3)},setpts=PTS-STARTPTS${fast}[v${i}_${n}]`)
        graph.push(c.audio
          ? `[as${i}_${n}]atrim=start=${a.toFixed(3)}:end=${b.toFixed(3)},asetpts=PTS-STARTPTS${tempoChain(speed)}${loudness}[a${i}_${n}]`
          : `anullsrc=r=44100:cl=stereo,atrim=duration=${((b - a) / speed).toFixed(3)}[a${i}_${n}]`)
      })
    }
    parts.forEach((_, n) => joined.push(`[v${i}_${n}][a${i}_${n}]`))
  })
  graph.push(`${joined.join('')}concat=n=${joined.length}:v=1:a=1[vc][ac]`)
  let audioOut = 'ac'
  if (music) {
    // looped when shorter than the video, cut to it, in and out softly, under the voice
    inputs.push('-stream_loop', '-1', '-i', music.file)
    const m = clips.length
    const T = Math.max(0.5, music.total)
    graph.push(`[${m}:a]aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo,atrim=duration=${T.toFixed(3)},asetpts=PTS-STARTPTS,volume=${music.volume.toFixed(3)},afade=t=in:d=0.6,afade=t=out:st=${Math.max(0, T - 1.5).toFixed(2)}:d=1.5[mus]`)
    graph.push('[ac][mus]amix=inputs=2:duration=first:dropout_transition=0:normalize=0[am]')
    audioOut = 'am'
  }
  if (loud) {
    graph.push(`[${audioOut}]loudnorm=I=-14:TP=-1.5:LRA=11,aresample=44100[al]`)
    audioOut = 'al'
  }
  let last = 'vc'
  overlays.forEach((k, j) => {
    const n = clips.length + (music ? 1 : 0) + j
    inputs.push('-i', k.png)
    const fades = k.fade
      ? `,fade=t=in:st=${k.start.toFixed(2)}:d=0.2:alpha=1,fade=t=out:st=${Math.max(k.start + 0.2, k.end - 0.25).toFixed(2)}:d=0.25:alpha=1`
      : ''
    graph.push(`[${n}:v]format=rgba,loop=loop=-1:size=1:start=0,setpts=N/${CART_FPS}/TB${fades}[c${j}]`)
    graph.push(`[${last}][c${j}]overlay=${k.x}:${k.y}:enable='between(t,${k.start.toFixed(2)},${k.end.toFixed(2)})':eof_action=pass[o${j}]`)
    last = `o${j}`
  })
  return [
    '-hide_banner', '-loglevel', 'error', '-y', '-nostats', '-progress', 'pipe:1',
    ...inputs,
    '-filter_complex', graph.join(';'),
    '-map', `[${last}]`, '-map', `[${audioOut}]`,
    '-r', String(CART_FPS),
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-movflags', '+faststart',
    '-c:a', 'aac', '-b:a', '160k', '-ac', '2',
    out,
  ]
}

/** Renders the cards and subtitles to PNG files in a temp folder, encodes, cleans up. Returns the length. */
export async function encodeCart(
  ffmpeg: string,
  clips: CartClipIn[],
  cards: OverlayCard[],
  out: string,
  onProgress: (p: number) => void,
  opts: { captions?: Caption[]; loud?: boolean; music?: { file: string; volume: number } | null } = {},
): Promise<number> {
  if (!clips.length) throw new Error('Belum ada rekaman.')
  const total = clips.reduce((a, c) => a + clipInSeconds(c), 0)
  const music = opts.music ? { ...opts.music, total } : null
  const dir = await mkdtemp(join(tmpdir(), 'neo-kartu-'))
  try {
    const ins: OverlayIn[] = []
    for (const [i, o] of layOverlays(cards, opts.captions ?? [], total).entries()) {
      const png = join(dir, `lapis-${i}.png`)
      await writeFile(png, o.img.c.toBuffer('image/png'))
      ins.push({ png, x: o.x, y: o.y, start: o.start, end: o.end, fade: o.fade })
    }
    await new Promise<void>((resolve, reject) => {
      const p = spawn(ffmpeg, cartArgs(clips, ins, out, canToneMap(ffmpeg), opts.loud ?? false, music), { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
      let err = ''
      let buf = ''
      p.stdout.on('data', (d: Buffer) => {
        buf += d.toString()
        const lines = buf.split('\n')
        buf = lines.pop() ?? ''
        for (const l of lines) {
          const m = /^out_time_(?:us|ms)=(\d+)/.exec(l.trim())
          if (m && total > 0) onProgress(Math.min(0.99, Number(m[1]) / 1e6 / total))
        }
      })
      p.stderr.on('data', (d: Buffer) => (err = (err + d.toString()).slice(-3000)))
      p.on('error', e => reject(new Error(`ffmpeg tidak bisa dijalankan: ${e.message}`)))
      p.on('close', code => (code === 0 ? resolve() : reject(new Error(`ffmpeg berhenti (kode ${code}): ${err.trim().split('\n').slice(-2).join(' ') || 'tanpa keterangan'}`))))
    })
    onProgress(1)
    return total
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}
