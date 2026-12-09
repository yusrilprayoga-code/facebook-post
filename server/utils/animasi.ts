// The animated videos of the Video menu (see shared/animasi.ts): the studio's own list of them (data/animasi.json),
// the production request it writes to hasil-render/_antrian/<ID>.json (the queue the Ruang Produksi website and the
// Claude Code chat share), and what it reads back from hasil-render/<ID>/. That folder is the pipeline's (status.py
// and its publish step write it); the studio never writes there.
// The creator's own voice-over lives with the studio: data/animasi/_draft/<post>/ while the form is filled in, then
// data/animasi/<ID>/ once sent (the prompt gives its path, as WSL sees it, to the maker).
import { randomBytes } from 'node:crypto'
import { createWriteStream, existsSync } from 'node:fs'
import { mkdir, readdir, readFile, rename, rm, stat, unlink, writeFile } from 'node:fs/promises'
import { dirname, extname, join, resolve } from 'node:path'
import { Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { H3Event } from 'h3'
import { ANIM_ID, ANIM_STEPS, animPrompt, animStage, defaultBrief, fileRole, nextAnimId, normalizeAnimOptions, SOLO_ID, transcriptText, VO_EXTS, VO_MAX_SECONDS } from '../../shared/animasi'
import type { AnimFile, AnimOptions, AnimRecord, AnimStepState, AnimView, AnimVo } from '../../shared/animasi'
import { stripMarks } from '../../shared/render/text'
import type { Brand, PostDoc } from '../../shared/types'
import type { MomentPreset } from '../../shared/video/moments'
import type { Caption, VideoDoc } from '../../shared/video/types'

/**
 * hasil-render: where the pipeline puts finished videos and where its queue lives. NUXT_HASIL_DIR, else the folder
 * next to the studio (E:\facebook-project\hasil-render), the same default as Ruang Produksi. Read from the
 * environment, not nuxt.config, so adding it never restarted a running studio.
 */
export function animHasilDir(): string {
  return resolve(process.env.NUXT_HASIL_DIR || join(process.cwd(), '..', 'hasil-render'))
}
const queueDir = () => join(animHasilDir(), '_antrian')
const storeFile = () => join(studioPaths().data, 'animasi.json')

/** The queue file as the pipeline (status.py) and Ruang Produksi read and write it. */
interface QueueFile {
  id: string
  type?: string
  title: string
  state: 'menunggu' | 'diterima' | 'selesai' | 'gagal'
  requested_at: string
  accepted_at: string | null
  finished_at: string | null
  prompt: string
  source: string
  alur: null
}

interface StatusFile {
  updated?: string
  steps?: Record<string, { state?: AnimStepState; seconds?: number | null; result?: string } | undefined>
  history?: Array<{ t?: unknown; step?: unknown; event?: unknown; text?: unknown } | null>
}

/** data/progress.json as reel_progress.py and frames_progress.py write it. */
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

/** The small picture of the newest finished frame, while a step runs (frames_progress.py writes it). */
export const progressPreview = (id: string) => join(animHasilDir(), id, 'data', 'pratinjau', 'proses.jpg')

async function readJsonFile<T>(f: string): Promise<T | null> {
  try {
    return JSON.parse(await readFile(f, 'utf8')) as T
  } catch {
    // missing, or half-written by WSL right now: the next poll reads it
    return null
  }
}

async function writeJsonFile(f: string, value: unknown, indent = 2): Promise<void> {
  await mkdir(dirname(f), { recursive: true })
  // the queue watcher reads *.json only, so it never sees the half-written .tmp
  const tmp = `${f}.${randomBytes(3).toString('hex')}.tmp`
  await writeFile(tmp, `${JSON.stringify(value, null, indent)}\n`, 'utf8')
  await rename(tmp, f)
}

// ---------------------------------------------------------------- the creator's voice-over

const voRoot = () => join(studioPaths().data, 'animasi')
const POST_DIR = /^[a-z0-9][a-z0-9-]{2,63}$/
const VO_MAX_BYTES = 300 * 1024 * 1024 // three minutes of video from a phone

function draftDir(postId: string): string {
  if (!POST_DIR.test(postId)) throw createError({ statusCode: 400, message: 'Post tidak dikenal.' })
  return join(voRoot(), '_draft', postId)
}
const sentDir = (id: string) => join(voRoot(), id)
const voFile = (dir: string, vo: AnimVo) => join(dir, `vo.${vo.ext}`)

function normalizeVo(raw: Partial<AnimVo> | null | undefined): AnimVo | null {
  if (!raw || typeof raw !== 'object' || !VO_EXTS.includes(String(raw.ext))) return null
  const seconds = Number(raw.seconds)
  if (!(seconds > 0)) return null
  return {
    name: typeof raw.name === 'string' && raw.name ? raw.name.slice(0, 120) : `vo.${raw.ext}`,
    ext: String(raw.ext),
    seconds,
    bytes: Number(raw.bytes) || 0,
    uploadedAt: typeof raw.uploadedAt === 'string' ? raw.uploadedAt : new Date(0).toISOString(),
  }
}

async function readVo(dir: string): Promise<AnimVo | null> {
  const vo = normalizeVo(await readJsonFile<AnimVo>(join(dir, 'vo.json')))
  return vo && existsSync(voFile(dir, vo)) ? vo : null
}

/** The voice-over waiting in a post's form, if any (a post id that is no folder name rejects, it does not throw). */
export async function draftVo(postId: string): Promise<AnimVo | null> {
  return readVo(draftDir(postId))
}

/**
 * Move a voice-over (its sound and vo.json) to another folder, file by file: Windows refuses to rename a folder while
 * a file in it is open, and the player in the tab may be reading it right then.
 */
async function moveVo(from: string, to: string, vo: AnimVo): Promise<void> {
  await mkdir(to, { recursive: true })
  await rename(voFile(from, vo), voFile(to, vo))
  await rename(join(from, 'vo.json'), join(to, 'vo.json'))
  await rm(from, { recursive: true, force: true }).catch(() => undefined)
}

/**
 * A voice-over for a post's next animation: the request body is the file itself, streamed to disk (never held in
 * memory), then read by ffmpeg for its length. It replaces the one waiting there.
 */
export async function saveDraftVo(event: H3Event, postId: string, rawName: string): Promise<AnimVo> {
  const ffmpeg = findFfmpeg()
  if (!ffmpeg) throw createError({ statusCode: 501, message: 'ffmpeg belum terpasang. Pasang dengan `winget install ffmpeg`, lalu jalankan ulang studio.' })
  const dir = draftDir(postId)
  const name = rawName.replace(/[\\/]/g, '_').trim().slice(0, 120) || 'vo.m4a'
  const ext = extname(name).slice(1).toLowerCase()
  if (!VO_EXTS.includes(ext)) throw createError({ statusCode: 415, message: 'VO harus berupa audio (MP3, M4A, WAV, OGG, FLAC) atau video (MP4, MOV, WEBM).' })
  const tooBig = `VO lebih dari ${VO_MAX_BYTES / 1024 / 1024} MB. Kirim suaranya saja (MP3 atau M4A).`
  if (Number(getRequestHeader(event, 'content-length') || 0) > VO_MAX_BYTES) throw createError({ statusCode: 413, message: tooBig })

  await mkdir(dir, { recursive: true })
  const tmp = join(dir, `upload-${randomBytes(4).toString('hex')}.${ext}`)
  let size = 0
  const limit = new Transform({
    transform(chunk: Buffer, _enc, cb) {
      size += chunk.length
      cb(size > VO_MAX_BYTES ? new Error('terlalu besar') : null, chunk)
    },
  })
  try {
    await pipeline(event.node.req, limit, createWriteStream(`${tmp}.part`))
    await rename(`${tmp}.part`, tmp)
  } catch {
    await rm(`${tmp}.part`, { force: true })
    throw createError({ statusCode: size > VO_MAX_BYTES ? 413 : 400, message: size > VO_MAX_BYTES ? tooBig : 'Upload terputus. Coba lagi.' })
  }
  const info = size ? probeClip(ffmpeg, tmp) : null
  if (!info || !info.audio || !(info.seconds > 0.3)) {
    await rm(tmp, { force: true })
    throw createError({ statusCode: 415, message: size ? 'File ini tidak berisi suara yang bisa dibaca.' : 'File VO-nya kosong.' })
  }
  if (info.seconds > VO_MAX_SECONDS + 0.5) {
    await rm(tmp, { force: true })
    throw createError({ statusCode: 400, message: `VO lebih dari ${VO_MAX_SECONDS / 60} menit. Untuk satu video pendek, potong dulu.` })
  }
  for (const f of await readdir(dir)) if (f.startsWith('vo.')) await rm(join(dir, f), { force: true })
  await rename(tmp, join(dir, `vo.${ext}`))
  const vo: AnimVo = { name, ext, seconds: Math.round(info.seconds * 100) / 100, bytes: size, uploadedAt: new Date().toISOString() }
  await writeJsonFile(join(dir, 'vo.json'), vo)
  return vo
}

export async function removeDraftVo(postId: string): Promise<void> {
  await rm(draftDir(postId), { recursive: true, force: true })
}

/** What the waiting voice-over says, written by Gemini (the one service that hears audio), as lines to correct. */
export async function transcribeDraftVo(postId: string): Promise<{ transcript: string; phrases: Caption[] }> {
  const dir = draftDir(postId)
  const vo = await readVo(dir)
  if (!vo) throw createError({ statusCode: 404, message: 'Upload VO-nya dulu.' })
  const ffmpeg = findFfmpeg()
  if (!ffmpeg) throw createError({ statusCode: 501, message: 'ffmpeg belum terpasang. Pasang dengan `winget install ffmpeg`, lalu jalankan ulang studio.' })
  const plan = geminiAudioPlan(aiConfig())
  if (!plan) throw createError({ statusCode: 400, message: 'Transkrip otomatis butuh Gemini (satu-satunya layanan yang bisa mendengar audio): isi GEMINI_API_KEY, lalu jalankan ulang studio. Tanpa itu, tulis sendiri kata-kata VO-nya.' })
  let phrases: Caption[]
  try {
    phrases = await transcribeAudio(ffmpeg, voFile(dir, vo), vo.seconds, plan)
  } catch (err) {
    throw createError({ statusCode: 502, message: `Gemini gagal mendengar VO-nya: ${aiErrorText(err)}` })
  }
  return { transcript: transcriptText(phrases), phrases }
}

const VO_TYPES: Record<string, string> = {
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  opus: 'audio/ogg',
  flac: 'audio/flac',
  webm: 'audio/webm',
  mp4: 'video/mp4',
  mov: 'video/mp4',
  m4v: 'video/mp4',
}
export const voType = (vo: AnimVo) => VO_TYPES[vo.ext] ?? 'application/octet-stream'

/** The voice-over waiting in a post's form, to play it. */
export async function draftVoFile(postId: string): Promise<{ abs: string; vo: AnimVo }> {
  const dir = draftDir(postId)
  const vo = await readVo(dir)
  if (!vo) throw createError({ statusCode: 404, message: 'Belum ada VO.' })
  return { abs: voFile(dir, vo), vo }
}

/** The voice-over a production was sent with. */
export async function sentVoFile(id: string): Promise<{ abs: string; vo: AnimVo }> {
  const rec = await animRecord(id)
  const vo = rec.vo ? await readVo(sentDir(rec.id)) : null
  if (!vo) throw createError({ statusCode: 404, message: 'Video ini dibuat tanpa VO dari kamu.' })
  return { abs: voFile(sentDir(rec.id), vo), vo }
}

// ---------------------------------------------------------------- the studio's list

function normalizeRecord(raw: Partial<AnimRecord> | null | undefined): AnimRecord | null {
  if (!raw || typeof raw !== 'object' || !ANIM_ID.test(String(raw.id)) || typeof raw.postId !== 'string') return null
  return {
    id: String(raw.id),
    postId: raw.postId,
    title: typeof raw.title === 'string' ? raw.title : String(raw.id),
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : new Date(0).toISOString(),
    options: normalizeAnimOptions(raw.options),
    prompt: typeof raw.prompt === 'string' ? raw.prompt : '',
    vo: normalizeVo(raw.vo),
  }
}

export async function readAnimations(): Promise<AnimRecord[]> {
  const raw = await readJsonFile<{ items?: unknown[] }>(storeFile())
  return (Array.isArray(raw?.items) ? raw.items : []).map(r => normalizeRecord(r as Partial<AnimRecord>)).filter((r): r is AnimRecord => !!r)
}

async function writeAnimations(items: AnimRecord[]): Promise<void> {
  await writeJsonFile(storeFile(), { items })
}

let chain: Promise<unknown> = Promise.resolve()
function withAnimLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = chain.then(fn, fn)
  chain = run.catch(() => undefined)
  return run
}

