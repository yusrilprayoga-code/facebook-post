// The animated videos of the Video menu (see shared/animasi.ts): the studio's own list of them (data/animasi.json),
// the production request it writes to hasil-render/_antrian/<ID>.json (the queue the Ruang Produksi website and the
// Claude Code chat share), and what it reads back from hasil-render/<ID>/. That folder is the pipeline's (status.py
// and its publish step write it); the studio never writes there.
import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readdir, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { ANIM_ID, ANIM_STEPS, animPrompt, animStage, defaultBrief, fileRole, nextAnimId, normalizeAnimOptions } from '../../shared/animasi'
import type { AnimFile, AnimOptions, AnimRecord, AnimStepState, AnimView } from '../../shared/animasi'
import { stripMarks } from '../../shared/render/text'
import type { Brand, PostDoc } from '../../shared/types'
import type { MomentPreset } from '../../shared/video/moments'
import type { VideoDoc } from '../../shared/video/types'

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
}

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

function normalizeRecord(raw: Partial<AnimRecord> | null | undefined): AnimRecord | null {
  if (!raw || typeof raw !== 'object' || !ANIM_ID.test(String(raw.id)) || typeof raw.postId !== 'string') return null
  return {
    id: String(raw.id),
    postId: raw.postId,
    title: typeof raw.title === 'string' ? raw.title : String(raw.id),
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : new Date(0).toISOString(),
    options: normalizeAnimOptions(raw.options),
    prompt: typeof raw.prompt === 'string' ? raw.prompt : '',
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
    readJsonFile<{ label?: string; done?: number | null; total?: number | null }>(join(dir, 'data', 'progress.json')),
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
  return {
    ...rec,
    stage: animStage(queue, steps, hasVideo),
    queue,
    steps,
    current: running[running.length - 1]?.key ?? null,
    progress: running.length && progress ? { label: progress.label ?? '', done: progress.done ?? null, total: progress.total ?? null } : null,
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

const titleOf = (post: PostDoc, moment: MomentPreset | null) => {
  const t = (moment?.title ?? stripMarks(post.headline)).replace(/\s+/g, ' ').trim()
  return (t.length > 80 ? `${t.slice(0, 80).replace(/\s+\S*$/, '')}…` : t) || 'Video animasi'
}

/**
 * Queue a production: the next free explainer id (E02, E03 …), the full prompt, the request in
 * hasil-render/_antrian/<ID>.json (state "menunggu") and the studio's own record of it.
 */
export function requestAnimation(post: PostDoc, brand: Brand, doc: VideoDoc | null, moment: MomentPreset | null, raw: Partial<AnimOptions>): Promise<AnimView> {
  return withAnimLock(async () => {
    const hasil = animHasilDir()
    if (!existsSync(hasil)) throw createError({ statusCode: 409, message: `Folder hasil-render tidak ditemukan (${hasil}). Atur NUXT_HASIL_DIR di .env.` })
    const options = normalizeAnimOptions(raw)
    options.brief ||= defaultBrief(post, doc)
    if (!options.brief) throw createError({ statusCode: 400, message: 'Tulis dulu apa yang diceritakan videonya.' })
    const used = [
      ...(await readdir(hasil).catch(() => [] as string[])),
      ...(await readdir(queueDir()).catch(() => [] as string[])),
      ...(await readAnimations()).map(a => a.id),
    ]
    const id = nextAnimId(used)
    const title = titleOf(post, moment)
    const photo = post.photo ? mediaFile(post.photo.mediaId) : null
    const prompt = animPrompt({
      id,
      title,
      post,
      pageName: brand.pageName,
      palette: brand.palette,
      options,
      hasilDir: hasil,
      photo,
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
      source: `Studio Post ${brand.pageName} (menu Video → Video animasi, post ${post.id})`,
      alur: null,
    }
    await writeJsonFile(join(queueDir(), `${id}.json`), req, 1)
    const rec: AnimRecord = { id, postId: post.id, title, createdAt: now, options, prompt }
    await writeAnimations([...(await readAnimations()), rec])
    return animView(rec)
  })
}

/**
 * Take a request back while nobody has started it (it leaves the queue), or forget one that is gone from the queue
 * without a result. Once the pipeline has begun, it belongs to the chat making it.
 */
export function cancelAnimation(id: string): Promise<void> {
  return withAnimLock(async () => {
    const view = await animView(await animRecord(id))
    if (view.stage !== 'antre' && view.stage !== 'hilang') throw createError({ statusCode: 409, message: `${id} sudah ${view.stage === 'siap' ? 'jadi' : 'dikerjakan Claude Code'}, jadi tidak bisa dibatalkan dari sini.` })
    if (view.queue) await unlink(join(queueDir(), `${id}.json`)).catch(() => undefined)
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
