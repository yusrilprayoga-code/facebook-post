// TikTok videos on disk: the plan per post (or sky event) in data/video/<id>.json, the creator's own footage in
// data/clips/<id>/, finished videos in output/tiktok/<date>/ (an .mp4 and a .txt with caption and script).
import { existsSync } from 'node:fs'
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { join, resolve, sep } from 'node:path'
import { randomBytes } from 'node:crypto'
import { z } from 'zod'
import { normalizeTag } from '../../shared/brand'
import { hashString } from '../../shared/random'
import { stripMarks } from '../../shared/render/text'
import type { MomentInfo, VideoSummary } from '../../shared/api'
import type { Brand, PostDoc } from '../../shared/types'
import { MOMENTS, activeMoments, isMomentId, momentById, momentPlan, momentPost } from '../../shared/video/moments'
import type { MomentPreset } from '../../shared/video/moments'
import {
  LIMITS, cardsFromShots, cartCaption, cartSeconds, chooseIdea, defaultStyle, docFromPlan, fullTiktokCaption, newVideoDoc, normalizeCard, normalizeCart,
  normalizeCaptions, normalizeIdea, normalizeScene, normalizeShoot, normalizeStyle, normalizeTracks, stampTag, voScript,
} from '../../shared/video/plan'
import { offlineShoot, shootText } from '../../shared/video/shoot'
import { STRIP_H, STRIP_W, captionsOn, normalizeEdit, normalizeMarks, segmentsOf } from '../../shared/video/timeline'
import type { CartMusic, Clip, OverlayCard, ProductIdea, VideoDoc, VideoRender, VideoScene } from '../../shared/video/types'
import type { VideoJob } from './videoEncode'
import type { VideoInputs } from './videoRender'

const DOC_ID = /^(?:[a-z0-9]{6,40}|momen-[a-z0-9-]{3,40})$/

function videoDir(): string {
  return join(studioPaths().data, 'video')
}

function videoFile(id: string): string {
  if (!DOC_ID.test(id)) throw createError({ statusCode: 400, message: 'ID video tidak valid.' })
  return join(videoDir(), `${id}.json`)
}

// ---------- the creator's footage ----------

export function clipsDir(id: string): string {
  if (!DOC_ID.test(id)) throw createError({ statusCode: 400, message: 'ID video tidak valid.' })
  return join(studioPaths().data, 'clips', id)
}

export function clipPath(id: string, clip: Pick<Clip, 'id' | 'ext'>): string {
  return join(clipsDir(id), `${clip.id}.${clip.ext}`)
}

/** A light H.264 copy of a clip the browser can play smoothly (the editor's player). */
export function proxyPath(id: string, clip: Pick<Clip, 'id'>): string {
  return join(clipsDir(id), `${clip.id}.proxy.mp4`)
}

/** A strip of small frames of a clip, one every stripStep seconds (the editor's timeline). Its frame size is in the
 *  name, so a strip made at another size is never read as this one. */
export function stripPath(id: string, clip: Pick<Clip, 'id'>): string {
  return join(clipsDir(id), `${clip.id}.strip-${STRIP_W}x${STRIP_H}.jpg`)
}

export function musicPath(id: string, m: Pick<CartMusic, 'id' | 'ext'>): string {
  return join(clipsDir(id), `${m.id}.${m.ext}`)
}

export async function removeClipFile(id: string, clip: Pick<Clip, 'id' | 'ext'>): Promise<void> {
  await rm(clipPath(id, clip), { force: true })
  await rm(proxyPath(id, clip), { force: true })
  await rm(stripPath(id, clip), { force: true })
}

// ---------- plans ----------

export function momentInfo(m: MomentPreset): MomentInfo {
  return { id: m.id, title: m.title, when: m.when, until: m.until, summary: m.summary, sources: m.sources }
}

/** A new plan: from the post's text, or the sky event's own script (on the night palette). */
function freshDoc(post: PostDoc, brand: Brand): VideoDoc {
  const m = momentById(post.id)
  return m ? docFromPlan(m.id, momentPlan(m, brand), { ...defaultStyle(post, brand), palette: 'malam' }) : newVideoDoc(post, brand)
}

