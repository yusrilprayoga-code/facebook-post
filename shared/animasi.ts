// Animated videos of a post, made by the secret-animation pipeline (in WSL) through the production queue the
// Ruang Produksi website (transform-ui) uses too: the studio writes hasil-render/_antrian/<ID>.json with a full
// prompt, the Claude Code chat that watches that queue makes the video, and the pipeline's status and files show up
// in hasil-render/<ID>/ (status.py marks the request "diterima" at the first step and "selesai" after the copy).
// The studio only ever writes that request; hasil-render/<ID>/ belongs to the pipeline.
// Never with the yellow cart: TikTok Shop counts animated content as content not filmed by the creator.
import { stripMarks } from './render/text'
import type { PostDoc } from './types'
import type { VideoDoc } from './video/types'

/** The explainer series of the production board (E01 was the first): /^[A-Z]\d{2,3}$/ like every board id. */
export const ANIM_ID = /^E\d{2,3}$/

export type AnimStyle = 'motion' | 'diorama'
export type AnimAspect = '9:16' | '1:1' | '4:5'
export type AnimVoice = 'vo' | 'tanpa' | 'keduanya'
export type AnimLang = 'id' | 'en'

export interface AnimOptions {
  style: AnimStyle
  aspect: AnimAspect
  seconds: number
  voice: AnimVoice
  lang: AnimLang
  subtitles: boolean // burned into the picture; an SRT file comes either way
  palette: 'brand' | 'bebas'
  brief: string // what the video tells, one fact per line (filled from the post, edited by the creator)
  note: string // anything else for the maker
}

export const ANIM_STYLES: Array<{ id: AnimStyle; label: string; hint: string }> = [
  { id: 'motion', label: 'Motion graphics 3D', hint: 'benda, angka, dan ikon 3D yang bergerak, seperti E01' },
  { id: 'diorama', label: 'Diorama 3D', hint: 'dunia mini dari faktanya, kamera terbang menyusurinya' },
]
export const ANIM_ASPECTS: Array<{ id: AnimAspect; label: string; size: string; hint: string }> = [
  { id: '9:16', label: '9:16', size: '1080×1920', hint: 'TikTok dan Reels' },
  { id: '1:1', label: '1:1', size: '1080×1080', hint: 'feed, seperti E01' },
  { id: '4:5', label: '4:5', size: '1080×1350', hint: 'feed Facebook, seukuran post foto' },
]
export const ANIM_SECONDS = [20, 30, 45, 60] as const
export const ANIM_VOICES: Array<{ id: AnimVoice; label: string; hint: string }> = [
  { id: 'keduanya', label: 'VO + tanpa VO', hint: 'dua file: dengan narasi, dan musik saja' },
  { id: 'vo', label: 'Dengan VO', hint: 'narasi, musik, efek suara' },
  { id: 'tanpa', label: 'Tanpa VO', hint: 'musik dan efek suara saja' },
]

export function defaultAnimOptions(): AnimOptions {
  return { style: 'motion', aspect: '9:16', seconds: 30, voice: 'keduanya', lang: 'id', subtitles: false, palette: 'brand', brief: '', note: '' }
}

const pick = <T extends string>(v: unknown, ok: readonly T[], d: T): T => (ok.includes(v as T) ? (v as T) : d)
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\r/g, '').trim().slice(0, max) : '')

/** Options from a request body: anything unknown falls back to the default. */
export function normalizeAnimOptions(raw: Partial<AnimOptions> | null | undefined): AnimOptions {
  const d = defaultAnimOptions()
  const r = raw ?? {}
  const seconds = Number(r.seconds)
  return {
    style: pick(r.style, ANIM_STYLES.map(s => s.id), d.style),
    aspect: pick(r.aspect, ANIM_ASPECTS.map(a => a.id), d.aspect),
    seconds: Number.isFinite(seconds) ? Math.round(Math.min(90, Math.max(15, seconds))) : d.seconds,
    voice: pick(r.voice, ANIM_VOICES.map(v => v.id), d.voice),
    lang: pick(r.lang, ['id', 'en'] as const, d.lang),
    subtitles: r.subtitles === true,
    palette: pick(r.palette, ['brand', 'bebas'] as const, d.palette),
    brief: text(r.brief, 4000),
    note: text(r.note, 1500),
  }
}

const plain = (s: string) => stripMarks(s).replace(/\s+/g, ' ').trim()

