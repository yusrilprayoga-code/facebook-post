// The automation: link or picture in -> stored photo, photo area found, caption panel read (OCR),
// headline options + caption written, template picked by rotation -> a ready draft post.
import { providerLabel } from '../../shared/ai'
import { defaultTextStyle } from '../../shared/brand'
import { writeCopy } from '../../shared/copy'
import { applyCopy, langName } from '../../shared/copy/lang'
import { needsTranslation } from '../../shared/copy/language'
import { detectPhotoRegion, scaleRect } from '../../shared/detect'
import { estimateFocus } from '../../shared/focus'
import { isLight } from '../../shared/color'
import { newSeed } from '../../shared/random'
import { planNext } from '../../shared/rotation'
import type { CopyLang, CopyResult, PhotoState, PostDoc, PostSource } from '../../shared/types'
import type { Image } from '@napi-rs/canvas'
import type { AiPlan, AiWrite } from './ai'

export interface ImportInput {
  url?: string
  file?: { data: Buffer; name?: string }
  kind?: PostSource['kind']
  text?: string // optional text typed with an upload
  author?: string // page name, when the picture came with one (the "Kirim ke Studio" bookmark)
  site?: string
}

export interface Analysis {
  photo: PhotoState
  ocr: string
  notes: string[]
}

/** Find the photo inside the picture and read the caption panel. */
export async function analysePicture(img: Image, mediaId: string, opts: { ocr: boolean }): Promise<Analysis> {
  const notes: string[] = []
  const { px, scale } = imagePixels(img, 360)
  const det = detectPhotoRegion(px)
  const inv = 1 / scale
  const region = scaleRect(det.region, inv, img.width, img.height)
  const focus = estimateFocus(px, det.region)
  let ocr = ''
  if (det.panel) {
    notes.push(`Panel teks di ${det.panelSide === 'bottom' ? 'bawah' : 'atas'} foto dipisahkan; hanya bagian foto yang dipakai.`)
    if (opts.ocr) {
      try {
        const panel = scaleRect(det.panel, inv, img.width, img.height)
        const dark = det.panelColor ? !isLight(det.panelColor) : false
        ocr = (await readTextFromImage(ocrCrop(img, panel, dark), studioPaths().tessdata)).replace(/\s+\n/g, '\n').trim()
        if (ocr) notes.push('Teks di panel gambar terbaca (OCR) dan dipakai sebagai bahan judul.')
      } catch (err) {
        notes.push(`OCR tidak jalan (${err instanceof Error ? err.message : String(err)}); judul dibuat dari teks postingan.`)
      }
    }
  }
  if (region.w < img.width * 0.98 || region.h < img.height * 0.98) {
    if (!det.panel) notes.push('Bingkai polos di tepi gambar dipotong.')
  }
  if (Math.min(region.w, region.h) < 600) notes.push(`Resolusi foto kecil (${region.w}×${region.h} px); hasil cetak bisa sedikit lembut.`)
  return { photo: { mediaId, width: img.width, height: img.height, region, focus, zoom: 1 }, ocr, notes }
}

/** What the AI note says: who wrote it, and why the first choice did not when a fallback did. */
function aiNote(w: AiWrite, first: AiPlan): string {
  const by = `${providerLabel(w.plan.provider)} (${w.plan.model})`
  const both = w.copy.other ? ', dalam bahasa Indonesia dan Inggris' : ''
  if (!w.firstError) return `Judul dan caption ditulis oleh ${by}${both}.`
  return `${providerLabel(first.provider)} (${first.model}) gagal: ${w.firstError}. Judul dan caption ditulis oleh cadangannya, ${by}${both}.`
}