/** A stored plan, made sane again (files may be older, from before the cart video, or edited by hand). */
export function cleanVideoDoc(raw: Partial<VideoDoc>, post: PostDoc, brand: Brand): VideoDoc {
  const fresh = freshDoc(post, brand)
  // plans from before December 2026 had a "produk" scene inside the collage video: the fact video has no cart now
  const rawScenes = (Array.isArray(raw.scenes) ? raw.scenes : []).filter(s => (s as { kind?: string } | null)?.kind !== 'produk')
  const scenes = rawScenes.map(normalizeScene).filter((s): s is VideoScene => !!s).slice(0, LIMITS.scenes)
  const ideas = (Array.isArray(raw.ideas) ? raw.ideas : []).map(normalizeIdea).filter((i): i is ProductIdea => !!i).slice(0, LIMITS.ideas)
  const chosen = typeof raw.chosen === 'number' && raw.chosen >= 0 && raw.chosen < ideas.length ? raw.chosen : -1
  const doc: VideoDoc = {
    postId: post.id,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : fresh.createdAt,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : fresh.updatedAt,
    mode: raw.mode === 'ai' ? 'ai' : 'offline',
    topic: typeof raw.topic === 'string' ? raw.topic.slice(0, 60) : fresh.topic,
    topicId: typeof raw.topicId === 'string' ? raw.topicId : '',
    sensitive: raw.sensitive === true,
    tag: stampTag(typeof raw.tag === 'string' ? raw.tag : fresh.tag),
    scenes: scenes.length ? scenes : fresh.scenes,
    ideas: ideas.length ? ideas : fresh.ideas,
    chosen: ideas.length ? chosen : fresh.chosen,
    product: { name: typeof raw.product?.name === 'string' ? raw.product.name.slice(0, 60) : '' },
    caption: typeof raw.caption === 'string' ? raw.caption.slice(0, LIMITS.caption) : fresh.caption,
    hashtags: Array.isArray(raw.hashtags) ? raw.hashtags.map(t => normalizeTag(String(t))).filter(Boolean).slice(0, LIMITS.hashtags) : fresh.hashtags,
    style: normalizeStyle(raw.style, fresh.style),
    notes: Array.isArray(raw.notes) ? raw.notes.filter(n => typeof n === 'string').slice(0, 12) : [],
    renders: Array.isArray(raw.renders) ? raw.renders.filter(r => r && typeof r.file === 'string').slice(0, 20) : [],
    shoot: normalizeShoot(raw.shoot),
    cart: normalizeCart(raw.cart),
  }
  if (doc.chosen >= 0 && !doc.product.name) doc.product = { name: doc.ideas[doc.chosen]?.product ?? '' }
  // footage whose file is gone (deleted by hand) is dropped from the list
  doc.cart.clips = doc.cart.clips.filter(c => existsSync(clipPath(doc.postId, c)))
  return withScript(doc)
}

/** A plan without a filming script gets the offline one for its product (shown, stored with the next save). */
function withScript(doc: VideoDoc): VideoDoc {
  if (doc.shoot.shots.length || doc.chosen < 0 || doc.sensitive) return doc
  return { ...doc, shoot: offlineShoot(doc) }
}

// one writer at a time for the plans (edits, AI plans, uploads and finished renders may land together)
let videoChain: Promise<unknown> = Promise.resolve()
export function withVideoLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = videoChain.then(fn, fn)
  videoChain = run.catch(() => undefined)
  return run
}

/** Post (or a sky event's stand-in), brand and the video plan (a fresh offline plan when none is stored yet). */
export async function loadVideo(id: string): Promise<{ post: PostDoc; brand: Brand; doc: VideoDoc; saved: boolean; moment: MomentPreset | null }> {
  let post: PostDoc
  let moment: MomentPreset | null = null
  if (isMomentId(id)) {
    moment = momentById(id) ?? null
    if (!moment) throw createError({ statusCode: 404, message: 'Momen ini tidak ada.' })
    post = momentPost(moment)
  } else {
    post = postOr404(await getPost(id))
  }
  const brand = await readBrand()
  const { doc, saved } = await readVideo(post, brand)
  return { post, brand, doc, saved, moment }
}