async function listAnimFiles(id: string): Promise<AnimFile[]> {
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

/** One animation as the tab shows it: the queue's state, the pipeline's steps and progress, the finished files. */
export async function animView(rec: AnimRecord): Promise<AnimView> {
  const dir = join(animHasilDir(), rec.id)
  const [q, status, progress, video, files] = await Promise.all([
    readJsonFile<QueueFile>(join(queueDir(), `${rec.id}.json`)),
    readJsonFile<StatusFile>(join(dir, 'data', 'status.json')),
    readJsonFile<ProgressFile>(join(dir, 'data', 'progress.json')),
    readJsonFile<{ duration?: number }>(join(dir, 'data', 'video.json')),
    listAnimFiles(rec.id),
  ])
  const queue = q && ['menunggu', 'diterima', 'selesai', 'gagal'].includes(q.state) ? { state: q.state, acceptedAt: q.accepted_at ?? null, finishedAt: q.finished_at ?? null } : null
  const steps = ANIM_STEPS.filter(s => s.key !== 'latar' || status?.steps?.latar).map((s) => {
    const r = status?.steps?.[s.key]
    const state: AnimStepState = r?.state && ['running', 'done', 'fix', 'failed'].includes(r.state) ? r.state : 'todo'
    return { key: s.key, label: s.label, state, seconds: typeof r?.seconds === 'number' ? r.seconds : null, result: typeof r?.result === 'string' ? r.result : null }
  })
  const running = steps.filter(s => s.state === 'running')
  const hasVideo = files.some(f => f.role === 'vo' || f.role === 'tanpa' || f.role === 'video')
  const captions = files.find(f => f.role === 'captions')
  const caption = captions ? await readFile(join(dir, captions.name), 'utf8').catch(() => null) : null
  const live = running.length > 0 && progress !== null
  const shot = live ? await stat(progressPreview(rec.id)).catch(() => null) : null
  const log = (status?.history ?? [])
    .filter((h): h is NonNullable<typeof h> => !!h && typeof h.t === 'string')
    .slice(-LOG_LINES)
    .reverse()
    .map(h => ({ t: String(h.t), step: str(h.step), event: str(h.event) ?? 'note', text: str(h.text) }))
  return {
    ...rec,
    stage: animStage(queue, steps, hasVideo),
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
    files,
    caption: caption?.replace(/\r/g, '').trim() || null,
    duration: typeof video?.duration === 'number' ? video.duration : null,
    updated: status?.updated ?? null,
    folder: dir,
  }
}

/** A post's animations, newest first (all of them without a post). */
export async function animViews(postId?: string): Promise<AnimView[]> {
  const items = (await readAnimations()).filter(a => !postId || a.postId === postId)
  const views = await Promise.all(items.map(animView))
  return views.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

export async function animRecord(id: string): Promise<AnimRecord> {
  const rec = ANIM_ID.test(id) ? (await readAnimations()).find(a => a.id === id) : undefined
  if (!rec) throw createError({ statusCode: 404, message: 'Video animasi ini tidak ada di Studio.' })
  return rec
}

const firstLine = (s: string) => s.split('\n').map(l => l.replace(/^\[[\d:.]+\]\s*/, '').replace(/^[•\-*\s]+/, '').trim()).find(Boolean) ?? ''

/**
 * The request's title on the board: an ad after its product; a general video after the first line of its idea, of
 * what its voice-over says, or the voice-over file's name; a fact video after its post (or its first fact).
 */
const titleOf = (post: PostDoc, moment: MomentPreset | null, options: AnimOptions, vo: AnimVo | null) => {
  const voName = vo ? vo.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ') : ''
  const base = options.kind === 'iklan' && options.product.name
    ? `Iklan ${options.product.name}`
    : options.kind === 'umum'
      ? firstLine(options.idea) || firstLine(options.transcript) || voName || stripMarks(post.headline)
      : (moment?.title ?? (stripMarks(post.headline) || firstLine(options.brief)))
  const t = base.replace(/\s+/g, ' ').trim()
  return (t.length > 80 ? `${t.slice(0, 80).replace(/\s+\S*$/, '')}…` : t) || 'Video animasi'
}

/** The stand-in post of an animation without one (menu Video → Video animasi baru): nothing but the page's hashtags. */
export function soloPost(brand: Brand): PostDoc {
  return { id: SOLO_ID, headline: '', caption: '', hashtags: [...brand.hashtags], source: { kind: 'paste' }, credit: '', photo: null } as unknown as PostDoc
}

/**
 * Queue a production: the next free explainer id (E02, E03 …), the creator's voice-over moved next to the studio's
 * record, the full prompt, the request in hasil-render/_antrian/<ID>.json (state "menunggu") and the studio's own
 * record of it.
 */
export function requestAnimation(post: PostDoc, brand: Brand, doc: VideoDoc | null, moment: MomentPreset | null, raw: Partial<AnimOptions>): Promise<AnimView> {
  return withAnimLock(async () => {
    const hasil = animHasilDir()
    if (!existsSync(hasil)) throw createError({ statusCode: 409, message: `Folder hasil-render tidak ditemukan (${hasil}). Atur NUXT_HASIL_DIR di .env.` })
    const options = normalizeAnimOptions(raw)
    if (options.kind === 'fakta') {
      options.brief ||= defaultBrief(post, doc)
      if (!options.brief) throw createError({ statusCode: 400, message: 'Tulis dulu apa yang diceritakan videonya.' })
    } else if (options.kind === 'iklan' && !options.product.name) {
      throw createError({ statusCode: 400, message: 'Tulis dulu nama produknya.' })
    } else if (options.kind === 'umum' && !options.idea && options.voice !== 'upload') {
      throw createError({ statusCode: 400, message: 'Tulis dulu ide ceritanya, atau upload VO-mu.' })
    }
    const draft = options.voice === 'upload' ? await readVo(draftDir(post.id)) : null
    if (options.voice === 'upload' && !draft) throw createError({ statusCode: 400, message: 'Upload VO-mu dulu, atau pilih suara AI.' })
    const used = [
      ...(await readdir(hasil).catch(() => [] as string[])),
      ...(await readdir(queueDir()).catch(() => [] as string[])),
      ...(await readAnimations()).map(a => a.id),
    ]
    const id = nextAnimId(used)
    const title = titleOf(post, moment, options, draft)
    const photo = post.photo ? mediaFile(post.photo.mediaId) : null
    // the voice-over goes with the request: the prompt names the file the maker will hear
    if (draft) {
      await rm(sentDir(id), { recursive: true, force: true })
      await moveVo(draftDir(post.id), sentDir(id), draft)
    }
    try {
      const prompt = animPrompt({
        id,
        title,
        post,
        pageName: brand.pageName,
        palette: brand.palette,
        options,
        hasilDir: hasil,
        photo,
        vo: draft ? { path: voFile(sentDir(id), draft), vo: draft } : null,
        moment: moment ? { about: `${moment.title}, ${moment.when}. ${moment.summary}`, facts: moment.facts, sources: moment.sources } : null,
      })
      const now = new Date().toISOString()
      const req: QueueFile = {
        id,
        type: 'produksi',
        title,
        state: 'menunggu',
        requested_at: now,
        accepted_at: null,
        finished_at: null,
        prompt,
        source: post.id === SOLO_ID ? `Studio Post ${brand.pageName} (menu Video → Video animasi baru, tanpa post)` : `Studio Post ${brand.pageName} (menu Video → Video animasi, post ${post.id})`,
        alur: null,
      }
      await writeJsonFile(join(queueDir(), `${id}.json`), req, 1)
      const rec: AnimRecord = { id, postId: post.id, title, createdAt: now, options, prompt, vo: draft }
      await writeAnimations([...(await readAnimations()), rec])
      return animView(rec)
    } catch (err) {
      // not queued after all: the voice-over waits in the form again
      if (draft) await moveVo(sentDir(id), draftDir(post.id), draft).catch(() => undefined)
      throw err
    }
  })
}

/**
 * Take a request back while nobody has started it (it leaves the queue), or forget one that is gone from the queue
 * without a result. Its voice-over goes back to the form, so it can be sent again. Once the pipeline has begun, the
 * request belongs to the chat making it.
 */
export function cancelAnimation(id: string): Promise<void> {
  return withAnimLock(async () => {
    const rec = await animRecord(id)
    const view = await animView(rec)
    if (view.stage !== 'antre' && view.stage !== 'hilang') throw createError({ statusCode: 409, message: `${id} sudah ${view.stage === 'siap' ? 'jadi' : 'dikerjakan Claude Code'}, jadi tidak bisa dibatalkan dari sini.` })
    if (view.queue) await unlink(join(queueDir(), `${id}.json`)).catch(() => undefined)
    if (existsSync(sentDir(id))) {
      const back = draftDir(rec.postId)
      const sent = await readVo(sentDir(id))
      if (sent && !(await readVo(back))) {
        await rm(back, { recursive: true, force: true })
        await moveVo(sentDir(id), back, sent)
      } else {
        await rm(sentDir(id), { recursive: true, force: true })
      }
    }
    await writeAnimations((await readAnimations()).filter(a => a.id !== id))
  })
}

/** A file of a finished animation, only one listed in its folder. */
export async function animFile(id: string, name: string): Promise<{ abs: string; file: AnimFile }> {
  await animRecord(id)
  const file = (await listAnimFiles(id)).find(f => f.name === name)
  if (!file) throw createError({ statusCode: 404, message: 'File tidak ditemukan.' })
  return { abs: join(animHasilDir(), id, file.name), file }
}

// the Ruang Produksi website (transform-ui), when it runs (NUXT_PRODUKSI_URL; with the studio on :3000 its dev
// server takes the next port): the tab links to its page of the video
let ruang: { at: number; up: boolean } | null = null
export async function ruangProduksi(): Promise<{ url: string; up: boolean }> {
  const url = String(process.env.NUXT_PRODUKSI_URL ?? 'http://localhost:3001').replace(/\/+$/, '')
  if (!url) return { url: '', up: false }
  if (!ruang || Date.now() - ruang.at > 15_000) {
    let up = false
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(900) })
      up = res.ok && (await res.text()).includes('Ruang Produksi')
    } catch {
      up = false
    }
    ruang = { at: Date.now(), up }
  }
  return { url, up: ruang.up }
}
