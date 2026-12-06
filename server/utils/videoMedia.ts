// What the video editor in the browser plays and draws, made from the creator's clips once and kept next to them:
// a light H.264 copy (540×960, framed 9:16 like the final video, HDR toned down; iPhone HEVC does not play in
// every browser) and a strip of small frames for the timeline. Made in the background after an upload, or on the
// first request; never twice at the same time. Plus sending a file with byte ranges, so players can seek.
import { spawn } from 'node:child_process'
import { createReadStream, existsSync } from 'node:fs'
import { rename, rm, stat } from 'node:fs/promises'
import type { H3Event } from 'h3'
import { STRIP_H, STRIP_W, stripFrames, stripStep } from '../../shared/video/timeline'
import type { Clip } from '../../shared/video/types'
import { TONEMAP, canToneMap } from './videoCart'

const running = new Map<string, Promise<string>>()

function run(ffmpeg: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const p = spawn(ffmpeg, args, { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true })
    let err = ''
    p.stderr.on('data', (d: Buffer) => (err = (err + d.toString()).slice(-2000)))
    p.on('error', reject)
    p.on('close', code => (code === 0 ? resolve() : reject(new Error(err.trim().split('\n').pop() || `ffmpeg kode ${code}`))))
  })
}

/** Framed like the final video (cover, centre crop), smaller. */
export function previewChain(hdr: boolean, toneMap: boolean, w: number, h: number): string {
  return `${hdr && toneMap ? TONEMAP : ''}scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},setsar=1`
}

/** Once per file: a second request waits for the first. Written to a temp name, renamed when complete. */
function once(out: string, make: (tmp: string) => Promise<void>): Promise<string> {
  if (existsSync(out)) return Promise.resolve(out)
  const cur = running.get(out)
  if (cur) return cur
  const tmp = `${out}.part${out.endsWith('.jpg') ? '.jpg' : '.mp4'}`
  const job = make(tmp)
    .then(async () => {
      await rename(tmp, out)
      return out
    })
    .catch(async (err) => {
      await rm(tmp, { force: true })
      throw err
    })
    .finally(() => running.delete(out))
  running.set(out, job)
  return job
}

export function proxyArgs(src: string, out: string, clip: Pick<Clip, 'hdr' | 'audio'>, toneMap: boolean): string[] {
  return [
    '-hide_banner', '-loglevel', 'error', '-y', '-i', src,
    '-vf', `${previewChain(clip.hdr, toneMap, 540, 960)},fps=30,format=yuv420p`,
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '27', '-pix_fmt', 'yuv420p', '-g', '15',
    ...(clip.audio ? ['-c:a', 'aac', '-b:a', '96k', '-ac', '2'] : ['-an']),
    '-movflags', '+faststart', out,
  ]
}

export function stripArgs(src: string, out: string, clip: Pick<Clip, 'hdr' | 'seconds'>, toneMap: boolean): string[] {
  const step = stripStep(clip.seconds)
  return [
    '-hide_banner', '-loglevel', 'error', '-y', '-i', src,
    '-vf', `fps=1/${step.toFixed(4)},${previewChain(clip.hdr, toneMap, STRIP_W, STRIP_H)},tile=${stripFrames(clip.seconds)}x1`,
    '-frames:v', '1', '-q:v', '6', out,
  ]
}

/** The light copy of a clip for the player; made now if it is not there yet. */
export function ensureProxy(ffmpeg: string, src: string, out: string, clip: Pick<Clip, 'hdr' | 'audio'>): Promise<string> {
  return once(out, tmp => run(ffmpeg, proxyArgs(src, tmp, clip, canToneMap(ffmpeg))))
}

/** The strip of small frames of a clip; made now if it is not there yet. */
export function ensureStrip(ffmpeg: string, src: string, out: string, clip: Pick<Clip, 'hdr' | 'seconds'>): Promise<string> {
  return once(out, tmp => run(ffmpeg, stripArgs(src, tmp, clip, canToneMap(ffmpeg))))
}

/** A file to the browser, with byte ranges (players seek with them). */
export async function sendFileRanged(event: H3Event, abs: string, type: string) {
  const size = (await stat(abs)).size
  setResponseHeaders(event, { 'accept-ranges': 'bytes', 'content-type': type, 'cache-control': 'no-store' })
  const range = /^bytes=(\d*)-(\d*)$/.exec(getRequestHeader(event, 'range') ?? '')
  if (range && (range[1] || range[2])) {
    let start = range[1] ? Number(range[1]) : size - Number(range[2])
    let end = range[1] && range[2] ? Number(range[2]) : size - 1
    start = Math.max(0, start)
    end = Math.min(end, size - 1)
    if (start > end || start >= size) {
      setResponseStatus(event, 416)
      setResponseHeader(event, 'content-range', `bytes */${size}`)
      return ''
    }
    setResponseStatus(event, 206)
    setResponseHeaders(event, { 'content-range': `bytes ${start}-${end}/${size}`, 'content-length': end - start + 1 })
    return sendStream(event, createReadStream(abs, { start, end }))
  }
  setResponseHeader(event, 'content-length', size)
  return sendStream(event, createReadStream(abs))
}