/** The pictures and numbers the renderer needs. A sky event's picture is drawn, not loaded. */
export async function videoInputs(post: PostDoc, doc: VideoDoc): Promise<VideoInputs> {
  const m = momentById(post.id)
  const buf = !m && post.photo ? await readMedia(post.photo.mediaId) : null
  const photo = m ? skyPicture(m.sky) : buf ? await decodeImage(buf) : null
  const region = post.photo?.region ?? { x: 0, y: 0, w: photo?.width ?? 1080, h: photo?.height ?? 1080 }
  return { doc, photo, region, focus: post.photo?.focus ?? { x: 0.5, y: 0.5 }, seed: hashString(post.id) }
}

const SAFE_LINES = [
  '- Pakai suaramu sendiri. Kalau memakai suara AI (text-to-speech), nyalakan label konten AI (AIGC) di TikTok.',
  '- Musik tambahan: pilih dari pustaka musik komersial TikTok.',
]

/** The .txt next to a fact video: what to paste and what to say. */
export function videoScriptText(post: PostDoc, doc: VideoDoc, seconds: number, brand: Brand): string {
  const lines = [
    `Video fakta TikTok · ${brand.pageName}`,
    `Judul: ${stripMarks(post.headline).replace(/\s+/g, ' ').trim()}`,
    `Durasi: ${seconds.toFixed(1)} detik · 1080×1920 · ${new Date().toLocaleString('id-ID')}`,
    '',
    'CAPTION TIKTOK',
    fullTiktokCaption(doc),
    '',
    'NASKAH SUARA (rekam suaramu sendiri di editor TikTok, ikuti waktunya)',
    voScript(doc.scenes),
    '',
    'SEBELUM POSTING',
    '- Video ini TANPA keranjang kuning. TikTok Shop melarang keranjang di konten yang tidak direkam langsung atau yang bersumber dari pengguna lain. Untuk keranjang, buat video keranjang (rekaman sendiri) di studio.',
    ...SAFE_LINES,
    momentById(post.id)
      ? '- Gambar langitnya digambar studio sendiri.'
      : `- Pastikan kamu berhak memakai fotonya${doc.style.credit ? ` (kredit: ${doc.style.credit})` : '; tulis kreditnya kalau foto milik orang lain'}.`,
  ]
  return `${lines.filter((l, i, a) => !(l === '' && a[i - 1] === '')).join('\n')}\n`
}

/** The .txt next to a cart video: caption, the product to link, the filming script, the checks. */
export function cartScriptText(post: PostDoc, doc: VideoDoc, seconds: number, brand: Brand): string {
  const idea = doc.chosen >= 0 ? doc.ideas[doc.chosen] : undefined
  const lines = [
    `Video keranjang TikTok · ${brand.pageName}`,
    `Topik: ${doc.topic} · Durasi: ${seconds.toFixed(1)} detik · 1080×1920 · ${new Date().toLocaleString('id-ID')}`,
    '',
    'CAPTION TIKTOK',
    cartCaption(doc, brand.emoji),
    '',
  ]
  if (idea) {
    lines.push(
      'PRODUK (pasang lewat Tambahkan tautan → Produk)',
      doc.product.name || idea.product,
      `Cari di TikTok Shop: ${idea.keywords.map(k => `"${k}"`).join(', ')}`,
      idea.caution ? `Hati-hati: ${idea.caution}` : '',
      '',
    )
  }
  lines.push(
    shootText(doc.shoot, stripMarks(post.headline).replace(/\s+/g, ' ').trim()),
    '',
    'SEBELUM MEMASANG KERANJANG',
    '- Direkam sendiri, bukan animasi, slideshow, atau potongan video orang lain.',
    '- Produk fisik terlihat jelas dan sama persis dengan halaman produknya.',
    '- Suaramu sendiri yang menjelaskan; wajah sebaiknya terlihat.',
    '- Teks dan stiker tidak menutupi produk.',
    '- Tidak ada klaim berlebihan dan tidak mengajak beli di luar TikTok Shop.',
    ...SAFE_LINES,
  )
  return `${lines.filter((l, i, a) => !(l === '' && a[i - 1] === '')).join('\n')}\n`
}