async function writeCopyFor(source: PostSource, img: Image | null, seed: number): Promise<{ copy: CopyResult; notes: string[]; translatedFrom?: string }> {
  const brand = await readBrand()
  const notes: string[] = []
  const cfg = aiConfig()
  const plan = brand.ai === 'auto' ? planAi(brand, cfg) : null
  // a description in another language (a page from Japan, an English news post): translated as it is, so the
  // headline and caption say what the source says, in the page's language
  const text = source.text?.trim() ?? ''
  const foreign = text && brand.autoTranslate ? needsTranslation(text, brand.copyLang) : null
  if (plan && foreign) {
    try {
      const done = await withFallback(plan, brand, cfg, p => aiTranslate({ title: '', description: text }, brand, p, brand.copyLang))
      const from = done.value.from || foreign.name || 'asing'
      const by = `${providerLabel(done.plan.provider)} (${done.plan.model})`
      notes.push(`Deskripsinya berbahasa ${from}, diterjemahkan ke bahasa ${langName(brand.copyLang)} oleh ${by}${done.firstError ? ` (pilihan pertama gagal: ${done.firstError})` : ''}. Teks aslinya ada di bagian Terjemahkan.`)
      return { copy: done.value.copy, notes, translatedFrom: from }
    } catch (err) {
      notes.push(`Terjemahan otomatis gagal (${providerLabel(plan.provider)}: ${aiErrorText(err)}); judul dan caption ditulis ulang oleh AI.`)
    }
  } else if (foreign && !plan && foreign.code !== 'en') {
    notes.push(`Deskripsinya berbahasa ${foreign.name || 'asing'}. Terjemahan otomatis butuh AI (Atur → Penulis AI).`)
  }
  if (plan) {
    try {
      const w = await aiCopyWithFallback(source, brand, img, plan, cfg)
      notes.push(aiNote(w, plan))
      return { copy: w.copy, notes }
    } catch (err) {
      notes.push(`AI tidak dipakai (${providerLabel(plan.provider)}: ${aiErrorText(err)}); judul dibuat oleh penulis offline.`)
    }
  }
  const copy = writeCopy(source, brand, seed)
  if (copy.lang !== brand.copyLang && copy.headlines.length) {
    notes.push(`Sumbernya berbahasa ${langName(copy.lang)}. Penulis offline tidak menerjemahkan; klik ${brand.copyLang.toUpperCase()} di bagian Judul untuk versi bahasa ${langName(brand.copyLang)} (butuh AI).`)
  }
  return { copy, notes }
}

export async function importPost(input: ImportInput): Promise<PostDoc> {
  const notes: string[] = []
  let data: Buffer
  const source: PostSource = { kind: input.kind ?? (input.url ? 'link' : 'upload') }

  if (input.url) {
    const all = await readPosts()
    const seen = all.find(p => p.source.url && sameLink(p.source.url, input.url as string))
    if (seen) notes.push(`Link ini sudah pernah diimpor (${new Date(seen.createdAt).toLocaleString('id-ID')}).`)
  }
  if (input.file) {
    // a saved/pasted picture, or a photo the bookmark sent; a link given with it is only kept as the source
    data = input.file.data
    if (input.text) source.text = input.text
    if (input.url) source.url = input.url
    if (input.site) source.site = input.site
    if (input.author) source.author = input.author
  } else if (input.url) {
    const s = await fetchSource(input.url)
    data = s.image
    source.url = s.finalUrl
    source.site = s.site
    source.author = s.author
    source.text = input.text || s.text
  } else {
    throw createError({ statusCode: 400, message: 'Kirim link atau gambar.' })
  }

  let img: Image
  try {
    img = await decodeImage(data)
  } catch {
    throw createError({ statusCode: 415, message: 'Format gambar tidak didukung. Pakai JPG, PNG, atau WEBP.' })
  }
  const ext = sniffImage(data)
  const stored = ext && ext !== 'gif' ? data : await reencodeJpeg(img)
  const mediaId = await saveMedia(stored, ext && ext !== 'gif' ? ext : 'jpg')

  const a = await analysePicture(img, mediaId, { ocr: true })
  notes.push(...a.notes)
  if (a.ocr) source.ocr = a.ocr

  const seed = newSeed()
  const { copy, notes: copyNotes, translatedFrom } = await writeCopyFor(source, img, seed)
  notes.push(...copyNotes)
  if (!copy.headlines.length) notes.push('Tidak ada teks sumber: tulis judulnya sendiri di kolom Judul.')

  const brand = await readBrand()
  const credit = brand.credit.enabled && (source.author || source.site) ? `${brand.credit.prefix} ${source.author || source.site}`.trim() : ''

  return withPostsLock(async () => {
    const posts = await readPosts()
    const plan = planNext(posts.map(p => ({ templateId: p.templateId, knobs: p.knobs })), brand, seed)
    const now = new Date().toISOString()
    const blank: PostDoc = {
      id: newId(),
      createdAt: now,
      updatedAt: now,
      source,
      photo: a.photo,
      templateId: plan.templateId,
      seed,
      knobs: plan.knobs,
      headline: '',
      headlineOptions: [],
      caption: '',
      hashtags: [],
      category: copy.category,
      label: copy.label,
      copyMode: copy.mode,
      ...(translatedFrom ? { translatedFrom } : {}),
      text: defaultTextStyle(brand),
      credit,
      status: 'draft',
      notes,
    }
    const post = applyCopy(blank, copy)
    await writePosts([post, ...posts])
    return post
  })
}

