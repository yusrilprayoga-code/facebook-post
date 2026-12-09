// The motion videos of the Video menu (see shared/motion.ts): the creator's video and song while the form is filled
// in (data/motion/_draft/<post>/), then with the request (data/motion/<ID>/); the studio's own list of them
// (data/motion.json); the production request it writes to hasil-render/_antrian/<ID>.json in two passes (the plan,
// then the render); and what it reads back from hasil-render/<ID>/, which belongs to the pipeline.
import { randomBytes } from 'node:crypto'
import { createWriteStream, existsSync } from 'node:fs'
import { mkdir, readdir, readFile, rename, rm, stat, unlink, writeFile } from 'node:fs/promises'
import { dirname, extname, join } from 'node:path'
import { Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { H3Event } from 'h3'
import { fileRole, SOLO_ID } from '../../shared/animasi'
import type { AnimFile, AnimStepState } from '../../shared/animasi'
import { MOTION_ID, MOTION_MAX_SECONDS, MOTION_SONG_EXTS, MOTION_STEPS, MOTION_VIDEO_EXTS, motionMissing, motionPrompt, motionStage, nextMotionId, normalizeMotionOptions, normalizePlan } from '../../shared/motion'
import type { MotionFase, MotionMedia, MotionMediaKind, MotionOptions, MotionPromptInput, MotionQueueState, MotionRecord, MotionView } from '../../shared/motion'
import { animHasilDir, progressPreview } from './animasi'

const queueDir = () => join(animHasilDir(), '_antrian')
const storeFile = () => join(studioPaths().data, 'motion.json')
const motionRoot = () => join(studioPaths().data, 'motion')

/** The queue file as the pipeline (status.py) and Ruang Produksi read and write it, with the pass it is in. */
interface QueueFile {
  id: string
  type?: string
  title: string
  state: MotionQueueState
  requested_at: string
  accepted_at: string | null
  finished_at: string | null
  prompt: string
  source: string
  alur: null
  fase?: MotionFase
  approved_at?: string | null
}

interface StatusFile {
  updated?: string
  steps?: Record<string, { state?: AnimStepState; seconds?: number | null; result?: string } | undefined>
  history?: Array<{ t?: unknown; step?: unknown; event?: unknown; text?: unknown } | null>
}

interface ProgressFile {
  label?: string
  done?: number | null
  total?: number | null
  unit?: string
  since?: string
  at?: string
  frame?: number | null
}

const LOG_LINES = 14
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const str = (v: unknown) => (typeof v === 'string' && v ? v : null)

async function readJsonFile<T>(f: string): Promise<T | null> {
  try {
    return JSON.parse(await readFile(f, 'utf8')) as T
  } catch {
    return null // missing, or half-written by WSL right now: the next poll reads it
  }
}

async function writeJsonFile(f: string, value: unknown, indent = 2): Promise<void> {
  await mkdir(dirname(f), { recursive: true })
  // the queue watcher reads *.json only, so it never sees the half-written .tmp
  const tmp = `${f}.${randomBytes(3).toString('hex')}.tmp`
  await writeFile(tmp, `${JSON.stringify(value, null, indent)}\n`, 'utf8')
  await rename(tmp, f)
}

// ---------------------------------------------------------------- the creator's video and song

const POST_DIR = /^[a-z0-9][a-z0-9-]{2,63}$/
const MAX_BYTES: Record<MotionMediaKind, number> = { video: 1536 * 1024 * 1024, lagu: 100 * 1024 * 1024 }
const EXTS: Record<MotionMediaKind, string[]> = { video: MOTION_VIDEO_EXTS, lagu: MOTION_SONG_EXTS }
const KINDS: MotionMediaKind[] = ['video', 'lagu']

export function motionKind(v: unknown): MotionMediaKind {
  if (v === 'video' || v === 'lagu') return v
  throw createError({ statusCode: 400, message: 'Jenis file tidak dikenal.' })
}

function draftDir(postId: string): string {
  if (!POST_DIR.test(postId)) throw createError({ statusCode: 400, message: 'Post tidak dikenal.' })
  return join(motionRoot(), '_draft', postId)
}
const sentDir = (id: string) => join(motionRoot(), id)
const mediaPath = (dir: string, kind: MotionMediaKind, m: MotionMedia) => join(dir, `${kind}.${m.ext}`)

function normalizeMedia(raw: Partial<MotionMedia> | null | undefined, kind: MotionMediaKind): MotionMedia | null {
  if (!raw || typeof raw !== 'object' || !EXTS[kind].includes(String(raw.ext))) return null
  const seconds = Number(raw.seconds)
  if (!(seconds > 0)) return null
  return {
    name: typeof raw.name === 'string' && raw.name ? raw.name.slice(0, 120) : `${kind}.${raw.ext}`,
    ext: String(raw.ext),
    seconds,
    bytes: Number(raw.bytes) || 0,
    uploadedAt: typeof raw.uploadedAt === 'string' ? raw.uploadedAt : new Date(0).toISOString(),
    width: Number(raw.width) || 0,
    height: Number(raw.height) || 0,
    audio: raw.audio === true,
  }
}

async function readMedia(dir: string, kind: MotionMediaKind): Promise<MotionMedia | null> {
  const m = normalizeMedia(await readJsonFile<MotionMedia>(join(dir, `${kind}.json`)), kind)
  return m && existsSync(mediaPath(dir, kind, m)) ? m : null
}

/** The video and song waiting in a post's form (a post id that is no folder name has none). */
export async function draftMotionMedia(postId: string): Promise<{ video: MotionMedia | null; lagu: MotionMedia | null }> {
  if (!POST_DIR.test(postId)) return { video: null, lagu: null }
  const dir = draftDir(postId)
  const [video, lagu] = await Promise.all([readMedia(dir, 'video'), readMedia(dir, 'lagu')])
  return { video, lagu }
}

/** Move one file (and its .json) to another folder: Windows refuses to rename a folder while the player reads a file in it. */
async function moveMedia(from: string, to: string, kind: MotionMediaKind, m: MotionMedia): Promise<void> {
  await mkdir(to, { recursive: true })
  await rename(mediaPath(from, kind, m), mediaPath(to, kind, m))
  await rename(join(from, `${kind}.json`), join(to, `${kind}.json`))
}

async function clearKind(dir: string, kind: MotionMediaKind): Promise<void> {
  for (const f of await readdir(dir).catch(() => [] as string[])) if (f.startsWith(`${kind}.`)) await rm(join(dir, f), { force: true })
}

/**
 * The video (or song) for a post's next motion video: the request body is the file itself, streamed to disk (never
 * held in memory), then read by ffmpeg. It replaces the one of its kind waiting there.
 */
export async function saveMotionMedia(event: H3Event, postId: string, kind: MotionMediaKind, rawName: string): Promise<MotionMedia> {
  const ffmpeg = findFfmpeg()
  if (!ffmpeg) throw createError({ statusCode: 501, message: 'ffmpeg belum terpasang. Pasang dengan `winget install ffmpeg`, lalu jalankan ulang studio.' })
  const dir = draftDir(postId)
  const name = rawName.replace(/[\\/]/g, '_').trim().slice(0, 120) || `${kind}.${EXTS[kind][0]}`
  const ext = extname(name).slice(1).toLowerCase()
  if (!EXTS[kind].includes(ext)) {
    throw createError({ statusCode: 415, message: kind === 'video' ? 'Video harus MP4, MOV, M4V, WEBM, atau MKV.' : 'Lagu harus MP3, M4A, AAC, WAV, OGG, OPUS, atau FLAC.' })
  }
  const max = MAX_BYTES[kind]
  const tooBig = `${kind === 'video' ? 'Video' : 'Lagu'} lebih dari ${Math.round(max / 1024 / 1024)} MB.`
  if (Number(getRequestHeader(event, 'content-length') || 0) > max) throw createError({ statusCode: 413, message: tooBig })

  await mkdir(dir, { recursive: true })
  const tmp = join(dir, `upload-${randomBytes(4).toString('hex')}.${ext}`)
  let size = 0
  const limit = new Transform({
    transform(chunk: Buffer, _enc, cb) {
      size += chunk.length
      cb(size > max ? new Error('terlalu besar') : null, chunk)
    },
  })
  try {
    await pipeline(event.node.req, limit, createWriteStream(`${tmp}.part`))
    await rename(`${tmp}.part`, tmp)
  } catch {
    await rm(`${tmp}.part`, { force: true })
    throw createError({ statusCode: size > max ? 413 : 400, message: size > max ? tooBig : 'Upload terputus. Coba lagi.' })
  }
  const info = size ? probeClip(ffmpeg, tmp) : null
  const ok = kind === 'video' ? !!info?.video && info.seconds > 0.5 : !!info?.audio && info.seconds > 3
  if (!info || !ok) {
    await rm(tmp, { force: true })
    throw createError({ statusCode: 415, message: !size ? 'Filenya kosong.' : kind === 'video' ? 'File ini tidak berisi gambar video yang bisa dibaca.' : 'File ini tidak berisi suara yang bisa dibaca.' })
  }
  if (info.seconds > MOTION_MAX_SECONDS + 0.5) {
    await rm(tmp, { force: true })
    throw createError({ statusCode: 400, message: `${kind === 'video' ? 'Video' : 'Lagu'} lebih dari ${MOTION_MAX_SECONDS / 60} menit. Potong dulu.` })
  }
  await clearKind(dir, kind)
  const media: MotionMedia = {
    name,
    ext,
    seconds: Math.round(info.seconds * 100) / 100,
    bytes: size,
    uploadedAt: new Date().toISOString(),
    width: kind === 'video' ? info.width : 0,
    height: kind === 'video' ? info.height : 0,
    audio: info.audio,
  }
  await rename(tmp, mediaPath(dir, kind, media))
  await writeJsonFile(join(dir, `${kind}.json`), media)
  return media
}

export async function removeMotionMedia(postId: string, kind: MotionMediaKind): Promise<void> {
  await clearKind(draftDir(postId), kind)
}

const TYPES: Record<string, string> = {
  mp4: 'video/mp4',
  mov: 'video/mp4',
  m4v: 'video/mp4',
  webm: 'video/webm',
  mkv: 'video/x-matroska',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  opus: 'audio/ogg',
  flac: 'audio/flac',
}
export const motionMediaType = (m: MotionMedia) => TYPES[m.ext] ?? 'application/octet-stream'

/** The video or song waiting in a post's form, to play it. */
export async function draftMotionFile(postId: string, kind: MotionMediaKind): Promise<{ abs: string; media: MotionMedia }> {
  const dir = draftDir(postId)
  const media = await readMedia(dir, kind)
  if (!media) throw createError({ statusCode: 404, message: kind === 'video' ? 'Belum ada video.' : 'Belum ada lagu.' })
  return { abs: mediaPath(dir, kind, media), media }
}

/** The video or song a motion video was sent with. */
export async function sentMotionFile(id: string, kind: MotionMediaKind): Promise<{ abs: string; media: MotionMedia }> {
  const rec = await motionRecord(id)
  const media = await readMedia(sentDir(rec.id), kind)
  if (!media) throw createError({ statusCode: 404, message: kind === 'video' ? 'Videonya tidak ada lagi di Studio.' : 'Video ini dikirim tanpa lagu.' })
  return { abs: mediaPath(sentDir(rec.id), kind, media), media }
}

// ---------------------------------------------------------------- the studio's list

function normalizeRecord(raw: Partial<MotionRecord> | null | undefined): MotionRecord | null {
  if (!raw || typeof raw !== 'object' || !MOTION_ID.test(String(raw.id)) || typeof raw.postId !== 'string') return null
  const video = normalizeMedia(raw.video, 'video')
  if (!video) return null
  return {
    id: String(raw.id),
    postId: raw.postId,
    title: typeof raw.title === 'string' ? raw.title : String(raw.id),
    headline: typeof raw.headline === 'string' ? raw.headline : '',
    pageName: typeof raw.pageName === 'string' ? raw.pageName : '',
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : new Date(0).toISOString(),
    options: normalizeMotionOptions(raw.options),
    prompt: typeof raw.prompt === 'string' ? raw.prompt : '',
    video,
    song: normalizeMedia(raw.song, 'lagu'),
    fase: raw.fase === 'render' ? 'render' : 'rencana',
    change: typeof raw.change === 'string' ? raw.change : '',
    revisedAt: typeof raw.revisedAt === 'string' ? raw.revisedAt : null,
    approvedAt: typeof raw.approvedAt === 'string' ? raw.approvedAt : null,
  }
}

export async function readMotions(): Promise<MotionRecord[]> {
  const raw = await readJsonFile<{ items?: unknown[] }>(storeFile())
  return (Array.isArray(raw?.items) ? raw.items : []).map(r => normalizeRecord(r as Partial<MotionRecord>)).filter((r): r is MotionRecord => !!r)
}

async function writeMotions(items: MotionRecord[]): Promise<void> {
  await writeJsonFile(storeFile(), { items })
}

let chain: Promise<unknown> = Promise.resolve()
function withMotionLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = chain.then(fn, fn)
  chain = run.catch(() => undefined)
  return run
}