export async function readVideo(post: PostDoc, brand: Brand): Promise<{ doc: VideoDoc; saved: boolean }> {
  try {
    const raw = JSON.parse(await readFile(videoFile(post.id), 'utf8')) as Partial<VideoDoc>
    return { doc: cleanVideoDoc(raw, post, brand), saved: true }
  } catch (err) {
    if ((err as { statusCode?: number }).statusCode) throw err
    return { doc: withScript(freshDoc(post, brand)), saved: false }
  }
}

export async function writeVideo(doc: VideoDoc): Promise<VideoDoc> {
  await mkdir(videoDir(), { recursive: true })
  const next = { ...doc, updatedAt: new Date().toISOString() }
  const file = videoFile(doc.postId)
  const tmp = `${file}.${randomBytes(3).toString('hex')}.tmp`
  await writeFile(tmp, `${JSON.stringify(next, null, 2)}\n`, 'utf8')
  await rename(tmp, file)
  return next
}

async function summaryOf(id: string): Promise<VideoSummary | null> {
  const f = join(videoDir(), `${id}.json`)
  if (!DOC_ID.test(id) || !existsSync(f)) return null
  try {
    const d = JSON.parse(await readFile(f, 'utf8')) as Partial<VideoDoc>
    return {
      mode: d.mode === 'ai' ? 'ai' : 'offline',
      scenes: Array.isArray(d.scenes) ? d.scenes.length : 0,
      renders: Array.isArray(d.renders) ? d.renders.length : 0,
      product: typeof d.product?.name === 'string' ? d.product.name : '',
      chosen: typeof d.chosen === 'number' ? d.chosen : -1,
      clips: Array.isArray(d.cart?.clips) ? d.cart.clips.length : 0,
      cartRenders: Array.isArray(d.cart?.renders) ? d.cart.renders.length : 0,
    }
  } catch {
    return null // a broken file: the page offers a fresh plan
  }
}

/** Which posts and sky events have a stored plan, and how many videos each has. */
export async function videoSummaries(posts: PostDoc[]): Promise<Record<string, VideoSummary>> {
  const out: Record<string, VideoSummary> = {}
  for (const id of [...posts.map(p => p.id), ...MOMENTS.map(m => m.id)]) {
    const s = await summaryOf(id)
    if (s) out[id] = s
  }
  return out
}

export function upcomingMoments(): MomentInfo[] {
  return activeMoments().map(momentInfo)
}

// ---------- edits from the page ----------

const SceneIn = z.object({
  kind: z.enum(['judul', 'fakta', 'angka', 'zoom', 'tanggal', 'daftar', 'tutup']),
  text: z.string().max(LIMITS.text),
  big: z.string().max(LIMITS.big).default(''),
  vo: z.string().max(LIMITS.vo).default(''),
  seconds: z.number().min(0).max(12).default(0),
})

const FormatIn = z.enum(['demo', 'coba', 'jawab', 'review', 'momen'])

const IdeaIn = z.object({
  product: z.string().max(60),
  keywords: z.array(z.string().max(60)).max(LIMITS.keywords),
  bridge: z.string().max(LIMITS.text),
  why: z.string().max(240),
  audience: z.string().max(160),
  caution: z.string().max(240),
  format: FormatIn.optional(),
  fromShelf: z.string().regex(/^[a-z0-9]{4,24}$/).optional(),
})

const ShotIn = z.object({
  title: z.string().max(60),
  seconds: z.number().min(1).max(30),
  see: z.string().max(LIMITS.see),
  say: z.string().max(LIMITS.say),
  text: z.string().max(LIMITS.card),
})

