// From frames to an MP4: the frames go to ffmpeg as raw pixels (12 fps, each held twice in the 24 fps file),
// with an optional sound track of paper rips and taps made by ffmpeg's own noise generator (no sound files,
// nothing to license). One render at a time; the page polls the job for progress.
import { spawn, spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { once } from 'node:events'
import { randomBytes } from 'node:crypto'
import { FPS } from '../../shared/video/plan'
import type { VideoRender } from '../../shared/video/types'
import { VH, VW, drawFrame, frameCanvas } from './videoRender'
import type { PreparedVideo, SoundEvent } from './videoRender'

let ffmpegPath: string | null | undefined

/** ffmpeg from FFMPEG_PATH, the PATH, or the WinGet links folder (where `winget install ffmpeg` puts it). */
export function findFfmpeg(): string | null {
  if (ffmpegPath !== undefined) return ffmpegPath
  const tries = [
    process.env.FFMPEG_PATH,
    'ffmpeg',
    process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Links', 'ffmpeg.exe') : '',
  ].filter((p): p is string => !!p)
  ffmpegPath = null
  for (const p of tries) {
    if (p !== 'ffmpeg' && !existsSync(p)) continue
    const r = spawnSync(p, ['-hide_banner', '-version'], { encoding: 'utf8', timeout: 8000, windowsHide: true })
    if (r.status === 0 && /ffmpeg version/i.test(r.stdout ?? '')) {
      ffmpegPath = p
      break
    }
  }
  return ffmpegPath
}

/** ffmpeg filter graph for the sound cues, or null when there are none. Output label: [aout]. */
export function soundGraph(events: SoundEvent[], seconds: number): string | null {
  if (!events.length) return null
  const chains = events.map((e, i) => {
    const ms = Math.max(0, Math.round(e.t * 1000))
    const src = e.kind === 'rip'
      // a tear: bright noise, roughened by a fast tremolo, fading out over a third of a second
      ? `anoisesrc=d=0.42:c=white:r=44100:a=0.55:s=${(i * 7919 + 13) % 100000},bandpass=f=2600:width_type=h:w=3400,tremolo=f=31:d=0.85,afade=t=in:d=0.02,afade=t=out:st=0.1:d=0.32,volume=0.42`
      // a tap: a soft low thump of paper landing on paper
      : `anoisesrc=d=0.14:c=brown:r=44100:a=0.9:s=${(i * 104729 + 7) % 100000},lowpass=f=520,afade=t=out:st=0.01:d=0.13,volume=0.7`
    return `${src},adelay=${ms}|${ms}[s${i}]`
  })
  const inputs = events.map((_, i) => `[s${i}]`).join('')
  return `${chains.join(';')};${inputs}amix=inputs=${events.length}:normalize=0:duration=longest,alimiter=limit=0.8,apad=whole_dur=${seconds.toFixed(2)}[aout]`
}

export function ffmpegArgs(out: string, seconds: number, sound: string | null): string[] {
  return [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${VW}x${VH}`, '-framerate', String(FPS), '-i', 'pipe:0',
    ...(sound ? ['-filter_complex', sound] : ['-f', 'lavfi', '-t', seconds.toFixed(2), '-i', 'anullsrc=r=44100:cl=stereo']),
    '-map', '0:v', '-map', sound ? '[aout]' : '1:a',
    '-r', String(FPS * 2),
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '19', '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-movflags', '+faststart',
    '-c:a', 'aac', '-b:a', '128k', '-ac', '2',
    '-t', seconds.toFixed(2),
    out,
  ]
}

/** Draws every frame and pipes it to ffmpeg. Resolves when the file is written. */
export async function encodeVideo(ffmpeg: string, v: PreparedVideo, out: string, opts: { sfx: boolean; seed: number }, onProgress: (p: number) => void): Promise<void> {
  const sound = opts.sfx ? soundGraph(v.events, v.seconds) : null
  const proc = spawn(ffmpeg, ffmpegArgs(out, v.seconds, sound), { stdio: ['pipe', 'ignore', 'pipe'], windowsHide: true })
  let err = ''
  let exited = false
  proc.stderr.on('data', (d: Buffer) => {
    err = (err + d.toString()).slice(-3000)
  })
  // a dead ffmpeg makes writes fail with EPIPE: keep that from crashing the server, the exit code tells what happened
  proc.stdin.on('error', () => undefined)
  const done = new Promise<void>((resolve, reject) => {
    proc.on('error', (e) => {
      exited = true
      reject(new Error(`ffmpeg tidak bisa dijalankan: ${e.message}`))
    })
    proc.on('close', (code) => {
      exited = true
      if (code === 0) resolve()
      else reject(new Error(`ffmpeg berhenti (kode ${code}): ${err.trim().split('\n').slice(-2).join(' ') || 'tanpa keterangan'}`))
    })
  })
  done.catch(() => undefined) // awaited below; this only stops an unhandled-rejection warning while frames are written

  const fc = frameCanvas()
  for (let f = 0; f < v.frames && !exited; f++) {
    drawFrame(v, f, fc, opts.seed)
    // a copy: the stream keeps the buffer until ffmpeg reads it, and the canvas is redrawn right away
    const ok = proc.stdin.write(Buffer.from(fc.c.data()))
    if (!ok && !exited) await Promise.race([once(proc.stdin, 'drain'), done.catch(() => undefined)])
    onProgress((f + 1) / v.frames)
    // let the server answer requests (progress polls) between frames
    if (f % 4 === 3) await new Promise(r => setImmediate(r))
  }
  proc.stdin.end()
  await done
}

// ---------- jobs ----------

export interface VideoJob {
  id: string
  postId: string
  kind: 'fakta' | 'keranjang' // the collage fact video, or the creator's own footage with cards
  state: 'antri' | 'render' | 'selesai' | 'gagal'
  progress: number // 0..1
  startedAt: number
  error?: string
  result?: VideoRender
}

const jobs = new Map<string, VideoJob>()

export function getVideoJob(id: string): VideoJob | undefined {
  return jobs.get(id)
}

/** A render that is running or waiting its turn. */
export function runningVideoJob(): VideoJob | undefined {
  return [...jobs.values()].find(j => j.state === 'render') ?? [...jobs.values()].find(j => j.state === 'antri')
}

/** Every job of a plan that has not finished yet, oldest first. */
export function pendingVideoJobs(postId?: string): VideoJob[] {
  return [...jobs.values()].filter(j => (j.state === 'antri' || j.state === 'render') && (!postId || j.postId === postId))
}

// renders run one after another: drawing frames and x264 both want the whole machine
let queue: Promise<unknown> = Promise.resolve()

/** Queues the work and returns the job right away ("antri" until its turn, then "render"). */
export function startVideoJob(postId: string, kind: VideoJob['kind'], work: (job: VideoJob) => Promise<VideoRender>): VideoJob {
  const job: VideoJob = { id: randomBytes(6).toString('hex'), postId, kind, state: 'antri', progress: 0, startedAt: Date.now() }
  jobs.set(job.id, job)
  // forget old jobs
  for (const [id, j] of jobs) if ((j.state === 'selesai' || j.state === 'gagal') && Date.now() - j.startedAt > 60 * 60 * 1000) jobs.delete(id)
  queue = queue.then(async () => {
    job.state = 'render'
    job.startedAt = Date.now()
    try {
      job.result = await work(job)
      job.progress = 1
      job.state = 'selesai'
    } catch (e) {
      job.error = e instanceof Error ? e.message : String(e)
      job.state = 'gagal'
    }
  })
  return job
}
