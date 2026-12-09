// The cart video's automatic edit, the parts that need ffmpeg or an AI:
// - where the creator speaks: ffmpeg's silencedetect, so silences and the empty start and end of a clip can be cut;
// - what they say: Gemini listens to the clip's sound and writes a timed transcript, cut into subtitle pieces.
import { spawn } from 'node:child_process'
import { chunkCaptions } from '../../shared/video/edit'
import { normalizeCaptions } from '../../shared/video/plan'
import type { Caption } from '../../shared/video/types'
import { askGeminiAudio, extractJson } from './ai'
import type { AiPlan } from './ai'

function run(ffmpeg: string, args: string[], wantStdout = false): Promise<{ code: number; stdout: Buffer; stderr: string }> {
  return new Promise((resolve, reject) => {
    const p = spawn(ffmpeg, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
    const out: Buffer[] = []
    let err = ''
    p.stdout.on('data', (d: Buffer) => {
      if (wantStdout) out.push(d)
    })
    p.stderr.on('data', (d: Buffer) => (err += d.toString()))
    p.on('error', reject)
    p.on('close', code => resolve({ code: code ?? 1, stdout: Buffer.concat(out), stderr: err }))
  })
}

// ---------- where the creator speaks ----------

/** silencedetect's report: [start, end] of every silence (an open one at the end has no end yet: Infinity). */
export function parseSilences(stderr: string): Array<[number, number]> {
  const out: Array<[number, number]> = []
  let open: number | null = null
  for (const line of stderr.split('\n')) {
    const s = /silence_start:\s*(-?[\d.]+)/.exec(line)
    if (s) open = Math.max(0, Number(s[1]))
    const e = /silence_end:\s*([\d.]+)/.exec(line)
    if (e && open !== null) {
      out.push([open, Number(e[1])])
      open = null
    }
  }
  if (open !== null) out.push([open, Infinity])
  return out
}

/**
 * The parts to keep: the empty start and end go, pauses longer than `minCut` are cut down to a short breath
 * (`pad` on each side), shorter pauses stay so speech keeps its rhythm.
 */
export function speechParts(duration: number, silences: Array<[number, number]>, opts: { pad?: number; minCut?: number } = {}): Array<[number, number]> {
  const pad = opts.pad ?? 0.12
  const minCut = opts.minCut ?? 0.45
  const cuts: Array<[number, number]> = []
  for (const [s0, e0] of silences) {
    const s = Math.max(0, s0)
    const e = Math.min(duration, e0)
    if (e - s <= 0) continue
    if (s <= 0.05) cuts.push([0, Math.max(0, e - pad)])
    else if (e >= duration - 0.05) cuts.push([Math.min(duration, s + pad), duration])
    else if (e - s >= minCut + 2 * pad) cuts.push([s + pad, e - pad])
  }
  const keep: Array<[number, number]> = []
  let at = 0
  for (const [a, b] of cuts.sort((x, y) => x[0] - y[0])) {
    if (a > at) keep.push([at, a])
    at = Math.max(at, b)
  }
  if (at < duration) keep.push([at, duration])
  const parts = keep.filter(([a, b]) => b - a >= 0.15).map(([a, b]) => [Math.round(a * 100) / 100, Math.round(b * 100) / 100] as [number, number])
  // a clip that is silence all through keeps everything: better a quiet shot than none
  return parts.length ? parts : [[0, Math.round(duration * 100) / 100]]
}

/** Where speech is in a clip (clip-local seconds); a clip without sound keeps all of it. */
export async function detectSpeech(ffmpeg: string, file: string, duration: number, hasAudio: boolean): Promise<Array<[number, number]>> {
  if (!hasAudio || duration <= 0) return [[0, duration]]
  const r = await run(ffmpeg, ['-hide_banner', '-nostats', '-i', file, '-vn', '-af', 'silencedetect=noise=-38dB:d=0.35', '-f', 'null', '-'])
  return speechParts(duration, parseSilences(r.stderr))
}

// ---------- what is said ----------

/** The clip's sound as a small mono MP3 for the transcript. */
export async function clipAudio(ffmpeg: string, file: string): Promise<Buffer> {
  const r = await run(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-i', file, '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'libmp3lame', '-b:a', '48k', '-f', 'mp3', 'pipe:1'], true)
  if (r.code !== 0 || !r.stdout.length) throw new Error(`Suara rekaman tidak bisa dibaca: ${r.stderr.trim().split('\n').pop() || `kode ${r.code}`}`)
  return r.stdout
}

const TRANSCRIPT_SCHEMA = {
  type: 'object',
  properties: {
    segments: {
      type: 'array',
      items: {
        type: 'object',
        properties: { start: { type: 'number' }, end: { type: 'number' }, text: { type: 'string' } },
        required: ['start', 'end', 'text'],
      },
    },
  },
  required: ['segments'],
}

export const TRANSCRIPT_SYSTEM = [
  'Kamu menulis subtitle untuk video TikTok berbahasa Indonesia.',
  'Dengarkan audionya dan tulis persis apa yang diucapkan, dengan ejaan yang benar. Jangan mengubah, merapikan, atau menambah kata. Jangan menulis suara latar, musik, atau keterangan.',
  'Bagi menjadi frasa pendek (paling banyak 8 kata). Untuk tiap frasa beri start dan end dalam detik sejak awal audio, satu angka desimal.',
  'Bagian tanpa ucapan tidak ditulis. Kalau tidak ada ucapan sama sekali, kembalikan segments kosong.',
].join('\n')

/** The transcript out of Gemini's answer, inside the clip and in time order. */
export function parseTranscript(text: string, duration: number): Caption[] {
  const o = extractJson(text)
  return normalizeCaptions(Array.isArray(o.segments) ? o.segments : [], duration) ?? []
}

/** What is said in a recording, in phrases of at most eight words, seconds from its start. */
export async function transcribeAudio(ffmpeg: string, file: string, duration: number, plan: AiPlan): Promise<Caption[]> {
  const audio = await clipAudio(ffmpeg, file)
  const answer = await askGeminiAudio(plan, TRANSCRIPT_SYSTEM, `Durasi audio: ${duration.toFixed(1)} detik.`, audio, 'audio/mp3', TRANSCRIPT_SCHEMA)
  return parseTranscript(answer, duration)
}

/** What is said in a clip, in subtitle pieces of at most four words, clip-local seconds. */
export async function transcribeClip(ffmpeg: string, file: string, duration: number, plan: AiPlan): Promise<Caption[]> {
  return chunkCaptions(await transcribeAudio(ffmpeg, file, duration, plan), 4)
}