const CardIn = z.object({
  text: z.string().max(LIMITS.card),
  start: z.number().min(0).max(600),
  seconds: z.number().min(0.5).max(30),
  place: z.enum(['atas', 'bawah']),
})

export const VideoPatchSchema = z.object({
  scenes: z.array(SceneIn).min(1).max(LIMITS.scenes).optional(),
  ideas: z.array(IdeaIn).max(LIMITS.ideas).optional(),
  chosen: z.number().int().min(-1).max(LIMITS.ideas).optional(), // the product of the cart video
  product: z.object({ name: z.string().max(60) }).optional(),
  tag: z.string().max(24).optional(),
  caption: z.string().max(LIMITS.caption).optional(),
  hashtags: z.array(z.string().max(60)).max(LIMITS.hashtags).optional(),
  style: z.object({
    palette: z.enum(['kertas', 'biru', 'malam']).optional(),
    photo: z.enum(['warna', 'cetak']).optional(),
    sfx: z.boolean().optional(),
    handle: z.string().max(40).optional(),
    credit: z.string().max(80).optional(),
  }).optional(),
  shoot: z.object({
    format: FormatIn.optional(),
    keyword: z.string().max(60).optional(),
    question: z.string().max(200).optional(),
    shots: z.array(ShotIn).max(LIMITS.shots).optional(),
    caption: z.string().max(LIMITS.caption).optional(),
  }).optional(),
  cart: z.object({
    auto: z.object({ trim: z.boolean().optional(), loud: z.boolean().optional(), subs: z.boolean().optional() }).optional(),
    cards: z.array(CardIn).max(LIMITS.cards).optional(),
    order: z.array(z.string().max(40)).max(LIMITS.clips).optional(), // clip ids in their new order
    // subtitles corrected by hand, per clip
    words: z.array(z.object({
      id: z.string().max(40),
      words: z.array(z.object({ start: z.number(), end: z.number(), text: z.string().max(120) })).max(600),
    })).max(LIMITS.clips).optional(),
    // the timeline edited by hand (cleaned by normalizeEdit), or null to follow the clips again
    edit: z.unknown().optional(),
    musicVolume: z.number().min(0).max(1.5).optional(),
    // the lanes switched off as a whole, and the markers on the timeline
    tracks: z.object({ videoMuted: z.boolean().optional(), musicMuted: z.boolean().optional(), textHidden: z.boolean().optional() }).optional(),
    marks: z.array(z.number()).max(200).optional(),
  }).optional(),
})

export type VideoPatch = z.infer<typeof VideoPatchSchema>

export function parseVideoPatch(body: unknown): VideoPatch {
  const r = VideoPatchSchema.safeParse(body)
  if (!r.success) {
    const first = r.error.issues[0]
    throw createError({ statusCode: 400, message: `Data video tidak valid${first ? ` (${first.path.join('.')}: ${first.message})` : ''}.` })
  }
  return r.data
}