async function listFiles(id: string): Promise<AnimFile[]> {
  const dir = join(animHasilDir(), id)
  let names: string[]
  try {
    names = (await readdir(dir, { withFileTypes: true })).filter(d => d.isFile() && !d.name.startsWith('.') && !d.name.endsWith('.tmp')).map(d => d.name)
  } catch {
    return []
  }
  const out: AnimFile[] = []
  for (const name of names.sort()) {
    const st = await stat(join(dir, name)).catch(() => null)
    if (st) out.push({ name, size: st.size, role: fileRole(id, name) })
  }
  return out
}

const BEAT_FRAME = /^ketukan-(\d{2,3})\.jpg$/
const beatFramePath = (id: string, n: number) => join(animHasilDir(), id, 'data', 'pratinjau', `ketukan-${String(n).padStart(2, '0')}.jpg`)

/** The beats Claude Code checked with a picture (data/pratinjau/ketukan-NN.jpg), in order. */
async function listBeatFrames(id: string): Promise<number[]> {
  const names = await readdir(join(animHasilDir(), id, 'data', 'pratinjau')).catch(() => [] as string[])
  return names.map(n => BEAT_FRAME.exec(n)?.[1]).filter((n): n is string => !!n).map(Number).sort((a, b) => a - b)
}

/** One motion video as the tab shows it: the queue's state and pass, the steps, the plan, the progress, the files. */
export async function motionView(rec: MotionRecord): Promise<MotionView> {
  const dir = join(animHasilDir(), rec.id)
  const planFile = join(dir, 'data', 'rencana.json')
  const [q, status, progress, video, files, planRaw, planStat, frames] = await Promise.all([
    readJsonFile<QueueFile>(join(queueDir(), `${rec.id}.json`)),
    readJsonFile<StatusFile>(join(dir, 'data', 'status.json')),
    readJsonFile<ProgressFile>(join(dir, 'data', 'progress.json')),
    readJsonFile<{ duration?: number }>(join(dir, 'data', 'video.json')),
    listFiles(rec.id),
    readJsonFile<unknown>(planFile),
    stat(planFile).catch(() => null),
    listBeatFrames(rec.id),
  ])
  const queue = q && ['menunggu', 'diterima', 'selesai', 'gagal'].includes(q.state)
    ? { state: q.state, fase: (q.fase === 'render' ? 'render' : 'rencana') as MotionFase, acceptedAt: q.accepted_at ?? null, finishedAt: q.finished_at ?? null }
    : null
  const steps = MOTION_STEPS.map((s) => {
    const r = status?.steps?.[s.key]
    const state: AnimStepState = r?.state && ['running', 'done', 'fix', 'failed'].includes(r.state) ? r.state : 'todo'
    return { key: s.key, label: s.label, state, seconds: typeof r?.seconds === 'number' ? r.seconds : null, result: typeof r?.result === 'string' ? r.result : null }
  })
  // a plan written before the creator asked for a change is the old one: it does not count until a new one lands
  const fresh = !!planStat && (!rec.revisedAt || planStat.mtimeMs > Date.parse(rec.revisedAt))
  const plan = fresh ? normalizePlan(planRaw) : null
  const running = steps.filter(s => s.state === 'running')
  const hasVideo = files.some(f => f.role === 'vo' || f.role === 'tanpa' || f.role === 'video')
  const live = running.length > 0 && progress !== null
  const shot = live ? await stat(progressPreview(rec.id)).catch(() => null) : null
  const log = (status?.history ?? [])
    .filter((h): h is NonNullable<typeof h> => !!h && typeof h.t === 'string')
    .slice(-LOG_LINES)
    .reverse()
    .map(h => ({ t: String(h.t), step: str(h.step), event: str(h.event) ?? 'note', text: str(h.text) }))
  return {
    ...rec,
    stage: motionStage(queue, steps, !!plan, hasVideo),
    queue,
    steps,
    current: running[running.length - 1]?.key ?? null,
    progress: live
      ? {
          label: progress.label ?? '',
          done: num(progress.done),
          total: num(progress.total),
          unit: str(progress.unit),
          since: str(progress.since),
          at: str(progress.at),
          frame: num(progress.frame),
          preview: shot ? Math.round(shot.mtimeMs) : null,
        }
      : null,
    log,
    plan,
    frames,
    files,
    duration: typeof video?.duration === 'number' ? video.duration : null,
    updated: status?.updated ?? null,
    folder: dir,
  }
}