/** The caption without its hashtags and emoji-only lines, as sentences. */
function captionLines(caption: string): string[] {
  return caption
    .split(/\n+/)
    .map(l => l.replace(/(^|\s)#[\p{L}\p{N}_]+/gu, '').trim())
    .filter(l => /\p{L}{3}/u.test(l))
}

/**
 * What the video tells, one line per fact, for the creator to check before sending: the fact video's scenes when
 * there is a plan (they are already short and on screen), else the post's headline and caption.
 */
export function defaultBrief(post: Pick<PostDoc, 'headline' | 'caption'>, video?: Pick<VideoDoc, 'scenes'> | null): string {
  const lines: string[] = []
  const add = (s: string) => {
    const l = s.replace(/\s+/g, ' ').trim()
    if (l && !lines.some(x => x.toLowerCase() === l.toLowerCase())) lines.push(l)
  }
  const head = plain(post.headline)
  if (head) add(head)
  const scenes = video?.scenes ?? []
  if (scenes.length) {
    for (const s of scenes) {
      if (s.kind === 'judul' || s.kind === 'tutup') continue
      const t = plain(s.text)
      if (s.kind === 'daftar') for (const item of s.text.split(/\n|•/).map(plain).filter(Boolean)) add(`- ${item}`)
      else if (s.big) add(`${plain(s.big)}: ${t}`)
      else add(t)
    }
  } else {
    for (const l of captionLines(post.caption)) add(l)
  }
  return lines.map(l => (l.startsWith('- ') ? l : `• ${l}`)).join('\n')
}

/** A Windows path as WSL sees it (E:\x\y → /mnt/e/x/y); other paths unchanged. */
export function wslPath(p: string): string {
  const m = /^([A-Za-z]):[\\/](.*)$/.exec(p)
  return m ? `/mnt/${(m[1] as string).toLowerCase()}/${(m[2] as string).replace(/\\/g, '/')}` : p.replace(/\\/g, '/')
}

export interface AnimPromptInput {
  id: string
  title: string
  post: Pick<PostDoc, 'id' | 'headline' | 'caption' | 'hashtags' | 'source' | 'credit'>
  pageName: string
  palette: string[]
  options: AnimOptions
  hasilDir: string // Windows path of hasil-render
  photo: string | null // Windows path of the post's photo (a reference only)
  moment?: { about: string; facts: string; sources: Array<{ label: string; url: string }> } | null // a sky event instead of a post
}

const VOICE_TEXT: Record<AnimVoice, string> = {
  keduanya: 'dua versi: dengan VO (narasi, musik, efek suara) dan tanpa VO (musik dan efek suara saja)',
  vo: 'dengan VO (narasi, musik, efek suara)',
  tanpa: 'tanpa VO (musik dan efek suara saja), ceritanya terbaca dari gambar dan teks pendek di layar',
}

/**
 * The full prompt of a production request: the brief, the creator's choices, the rules of a fact page, and where the
 * result goes, so the chat that takes it from the queue needs nothing else.
 */
export function animPrompt(i: AnimPromptInput): string {
  const o = i.options
  const aspect = ANIM_ASPECTS.find(a => a.id === o.aspect) ?? ANIM_ASPECTS[0]!
  const style = ANIM_STYLES.find(s => s.id === o.style) ?? ANIM_STYLES[0]!
  const hasil = wslPath(i.hasilDir)
  const src = i.post.source
  const sourceText = (src.text || src.ocr || '').replace(/\s+/g, ' ').trim()
  const lang = o.lang === 'en' ? 'bahasa Inggris (santai, mudah dipahami)' : 'bahasa Indonesia santai (tidak baku), seperti caption neotivee'
  const files = o.voice === 'keduanya' ? `${i.id}-<slug>-VO.mp4 dan ${i.id}-<slug>-tanpa-VO.mp4` : `${i.id}-<slug>.mp4`
  const head = [
    `VIDEO: ${i.id} "${i.title}"`,
    `- Dari: Studio Post ${i.pageName}, post ${i.post.id} (menu Video → Video animasi)`,
    `- Judul post: ${plain(i.post.headline)}`,
    i.moment ? `- Peristiwa: ${i.moment.about}` : null,
    `- Gaya: ${style.label} (${style.hint})`,
    `- Rasio: ${aspect.label}, ${aspect.size}, 30 fps`,
    `- Durasi target: ${o.seconds} detik`,
    `- Suara: ${VOICE_TEXT[o.voice]}; narasi dalam ${lang}`,
    `- Subtitle di gambar: ${o.subtitles ? 'ya, besar dan rendah, tidak menutupi wajah atau angka' : 'tidak (teks narasi hanya di file .srt)'}`,
    `- Palet: ${o.palette === 'brand' && i.palette.length ? `warna ${i.pageName}: ${i.palette.join(', ')}, plus hitam dan putih` : 'bebas, yang paling cocok dengan faktanya'}`,
  ].filter(Boolean)
  const parts = [
    head.join('\n'),
    `ISI YANG DICERITAKAN (sudah dicek pembuat; satu fakta per baris)\n${o.brief || plain(i.post.headline)}`,
    [
      'SUMBER',
      ...(i.moment?.sources ?? []).map(s => `- ${s.label}: ${s.url}`),
      i.moment?.facts ? `- Fakta yang boleh dipakai: ${i.moment.facts.replace(/\s+/g, ' ').trim()}` : null,
      src.url ? `- Tautan: ${src.url}` : null,
      src.author || src.site ? `- Halaman: ${[src.author, src.site].filter(Boolean).join(' · ')}` : null,
      sourceText ? `- Teks sumber: "${sourceText.slice(0, 1500)}${sourceText.length > 1500 ? '…' : ''}"` : null,
      i.photo ? `- Foto post (hanya referensi bentuk dan warna): ${wslPath(i.photo)}` : null,
      i.post.credit ? `- Kredit di post: ${i.post.credit}` : null,
    ].filter(Boolean).join('\n'),
    o.note ? `CATATAN DARI PEMBUAT\n${o.note}` : null,
    `Buat SATU video animasi penjelas untuk halaman ${i.pageName} (TikTok dan Facebook Reels) dari fakta di atas. Ini bukan seri Bob, Mia & Biscuit: ikuti cara E01 "Piksel = Kepingan Puzzle" (salin renders/edu-piksel menjadi folder baru untuk ${i.id}), bukan mesin reels. Jangan menjelajah ulang mesin dan jangan bertanya: ambil pilihan paling masuk akal dan tulis di catatan-${i.id}.md.`,
    [
      'PROGRES (supaya Ruang Produksi dan Studio Post menampilkannya)',
      `Catat setiap langkah dengan status.py, dari ~/animation-skills di WSL:`,
      `  python3 skills/reels-loop/engine/tools/status.py ${hasil} ${i.id} start naskah --title "${i.title.replace(/"/g, "'")}"`,
      `  python3 skills/reels-loop/engine/tools/status.py ${hasil} ${i.id} end naskah 0`,
      'lalu start/end yang sama untuk suara, cek, sampul, render, catatan, dan salin, berurutan. Langkah pertama menandai permintaan ini "diterima"; "end salin 0" menandainya "selesai".',
    ].join('\n'),
    [
      'WAJIB',
      '1. Fakta harus benar: pakai hanya isi dan angka dari "Isi yang diceritakan" dan sumbernya. Jangan menambah angka, nama, tanggal, atau klaim baru. Kalau ragu, buang kalimatnya.',
      i.photo
        ? '2. Gambar buatan sendiri. Foto post milik halaman lain, jadi hanya referensi: jangan tampilkan foto itu, logo, watermark, atau nama halaman lain di video.'
        : '2. Gambar buatan sendiri: tanpa foto, logo, watermark, atau nama halaman lain di video.',
      '3. Tanpa keranjang kuning dan tanpa produk: konten animasi tidak boleh membawa keranjang TikTok Shop. Video ini konten pertumbuhan.',
      '4. Hook di 2 detik pertama: hal paling mengejutkan dari faktanya langsung tampil, tanpa pembuka logo.',
      '5. Teks di layar pendek dan besar. Angka untuk suara ditulis sebagai kata.',
      `6. Penutup: satu pertanyaan untuk komentar yang nyambung dengan faktanya, lalu nama akun ${i.pageName}.`,
    ].join('\n'),
    [
      `HASIL di hasil-render/${i.id}/ (${hasil}/${i.id}/), seperti E01:`,
      `- ${files}, ${aspect.size}`,
      `- ${i.id}-<slug>.cover.jpg, ${i.id}-<slug>.srt, ${i.id}-<slug>.sheet.jpg`,
      `- captions-${i.id}.md: caption TikTok dan Facebook siap tempel dengan hashtag ${i.pageName}${i.post.hashtags.length ? ` (dari post: ${i.post.hashtags.slice(0, 8).map(h => `#${h.replace(/^#/, '')}`).join(' ')})` : ''}`,
      `- catatan-${i.id}.md, dan data/ (status.json, video.json, qa.json)`,
      'Jangan memosting dan jangan commit.',
    ].join('\n'),
  ]
  return parts.filter(Boolean).join('\n\n')
}

// ---------------------------------------------------------------- what the studio shows of a production

export type AnimStage = 'antre' | 'dikerjakan' | 'siap' | 'gagal' | 'hilang'
export type AnimStepState = 'todo' | 'running' | 'done' | 'fix' | 'failed'

/** The steps status.py knows, in order (Ruang Produksi's board). */
export const ANIM_STEPS: Array<{ key: string; label: string }> = [
  { key: 'naskah', label: 'Naskah' },
  { key: 'suara', label: 'Suara' },
  { key: 'cek', label: 'Cek' },
  { key: 'latar', label: 'Latar 3D' },
  { key: 'sampul', label: 'Sampul' },
  { key: 'render', label: 'Render' },
  { key: 'catatan', label: 'Catatan' },
  { key: 'salin', label: 'Salin' },
]

export interface AnimFile {
  name: string
  size: number
  role: 'vo' | 'tanpa' | 'video' | 'cover' | 'srt' | 'sheet' | 'captions' | 'catatan' | 'other'
}

/** One animation of a post as the studio keeps it (data/animasi.json). */
export interface AnimRecord {
  id: string
  postId: string
  title: string
  createdAt: string
  options: AnimOptions
  prompt: string
}

export interface AnimView extends AnimRecord {
  stage: AnimStage
  queue: { state: 'menunggu' | 'diterima' | 'selesai' | 'gagal'; acceptedAt: string | null; finishedAt: string | null } | null
  steps: Array<{ key: string; label: string; state: AnimStepState; seconds: number | null; result: string | null }>
  current: string | null
  progress: { label: string; done: number | null; total: number | null } | null
  files: AnimFile[]
  caption: string | null // captions-<ID>.md
  duration: number | null
  updated: string | null
  folder: string
}

/** GET /api/animasi */
export interface AnimList {
  items: AnimView[]
  hasil: { dir: string; ok: boolean } // hasil-render, and whether it is there
  ruang: { url: string; up: boolean } // the Ruang Produksi website, and whether it runs
}

export function fileRole(id: string, name: string): AnimFile['role'] {
  const n = name.toLowerCase()
  if (n.endsWith('.mp4')) return /-tanpa-vo\.mp4$/.test(n) ? 'tanpa' : /-vo\.mp4$/.test(n) ? 'vo' : 'video'
  if (n.endsWith('.cover.jpg') || n.endsWith('.cover.png')) return 'cover'
  if (n.endsWith('.srt')) return 'srt'
  if (n.endsWith('.sheet.jpg')) return 'sheet'
  if (n === `captions-${id.toLowerCase()}.md`) return 'captions'
  if (n === `catatan-${id.toLowerCase()}.md`) return 'catatan'
  return 'other'
}

/** Where a production is, from the queue request and the pipeline's status. */
export function animStage(queue: AnimView['queue'], steps: AnimView['steps'], hasVideo: boolean): AnimStage {
  if (steps.some(s => s.state === 'failed') || queue?.state === 'gagal') return 'gagal'
  if (queue?.state === 'selesai' || (hasVideo && steps.find(s => s.key === 'salin')?.state === 'done')) return 'siap'
  if (queue?.state === 'diterima' || steps.some(s => s.state !== 'todo')) return 'dikerjakan'
  if (queue?.state === 'menunggu') return 'antre'
  return hasVideo ? 'siap' : 'hilang'
}

/** The next free explainer id: neither a hasil-render folder nor a queued request uses it. */
export function nextAnimId(used: Iterable<string>): string {
  const nums = new Set<number>()
  for (const u of used) {
    const m = /^E(\d{2,3})(?:\.json)?$/.exec(u)
    if (m) nums.add(Number(m[1]))
  }
  let n = 1
  while (nums.has(n)) n++
  return `E${String(n).padStart(2, '0')}`
}