export function applyVideoPatch(doc: VideoDoc, patch: VideoPatch): VideoDoc {
  let next: VideoDoc = { ...doc }
  if (patch.ideas) next.ideas = patch.ideas.map(normalizeIdea).filter((i): i is ProductIdea => !!i)
  if (patch.scenes) next.scenes = patch.scenes.map(normalizeScene).filter((s): s is VideoScene => !!s)
  if (patch.product) next.product = { name: patch.product.name.trim() }
  if (patch.chosen !== undefined && patch.chosen !== doc.chosen) next = chooseIdea(next, patch.chosen)
  if (next.chosen >= next.ideas.length) next = chooseIdea(next, -1)
  if (patch.tag !== undefined) next.tag = stampTag(patch.tag)
  if (patch.caption !== undefined) next.caption = patch.caption
  if (patch.hashtags) next.hashtags = [...new Set(patch.hashtags.map(normalizeTag).filter(Boolean))]
  if (patch.style) next.style = normalizeStyle({ ...next.style, ...patch.style }, next.style)
  if (patch.shoot) next.shoot = normalizeShoot({ ...next.shoot, ...patch.shoot })
  if (patch.cart) {
    const cart = { ...next.cart }
    if (patch.cart.auto) cart.auto = { ...cart.auto, ...patch.cart.auto }
    if (patch.cart.words) {
      const fixed = new Map(patch.cart.words.map(w => [w.id, w.words]))
      cart.clips = cart.clips.map((c) => {
        const w = fixed.get(c.id)
        return w ? { ...c, words: normalizeCaptions(w, c.seconds) ?? [] } : c
      })
    }
    if (patch.cart.cards) cart.cards = patch.cart.cards.map(normalizeCard).filter((c): c is OverlayCard => !!c)
    if (patch.cart.order) {
      const byId = new Map(cart.clips.map(c => [c.id, c]))
      const ordered = patch.cart.order.map(id => byId.get(id)).filter((c): c is Clip => !!c)
      cart.clips = [...ordered, ...cart.clips.filter(c => !patch.cart?.order?.includes(c.id))]
    }
    if (patch.cart.edit !== undefined) cart.edit = patch.cart.edit === null ? null : normalizeEdit(patch.cart.edit, cart.clips)
    if (patch.cart.musicVolume !== undefined && cart.music) cart.music = { ...cart.music, volume: patch.cart.musicVolume }
    if (patch.cart.tracks) cart.tracks = normalizeTracks({ ...cart.tracks, ...patch.cart.tracks })
    if (patch.cart.marks) cart.marks = normalizeMarks(patch.cart.marks)
    next.cart = cart
  }
  return next
}

// ---------- renders (queued: one at a time) ----------

/** Queues the fact video of a plan. The plan is read when its turn comes, so later edits are in it. */
export function queueFactRender(id: string): VideoJob {
  const ffmpeg = findFfmpeg()
  if (!ffmpeg) throw createError({ statusCode: 501, message: 'ffmpeg belum terpasang. Pasang dengan `winget install ffmpeg`, lalu jalankan ulang studio.' })
  registerVideoFonts(studioPaths().fonts)
  return startVideoJob(id, 'fakta', async (j) => {
    const { post, brand, doc } = await loadVideo(id)
    const inp = await videoInputs(post, doc)
    const v = prepareVideo(inp)
    const { dir, rel, base } = videoFileBase(post)
    await mkdir(dir, { recursive: true })
    const mp4 = join(dir, `${base}.mp4`)
    await encodeVideo(ffmpeg, v, mp4, { sfx: doc.style.sfx, seed: inp.seed }, (p) => {
      j.progress = p * 0.98
    })
    await writeFile(join(dir, `${base}.txt`), videoScriptText(post, doc, v.seconds, brand), 'utf8')
    const render: VideoRender = {
      file: `${rel}.mp4`,
      script: `${rel}.txt`,
      createdAt: new Date().toISOString(),
      seconds: Math.round(v.seconds * 10) / 10,
      frames: v.frames,
      bytes: (await stat(mp4)).size,
    }
    await withVideoLock(async () => {
      const cur = await loadVideo(id)
      await writeVideo({ ...cur.doc, renders: [render, ...cur.doc.renders].slice(0, 20) })
    })
    return render
  })
}