/** A post's motion videos, newest first (all of them without a post id). */
export async function motionViews(postId?: string): Promise<MotionView[]> {
  const items = (await readMotions()).filter(m => !postId || m.postId === postId)
  const views = await Promise.all(items.map(motionView))
  return views.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

export async function motionRecord(id: string): Promise<MotionRecord> {
  const rec = MOTION_ID.test(id) ? (await readMotions()).find(m => m.id === id) : undefined
  if (!rec) throw createError({ statusCode: 404, message: 'Video motion ini tidak ada di Studio.' })
  return rec
}

const promptInput = (rec: MotionRecord): MotionPromptInput => ({
  id: rec.id,
  title: rec.title,
  postId: rec.postId === SOLO_ID ? null : rec.postId,
  headline: rec.headline,
  pageName: rec.pageName,
  options: rec.options,
  hasilDir: animHasilDir(),
  video: { path: mediaPath(sentDir(rec.id), 'video', rec.video), media: rec.video },
  song: rec.song ? { path: mediaPath(sentDir(rec.id), 'lagu', rec.song), media: rec.song } : null,
})

const titleOf = (headline: string, video: MotionMedia) => {
  const base = (headline || video.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ')).replace(/\s+/g, ' ').trim()
  const t = base.length > 72 ? `${base.slice(0, 72).replace(/\s+\S*$/, '')}…` : base
  return `Motion · ${t || 'video'}`
}

/**
 * Queue a motion video: the next free id (M01, M02 …), the creator's video and song moved next to the studio's
 * record, the first pass's prompt (the plan on the beat grid), the request in hasil-render/_antrian/<ID>.json
 * (state "menunggu", fase "rencana") and the studio's own record of it.
 */
export function requestMotion(post: { id: string; headline: string }, pageName: string, raw: Partial<MotionOptions>): Promise<MotionView> {
  return withMotionLock(async () => {
    const hasil = animHasilDir()
    if (!existsSync(hasil)) throw createError({ statusCode: 409, message: `Folder hasil-render tidak ditemukan (${hasil}). Atur NUXT_HASIL_DIR di .env.` })
    const options = normalizeMotionOptions(raw)
    const draft = await draftMotionMedia(post.id)
    const missing = motionMissing(options, draft.video)
    if (missing || !draft.video) throw createError({ statusCode: 400, message: missing || 'Upload videonya dulu.' })
    const used = [
      ...(await readdir(hasil).catch(() => [] as string[])),
      ...(await readdir(queueDir()).catch(() => [] as string[])),
      ...(await readMotions()).map(m => m.id),
    ]
    const id = nextMotionId(used)
    const from = draftDir(post.id)
    const to = sentDir(id)
    await rm(to, { recursive: true, force: true })
    const moved: MotionMediaKind[] = []
    try {
      for (const kind of KINDS) {
        const m = draft[kind]
        if (!m) continue
        await moveMedia(from, to, kind, m)
        moved.push(kind)
      }
      const now = new Date().toISOString()
      const rec: MotionRecord = {
        id,
        postId: post.id,
        title: titleOf(post.headline, draft.video),
        headline: post.headline,
        pageName,
        createdAt: now,
        options,
        prompt: '',
        video: draft.video,
        song: draft.lagu,
        fase: 'rencana',
        change: '',
        revisedAt: null,
        approvedAt: null,
      }
      rec.prompt = motionPrompt(promptInput(rec), 'rencana')
      const req: QueueFile = {
        id,
        type: 'produksi',
        title: rec.title,
        state: 'menunggu',
        requested_at: now,
        accepted_at: null,
        finished_at: null,
        prompt: rec.prompt,
        source: post.id === SOLO_ID ? `Studio Post ${pageName} (menu Video → Video motion baru, tanpa post)` : `Studio Post ${pageName} (menu Video → Video motion, post ${post.id})`,
        alur: null,
        fase: 'rencana',
      }
      await writeJsonFile(join(queueDir(), `${id}.json`), req, 1)
      await writeMotions([...(await readMotions()), rec])
      return motionView(rec)
    } catch (err) {
      // not queued after all: the files wait in the form again
      for (const kind of moved) {
        const m = draft[kind]
        if (m) await moveMedia(to, from, kind, m).catch(() => undefined)
      }
      throw err
    }
  })
}

const cleanChange = (s: unknown) => (typeof s === 'string' ? s.replace(/\r/g, '').trim().slice(0, 1500) : '')

/** Put the request back in the queue for its next pass (the chat watching the queue takes it again). */
async function requeue(rec: MotionRecord, fase: MotionFase, extra: Partial<QueueFile>): Promise<void> {
  const f = join(queueDir(), `${rec.id}.json`)
  const q = await readJsonFile<QueueFile>(f)
  const req: QueueFile = {
    id: rec.id,
    type: 'produksi',
    title: rec.title,
    requested_at: q?.requested_at ?? rec.createdAt,
    accepted_at: null,
    finished_at: null,
    source: q?.source ?? `Studio Post ${rec.pageName} (menu Video → Video motion)`,
    alur: null,
    ...extra,
    state: 'menunggu',
    prompt: rec.prompt,
    fase,
  }
  await writeJsonFile(f, req, 1)
}

/**
 * The creator approved the plan on the beat grid (with an optional last change): the second pass goes into the
 * queue, to write the code, check one frame per beat, and render.
 */
export function approveMotion(id: string, change?: unknown): Promise<MotionView> {
  return withMotionLock(async () => {
    const rec = await motionRecord(id)
    const view = await motionView(rec)
    if (view.stage !== 'setuju') throw createError({ statusCode: 409, message: view.stage === 'rencana' || view.stage === 'antre' ? 'Rencananya belum siap.' : `${id} tidak sedang menunggu persetujuan.` })
    const now = new Date().toISOString()
    rec.fase = 'render'
    rec.change = cleanChange(change)
    rec.approvedAt = now
    rec.prompt = motionPrompt(promptInput(rec), 'render', rec.change)
    await requeue(rec, 'render', { approved_at: now })
    await writeMotions((await readMotions()).map(m => (m.id === id ? rec : m)))
    return motionView(rec)
  })
}

/** The creator wants the plan changed: the first pass goes into the queue again, with what to change. */
export function reviseMotion(id: string, change: unknown): Promise<MotionView> {
  return withMotionLock(async () => {
    const rec = await motionRecord(id)
    const what = cleanChange(change)
    if (!what) throw createError({ statusCode: 400, message: 'Tulis dulu apa yang mau diubah dari rencananya.' })
    const view = await motionView(rec)
    if (view.stage !== 'setuju') throw createError({ statusCode: 409, message: `${id} tidak sedang menunggu persetujuan.` })
    rec.fase = 'rencana'
    rec.change = what
    rec.revisedAt = new Date().toISOString()
    rec.prompt = motionPrompt(promptInput(rec), 'rencana', what)
    await requeue(rec, 'rencana', {})
    await writeMotions((await readMotions()).map(m => (m.id === id ? rec : m)))
    return motionView(rec)
  })
}

/**
 * Take a request back while nobody works on it (waiting in the queue, or a plan waiting for approval), or forget one
 * that is gone from the queue without a result. Its video and song go back to the form when the form has none.
 */
export function cancelMotion(id: string): Promise<void> {
  return withMotionLock(async () => {
    const rec = await motionRecord(id)
    const view = await motionView(rec)
    if (!['antre', 'setuju', 'hilang'].includes(view.stage)) {
      throw createError({ statusCode: 409, message: `${id} sudah ${view.stage === 'siap' ? 'jadi' : 'dikerjakan Claude Code'}, jadi tidak bisa dibatalkan dari sini.` })
    }
    if (view.queue) await unlink(join(queueDir(), `${id}.json`)).catch(() => undefined)
    const sent = sentDir(id)
    if (existsSync(sent)) {
      const back = draftDir(rec.postId)
      const waiting = await draftMotionMedia(rec.postId)
      for (const kind of KINDS) {
        const m = await readMedia(sent, kind)
        if (m && !waiting[kind]) await moveMedia(sent, back, kind, m).catch(() => undefined)
      }
      await rm(sent, { recursive: true, force: true })
    }
    await writeMotions((await readMotions()).filter(m => m.id !== id))
  })
}

/** A file of a finished motion video, only one listed in its folder. */
export async function motionFile(id: string, name: string): Promise<{ abs: string; file: AnimFile }> {
  await motionRecord(id)
  const file = (await listFiles(id)).find(f => f.name === name)
  if (!file) throw createError({ statusCode: 404, message: 'File tidak ditemukan.' })
  return { abs: join(animHasilDir(), id, file.name), file }
}

/** The checked picture of one beat (data/pratinjau/ketukan-NN.jpg). */
export async function motionBeatFrame(id: string, n: number): Promise<string> {
  await motionRecord(id)
  if (!(Number.isInteger(n) && n >= 1 && n <= 999)) throw createError({ statusCode: 400, message: 'Ketukan tidak dikenal.' })
  const f = beatFramePath(id, n)
  if (!existsSync(f)) throw createError({ statusCode: 404, message: 'Belum ada gambar untuk ketukan ini.' })
  return f
}