/**
 * Find the photo again: 'auto' = detect the photo area (cuts caption panels and borders),
 * 'full' = use the whole picture, 'focus' = keep the area, re-centre on the subject and reset the zoom.
 */
export async function redetect(post: PostDoc, mode: 'auto' | 'full' | 'focus'): Promise<PhotoState> {
  if (!post.photo) throw createError({ statusCode: 400, message: 'Post ini belum punya foto.' })
  const buf = await readMedia(post.photo.mediaId)
  if (!buf) throw createError({ statusCode: 404, message: 'File foto tidak ada lagi di data/media.' })
  const img = await decodeImage(buf)
  if (mode === 'auto') return (await analysePicture(img, post.photo.mediaId, { ocr: false })).photo
  const { px, scale } = imagePixels(img, 360)
  const region = mode === 'full' ? { x: 0, y: 0, w: img.width, h: img.height } : post.photo.region
  return { ...post.photo, region, focus: estimateFocus(px, scaleRect(region, scale, px.width, px.height)), zoom: 1 }
}

/** New copy for an existing post (offline, or AI in `lang` with the other language aside). */
export async function recopy(post: PostDoc, mode: 'offline' | 'ai', seed: number, lang: CopyLang = post.lang ?? 'id'): Promise<{ copy: CopyResult; notes: string[] }> {
  if (mode === 'offline') return { copy: writeCopy(post.source, await readBrand(), seed), notes: [] }
  const brand = await readBrand()
  const cfg = aiConfig()
  const plan = planAi(brand, cfg)
  if (!plan) throw createError({ statusCode: 400, message: aiSetupHint(brand.aiProvider) })
  const buf = post.photo ? await readMedia(post.photo.mediaId) : null
  const img = buf ? await decodeImage(buf) : null
  try {
    const w = await aiCopyWithFallback(post.source, brand, img, plan, cfg, lang)
    return { copy: w.copy, notes: [aiNote(w, plan)] }
  } catch (err) {
    throw createError({ statusCode: 502, message: `${providerLabel(plan.provider)} gagal: ${aiErrorText(err)}` })
  }
}

// share/tracking parameters that do not change which post a link points to
const TRACKING = /^(__|utm_|fbclid$|mibextid$|rdid$|share_url$|ref$|refsrc$|sfnsn$|_rdr$|igsh$|s$)/

function sameLink(a: string, b: string): boolean {
  const norm = (s: string) => {
    try {
      const u = new URL(s.trim())
      const q = [...u.searchParams.entries()].filter(([k]) => !TRACKING.test(k)).sort(([x], [y]) => x.localeCompare(y))
      return `${u.hostname.replace(/^(www|m|web|mbasic)\./, '')}${u.pathname.replace(/\/$/, '')}?${new URLSearchParams(q)}`
    } catch {
      return s.trim()
    }
  }
  return norm(a) === norm(b)
}