/** Queues the cart video of a plan: the creator's clips with the fact cards. */
export function queueCartRender(id: string): VideoJob {
  const ffmpeg = findFfmpeg()
  if (!ffmpeg) throw createError({ statusCode: 501, message: 'ffmpeg belum terpasang. Pasang dengan `winget install ffmpeg`, lalu jalankan ulang studio.' })
  registerVideoFonts(studioPaths().fonts)
  return startVideoJob(id, 'keranjang', async (j) => {
    const { post, brand, doc } = await loadVideo(id)
    if (!doc.cart.clips.length) throw new Error('Belum ada rekaman.')
    const { dir, rel, base } = videoFileBase(post, new Date(), 'keranjang')
    await mkdir(dir, { recursive: true })
    const mp4 = join(dir, `${base}.mp4`)
    // the timeline: each segment a piece of one clip at its speed and volume
    const segs = segmentsOf(doc.cart)
    if (!segs.length) throw new Error('Timeline kosong: semua potongan dihapus.')
    const byId = new Map(doc.cart.clips.map(c => [c.id, c]))
    // a lane switched off in the editor stays off in the video: the clips' sound, the music, the cards
    const tracks = normalizeTracks(doc.cart.tracks)
    const clips = segs.flatMap((s) => {
      const c = byId.get(s.clip)
      return c ? [{ file: clipPath(id, c), seconds: c.seconds, audio: c.audio && !tracks.videoMuted, hdr: c.hdr, parts: [[s.from, s.to]] as Array<[number, number]>, speed: s.speed, volume: s.volume, flip: s.flip === true }] : []
    })
    const captions = doc.cart.auto.subs ? captionsOn(segs, doc.cart.clips) : []
    const m = doc.cart.music
    const music = m && !tracks.musicMuted && existsSync(musicPath(id, m)) ? { file: musicPath(id, m), volume: m.volume } : null
    const seconds = await encodeCart(ffmpeg, clips, tracks.textHidden ? [] : doc.cart.cards, mp4, (p) => {
      j.progress = p * 0.98
    }, { captions, loud: doc.cart.auto.loud, music })
    await writeFile(join(dir, `${base}.txt`), cartScriptText(post, doc, seconds, brand), 'utf8')
    const render: VideoRender = {
      file: `${rel}.mp4`,
      script: `${rel}.txt`,
      createdAt: new Date().toISOString(),
      seconds: Math.round(seconds * 10) / 10,
      frames: Math.round(seconds * CART_FPS),
      bytes: (await stat(mp4)).size,
    }
    await withVideoLock(async () => {
      const cur = await loadVideo(id)
      await writeVideo({ ...cur.doc, cart: { ...cur.doc.cart, renders: [render, ...cur.doc.cart.renders].slice(0, 20) } })
    })
    return render
  })
}

/** A plan's product from the creator's shelf: first in the ideas, chosen, with a fresh filming script and cards. */
export function attachShelfProduct(doc: VideoDoc, idea: ProductIdea, keyword: string): VideoDoc {
  const ideas = [idea, ...doc.ideas.filter(i => i.fromShelf !== idea.fromShelf && i.product !== idea.product)].slice(0, LIMITS.ideas)
  const next: VideoDoc = { ...doc, ideas, chosen: 0, product: { name: idea.product } }
  const shoot = offlineShoot(next, { format: idea.format, keyword })
  return { ...next, shoot, cart: { ...next.cart, cards: cardsFromShots(shoot.shots, cartSeconds(next.cart)) } }
}

// ---------- finished videos ----------

const OUT_REL = /^tiktok\/\d{4}-\d{2}-\d{2}\/[a-z0-9-]+\.(mp4|txt)$/

/** A file name from the headline, in today's folder: biawak-pohon-tutul-biru-114512.mp4 (local date and time). */
export function videoFileBase(post: PostDoc, when = new Date(), suffix = ''): { dir: string; rel: string; base: string } {
  const p2 = (n: number) => String(n).padStart(2, '0')
  const day = `${when.getFullYear()}-${p2(when.getMonth() + 1)}-${p2(when.getDate())}`
  const slug = stripMarks(post.headline)
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .split('-')
    .slice(0, 6)
    .join('-') || 'video'
  const base = `${slug}${suffix ? `-${suffix}` : ''}-${p2(when.getHours())}${p2(when.getMinutes())}${p2(when.getSeconds())}`
  return { dir: join(studioPaths().output, 'tiktok', day), rel: `tiktok/${day}/${base}`, base }
}

/** The absolute path of a finished video or script, or null for anything outside output/tiktok. */
export function outputFile(rel: string): string | null {
  if (!OUT_REL.test(rel)) return null
  const root = resolve(studioPaths().output)
  const abs = resolve(root, ...rel.split('/'))
  if (!abs.startsWith(root + sep)) return null
  return existsSync(abs) ? abs : null
}
