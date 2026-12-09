// Animated videos of a post, made by the secret-animation pipeline (in WSL) through the production queue the
// Ruang Produksi website (transform-ui) uses too: the studio writes hasil-render/_antrian/<ID>.json with a full
// prompt, the Claude Code chat that watches that queue makes the video, and the pipeline's status and files show up
// in hasil-render/<ID>/ (status.py marks the request "diterima" at the first step and "selesai" after the copy).
// The studio only ever writes that request; hasil-render/<ID>/ belongs to the pipeline.
// Two kinds: a fact explainer of the post, or an animated product ad. The voice can be the creator's own recording
// (uploaded here, kept in data/animasi/<ID>/): then the maker hears it, times every word, and imagines the pictures
// to fit it. Never with the yellow cart: TikTok Shop counts animated content as content not filmed by the creator.
import { stripMarks } from './render/text'
import type { PostDoc } from './types'
import type { VideoDoc } from './video/types'

/** The explainer series of the production board (E01 was the first): /^[A-Z]\d{2,3}$/ like every board id. */
export const ANIM_ID = /^E\d{2,3}$/

/**
 * The "post" of animated videos that belong to no post (menu Video → Video animasi baru): most often an ad made to
 * the creator's own voice-over. Its form, voice-over and list work like a post's.
 */
export const SOLO_ID = 'mandiri'

export type AnimKind = 'fakta' | 'iklan' | 'umum'
export type AnimStyle = 'motion' | 'diorama' | 'tokoh'
export type AnimAspect = '9:16' | '1:1' | '4:5'
export type AnimVoice = 'upload' | 'keduanya' | 'vo' | 'tanpa'
export type AnimLang = 'id' | 'en'

/** The product of an animated ad. */
export interface AnimProduct {
  name: string // as the ad calls it
  points: string // what it does and why it helps, one per line
  audience: string // who it is for
  avoid: string // what must not be claimed about it
}

export interface AnimOptions {
  kind: AnimKind
  style: AnimStyle
  aspect: AnimAspect
  seconds: number // without the creator's voice-over; with one, the video is as long as the recording
  voice: AnimVoice
  lang: AnimLang
  subtitles: boolean // burned into the picture; an SRT file comes either way
  palette: 'brand' | 'bebas'
  brief: string // the facts the video tells, one per line (filled from the post, edited by the creator)
  idea: string // a general video: what the story is about (optional when the creator's voice-over tells it)
  product: AnimProduct
  transcript: string // what the creator's voice-over says (typed, or written by Gemini): a reference, times are re-measured
  note: string // anything else for the maker
}

/** The creator's own voice-over, as it was uploaded. */
export interface AnimVo {
  name: string // the uploaded file's name
  ext: string
  seconds: number
  bytes: number
  uploadedAt: string
}

/** What a voice-over may be: sound the browser can play, or a video whose sound is used. */
export const VO_EXTS = ['mp3', 'm4a', 'aac', 'wav', 'ogg', 'opus', 'flac', 'webm', 'mp4', 'mov', 'm4v']
export const VO_MAX_SECONDS = 180

export const ANIM_KINDS: Array<{ id: AnimKind; label: string; hint: string }> = [
  { id: 'fakta', label: 'Penjelas fakta', hint: 'fakta dari post atau yang kamu tulis, diceritakan dengan animasi' },
  { id: 'iklan', label: 'Iklan produk', hint: 'cerita animasi yang memperkenalkan produk: masalah, jalan keluar, hasil' },
  { id: 'umum', label: 'Umum', hint: 'cerita bebas, tanpa produk dan keranjang: ikut VO-mu atau idemu' },
]

export const ANIM_STYLES: Array<{ id: AnimStyle; label: string; hint: string }> = [
  { id: 'motion', label: 'Motion graphics 3D', hint: 'benda, angka, dan ikon 3D yang bergerak, seperti E01' },
  { id: 'diorama', label: 'Diorama 3D', hint: 'dunia mini dari ceritanya, kamera terbang menyusurinya' },
  { id: 'tokoh', label: 'Cerita dengan tokoh', hint: 'tokoh 3D mengalami masalahnya, lalu menemukan jalan keluarnya' },
]
export const ANIM_ASPECTS: Array<{ id: AnimAspect; label: string; size: string; hint: string }> = [
  { id: '9:16', label: '9:16', size: '1080×1920', hint: 'TikTok dan Reels' },
  { id: '1:1', label: '1:1', size: '1080×1080', hint: 'feed, seperti E01' },
  { id: '4:5', label: '4:5', size: '1080×1350', hint: 'feed Facebook, seukuran post foto' },
]
export const ANIM_SECONDS = [20, 30, 45, 60] as const
export const ANIM_VOICES: Array<{ id: AnimVoice; label: string; hint: string }> = [
  { id: 'upload', label: 'VO saya', hint: 'upload suaramu sendiri; gambarnya dibuat mengikuti VO' },
  { id: 'keduanya', label: 'VO AI + tanpa VO', hint: 'dua file: narasi suara AI, dan musik saja' },
  { id: 'vo', label: 'VO AI', hint: 'narasi suara AI, musik, efek suara' },
  { id: 'tanpa', label: 'Tanpa VO', hint: 'musik dan efek suara saja' },
]

const emptyProduct = (): AnimProduct => ({ name: '', points: '', audience: '', avoid: '' })

export function defaultAnimOptions(): AnimOptions {
  return {
    kind: 'fakta',
    style: 'motion',
    aspect: '9:16',
    seconds: 30,
    voice: 'keduanya',
    lang: 'id',
    subtitles: false,
    palette: 'brand',
    brief: '',
    idea: '',
    product: emptyProduct(),
    transcript: '',
    note: '',
  }
}

const pick = <T extends string>(v: unknown, ok: readonly T[], d: T): T => (ok.includes(v as T) ? (v as T) : d)
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\r/g, '').trim().slice(0, max) : '')

/** Options from a request body: anything unknown falls back to the default. */
export function normalizeAnimOptions(raw: Partial<AnimOptions> | null | undefined): AnimOptions {
  const d = defaultAnimOptions()
  const r = raw ?? {}
  const seconds = Number(r.seconds)
  const p: Partial<AnimProduct> = r.product && typeof r.product === 'object' ? r.product : {}
  return {
    kind: pick(r.kind, ANIM_KINDS.map(k => k.id), d.kind),
    style: pick(r.style, ANIM_STYLES.map(s => s.id), d.style),
    aspect: pick(r.aspect, ANIM_ASPECTS.map(a => a.id), d.aspect),
    seconds: Number.isFinite(seconds) ? Math.round(Math.min(90, Math.max(15, seconds))) : d.seconds,
    voice: pick(r.voice, ANIM_VOICES.map(v => v.id), d.voice),
    lang: pick(r.lang, ['id', 'en'] as const, d.lang),
    subtitles: r.subtitles === true,
    palette: pick(r.palette, ['brand', 'bebas'] as const, d.palette),
    brief: text(r.brief, 4000),
    idea: text(r.idea, 4000),
    product: { name: text(p.name, 80).replace(/\s+/g, ' '), points: text(p.points, 1500), audience: text(p.audience, 200), avoid: text(p.avoid, 400) },
    transcript: text(r.transcript, 6000),
    note: text(r.note, 1500),
  }
}

/**
 * The product of an ad, from the post's video plan: the product of its cart video (the idea the creator chose), for
 * the creator to check. Empty when the plan has none.
 */
export function defaultProduct(video?: Pick<VideoDoc, 'ideas' | 'chosen' | 'product'> | null): AnimProduct {
  const idea = video && video.chosen >= 0 ? video.ideas[video.chosen] : undefined
  if (!idea && !video?.product.name) return emptyProduct()
  return {
    name: (video?.product.name || idea?.product || '').trim(),
    points: [idea?.bridge, idea?.why].map(s => (s ?? '').trim()).filter(Boolean).join('\n'),
    audience: idea?.audience?.trim() ?? '',
    avoid: idea?.caution?.trim() ?? '',
  }
}

/** m:ss.s */
export function clockText(s: number): string {
  const m = Math.floor(s / 60)
  return `${m}:${(s - m * 60).toFixed(1).padStart(4, '0')}`
}

/** A transcript in phrases (seconds from the start) as lines the creator can read and correct: "[0:03.2] kata…". */
export function transcriptText(phrases: Array<{ start: number; text: string }>): string {
  return phrases.map(p => `[${clockText(p.start)}] ${p.text.replace(/\s+/g, ' ').trim()}`).filter(l => !/\]\s*$/.test(l)).join('\n')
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
  vo?: { path: string; vo: AnimVo } | null // the creator's voice-over: its Windows path and what was uploaded
  moment?: { about: string; facts: string; sources: Array<{ label: string; url: string }> } | null // a sky event instead of a post
}

const VOICE_TEXT: Record<Exclude<AnimVoice, 'upload'>, string> = {
  keduanya: 'dua versi: dengan VO suara AI (narasi, musik, efek suara) dan tanpa VO (musik dan efek suara saja)',
  vo: 'VO suara AI (narasi, musik, efek suara)',
  tanpa: 'tanpa VO (musik dan efek suara saja), ceritanya terbaca dari gambar dan teks pendek di layar',
}

const indent = (s: string) => s.split('\n').map(l => `  ${l}`).join('\n')

/**
 * The full prompt of a production request: the brief, the creator's choices (their own voice-over, when they uploaded
 * one), the rules of a fact page or of an honest ad, and where the result goes, so the chat that takes it from the
 * queue needs nothing else.
 */
export function animPrompt(i: AnimPromptInput): string {
  const o = i.options
  const ad = o.kind === 'iklan'
  const general = o.kind === 'umum'
  const own = o.voice === 'upload' && i.vo ? i.vo : null
  const p = o.product
  const aspect = ANIM_ASPECTS.find(a => a.id === o.aspect) ?? ANIM_ASPECTS[0]!
  const style = ANIM_STYLES.find(s => s.id === o.style) ?? ANIM_STYLES[0]!
  const hasil = wslPath(i.hasilDir)
  const src = i.post.source
  const sourceText = (src.text || src.ocr || '').replace(/\s+/g, ' ').trim()
  const lang = o.lang === 'en' ? 'bahasa Inggris (santai, mudah dipahami)' : 'bahasa Indonesia santai (tidak baku), seperti caption neotivee'
  const files = own
    ? `${i.id}-<slug>.mp4 (dengan VO pembuat)`
    : o.voice === 'keduanya'
      ? `${i.id}-<slug>-VO.mp4 dan ${i.id}-<slug>-tanpa-VO.mp4`
      : `${i.id}-<slug>.mp4`
  const solo = i.post.id === SOLO_ID
  const headline = plain(i.post.headline)
  const head = [
    `VIDEO: ${i.id} "${i.title}"`,
    solo ? `- Dari: Studio Post ${i.pageName} (menu Video → Video animasi baru, tanpa post)` : `- Dari: Studio Post ${i.pageName}, post ${i.post.id} (menu Video → Video animasi)`,
    `- Jenis: ${ad ? `iklan produk (animasi): ${p.name}` : general ? 'umum: cerita bebas, tanpa produk' : 'penjelas fakta'}`,
    headline ? `- Judul post: ${headline}` : null,
    i.moment ? `- Peristiwa: ${i.moment.about}` : null,
    `- Gaya: ${style.label} (${style.hint})`,
    `- Rasio: ${aspect.label}, ${aspect.size}, 30 fps`,
    own ? `- Durasi: ikut VO (${clockText(own.vo.seconds)}), plus ekor sekitar 1 detik untuk kartu penutup` : `- Durasi target: ${o.seconds} detik`,
    own
      ? `- Suara: VO dari pembuat (lihat bagian VO), apa adanya; bahasanya ${o.lang === 'en' ? 'Inggris' : 'Indonesia'} untuk SRT dan caption`
      : `- Suara: ${VOICE_TEXT[o.voice === 'upload' ? 'keduanya' : o.voice]}; narasi dalam ${lang}`,
    `- Subtitle di gambar: ${o.subtitles ? 'ya, besar dan rendah, tidak menutupi wajah, produk, atau angka' : 'tidak (teks narasi hanya di file .srt)'}`,
    `- Palet: ${o.palette === 'brand' && i.palette.length ? `warna ${i.pageName}: ${i.palette.join(', ')}, plus hitam dan putih` : `bebas, yang paling cocok dengan ${ad ? 'produknya' : general ? 'ceritanya' : 'faktanya'}`}`,
  ].filter(Boolean)

  const voPart = own
    ? [
        'VO DARI PEMBUAT (inti videonya)',
        `- File: ${wslPath(own.path)} (${own.vo.name}, ${clockText(own.vo.seconds)})`,
        o.transcript
          ? `- Transkrip dari studio (waktunya kira-kira, ukur ulang dari audionya):\n${indent(o.transcript)}`
          : '- Belum ada transkrip: dengarkan audionya dan tulis sendiri.',
        'Pakai VO ini apa adanya sebagai suara video: jangan membuat narasi baru dengan suara AI, jangan mengganti, menambah, atau memotong kata-katanya, dan jangan mengubah kecepatan atau nadanya. Boleh membersihkan derau ringan, menyamakan keras suara (loudnorm), dan menaruh musik serta efek suara pelan di bawahnya.',
        'Cara membuat gambarnya:',
        '1. Ukur waktu tiap kata dari audionya (Parakeet di kit, atau whisper large-v3-turbo), lalu bagi menjadi frasa di jeda napas.',
        '2. Bayangkan satu adegan untuk tiap frasa yang memperlihatkan apa yang diucapkan: benda, tokoh, tempat, metafora, angka. Adegan berganti di jeda; gerakan, angka, dan teks muncul tepat di kata yang ditekankan.',
        '3. Panjang video = panjang VO, plus ekor sekitar 1 detik untuk kartu penutup.',
        '4. Subtitle dan SRT memakai kata-kata VO yang sebenarnya.',
      ].join('\n')
    : null

  const flow = 'hook (masalah yang dikenal penonton, atau hasil yang mengejutkan) → masalahnya terasa → produk muncul sebagai jalan keluar → cara pakai atau cara kerjanya → hasilnya → ajakan'
  const contentPart = ad
    ? [
        'PRODUK YANG DIIKLANKAN',
        `- Nama: ${p.name || '(lihat VO)'}`,
        p.points ? `- Poin produk:\n${indent(p.points)}` : null,
        p.audience ? `- Untuk siapa: ${p.audience}` : null,
        p.avoid ? `- Jangan diklaim: ${p.avoid}` : null,
        own
          ? `Ceritanya ikut VO. Alur iklan berikut hanya pegangan untuk gambarnya: ${flow}.`
          : `Alur iklan: ${flow}. Tulis naskah narasinya sendiri dari poin produk: santai, jujur, kalimat pendek.`,
        headline ? `Hubungkan dengan fakta post ini (judul di atas) hanya kalau ${own ? 'VO menyebutnya' : 'nyambung secara wajar'}.` : null,
        'Produk digambar sendiri (model 3D atau ilustrasi yang mirip bentuk dan warnanya). Jangan memakai foto resmi, foto penjual, atau logo merek lain; nama produk boleh tampil sebagai teks.',
      ].filter(Boolean).join('\n')
    : general
      ? o.idea
        ? `IDE CERITA DARI PEMBUAT\n${o.idea}\n${own ? 'Ceritanya tetap ikut VO; ide ini gambaran adegan yang diinginkan pembuat.' : 'Tulis naskah narasinya sendiri dari ide ini: santai, kalimat pendek, dengan hook dan penutup.'}`
        : own ? 'CERITA\nCeritanya ikut VO: dengarkan, tangkap maksud dan suasananya, lalu bayangkan gambarnya.' : null
      : `ISI YANG DICERITAKAN (sudah dicek pembuat; satu fakta per baris)\n${o.brief || headline}`

  const sourceLines = ad
    ? []
    : [
        ...(i.moment?.sources ?? []).map(s => `- ${s.label}: ${s.url}`),
        i.moment?.facts ? `- Fakta yang boleh dipakai: ${i.moment.facts.replace(/\s+/g, ' ').trim()}` : null,
        src.url ? `- Tautan: ${src.url}` : null,
        src.author || src.site ? `- Halaman: ${[src.author, src.site].filter(Boolean).join(' · ')}` : null,
        sourceText ? `- Teks sumber: "${sourceText.slice(0, 1500)}${sourceText.length > 1500 ? '…' : ''}"` : null,
        i.photo ? `- Foto post (hanya referensi bentuk dan warna): ${wslPath(i.photo)}` : null,
        i.post.credit ? `- Kredit di post: ${i.post.credit}` : null,
      ].filter(Boolean)
  const sourcePart = sourceLines.length ? ['SUMBER', ...sourceLines].join('\n') : null

  const engine = o.style === 'tokoh'
    ? 'pakai mesin Blender dengan tokoh 3D seperti F06 dan S01 (docs/RESEP-VIDEO-BARU.md), dengan tokoh baru yang netral, bukan Bob, Mia & Biscuit kecuali catatan meminta'
    : `ikuti cara E01 "Piksel = Kepingan Puzzle" (salin renders/edu-piksel menjadi folder baru untuk ${i.id}), bukan mesin reels`
  const task = `Buat SATU ${ad ? 'video animasi iklan produk' : general ? 'video animasi' : 'video animasi penjelas'} untuk halaman ${i.pageName} (TikTok dan Facebook Reels) ${own ? 'yang mengikuti VO dari pembuat' : ad ? 'dari produk di atas' : general ? 'dari ide cerita di atas' : 'dari fakta di atas'}. Ini bukan seri Bob, Mia & Biscuit: ${engine}. Jangan menjelajah ulang mesin dan jangan bertanya: ambil pilihan paling masuk akal dan tulis di catatan-${i.id}.md.`

  const rules = ad
    ? [
        `1. Klaim produk hanya dari ${own ? 'VO dan ' : ''}poin produk di atas. Jangan menambah angka, hasil, atau janji (misalnya "pasti", "paling", "menyembuhkan"), dan hindari semua yang ada di "Jangan diklaim".`,
        '2. Gambar buatan sendiri: tanpa foto, logo, watermark, atau nama halaman dan merek lain.',
        '3. Tanpa keranjang kuning: konten animasi tidak boleh membawa keranjang TikTok Shop. Ajakan di akhir mengarah ke produk di profil atau ke video rekaman produknya, tidak ke luar TikTok.',
        '4. Hook di 2 detik pertama: masalah atau hasil yang paling mengena langsung tampil, tanpa pembuka logo.',
        `5. Teks di layar pendek dan besar; nama produk terbaca jelas paling tidak sekali.${own ? '' : ' Angka untuk suara ditulis sebagai kata.'}`,
        `6. Penutup: kartu dengan nama produk dan ajakan${own ? ' dari VO' : ''}, lalu nama akun ${i.pageName}.`,
      ]
    : general
      ? [
          `1. Kalau menyebut fakta, angka, atau nama, semuanya harus benar: hanya dari ${own ? 'VO, ' : ''}ide cerita, dan sumbernya. Jangan menambah klaim baru.`,
          i.photo
            ? '2. Gambar buatan sendiri. Foto post milik halaman lain, jadi hanya referensi: jangan tampilkan foto itu, logo, watermark, atau nama halaman lain di video.'
            : '2. Gambar buatan sendiri: tanpa foto, logo, watermark, atau nama halaman lain di video.',
          '3. Tanpa keranjang kuning dan tanpa produk: video ini konten umum untuk menjangkau penonton.',
          '4. Hook di 2 detik pertama: bagian paling menarik dari ceritanya langsung tampil, tanpa pembuka logo.',
          `5. Teks di layar pendek dan besar.${own ? '' : ' Angka untuk suara ditulis sebagai kata.'}`,
          `6. Penutup yang nyambung dengan ceritanya (pertanyaan untuk komentar atau ajakan mengikuti), lalu nama akun ${i.pageName}.`,
        ]
      : [
        `1. Fakta harus benar: pakai hanya isi dan angka dari ${own ? 'VO, ' : ''}"Isi yang diceritakan", dan sumbernya. Jangan menambah angka, nama, tanggal, atau klaim baru. Kalau ragu, buang kalimatnya.`,
        i.photo
          ? '2. Gambar buatan sendiri. Foto post milik halaman lain, jadi hanya referensi: jangan tampilkan foto itu, logo, watermark, atau nama halaman lain di video.'
          : '2. Gambar buatan sendiri: tanpa foto, logo, watermark, atau nama halaman lain di video.',
        '3. Tanpa keranjang kuning dan tanpa produk: konten animasi tidak boleh membawa keranjang TikTok Shop. Video ini konten pertumbuhan.',
        '4. Hook di 2 detik pertama: hal paling mengejutkan dari faktanya langsung tampil, tanpa pembuka logo.',
        `5. Teks di layar pendek dan besar.${own ? '' : ' Angka untuk suara ditulis sebagai kata.'}`,
        `6. Penutup: satu pertanyaan untuk komentar yang nyambung dengan faktanya, lalu nama akun ${i.pageName}.`,
      ]

  const parts = [
    head.join('\n'),
    voPart,
    contentPart,
    sourcePart,
    o.note ? `CATATAN DARI PEMBUAT\n${o.note}` : null,
    task,
    [
      'PROGRES (supaya Ruang Produksi dan Studio Post menampilkannya)',
      `Catat setiap langkah dengan status.py, dari ~/animation-skills di WSL:`,
      `  python3 skills/reels-loop/engine/tools/status.py ${hasil} ${i.id} start naskah --title "${i.title.replace(/"/g, "'")}"`,
      `  python3 skills/reels-loop/engine/tools/status.py ${hasil} ${i.id} end naskah 0`,
      'lalu start/end yang sama untuk suara, cek, sampul, render, catatan, dan salin, berurutan. Langkah pertama menandai permintaan ini "diterima"; "end salin 0" menandainya "selesai".',
      'Selama render, jalankan juga di latar (halaman Studio Post lalu menampilkan frame terakhir, jumlah frame, dan sisa waktunya):',
      `  ~/.venvs/whisper/bin/python skills/reels-loop/engine/tools/frames_progress.py ${hasil} ${i.id} <folder frame> <jumlah frame>`,
      'Langkah panjang lain (suara, QA) menulis data/progress.json lewat reel_progress.py, dan status.py ... event "<teks>" --step <langkah> mencatat apa yang sedang dikerjakan.',
      own ? 'Dengan VO dari pembuat, langkah suara = membersihkan VO itu dan mengukur waktu tiap katanya (tanpa suara AI).' : null,
    ].filter(Boolean).join('\n'),
    ['WAJIB', ...rules].join('\n'),
    [
      `HASIL di hasil-render/${i.id}/ (${hasil}/${i.id}/), seperti E01:`,
      `- ${files}, ${aspect.size}`,
      `- ${i.id}-<slug>.cover.jpg, ${i.id}-<slug>.srt, ${i.id}-<slug>.sheet.jpg`,
      `- captions-${i.id}.md: caption TikTok dan Facebook siap tempel dengan hashtag ${i.pageName}${i.post.hashtags.length ? ` (dari post: ${i.post.hashtags.slice(0, 8).map(h => `#${h.replace(/^#/, '')}`).join(' ')})` : ''}${ad ? '; sebut nama produknya tanpa klaim berlebihan, dan tutup dengan satu baris pengingat untuk pembuat: unggah tanpa keranjang kuning' : ''}`,
      `- catatan-${i.id}.md, dan data/ (status.json, video.json, qa.json)`,
      'Jangan memosting dan jangan commit.',
    ].join('\n'),
  ]
  return parts.filter(Boolean).join('\n\n')
}

// ---------------------------------------------------------------- what the studio shows of a production

export type AnimStage = 'antre' | 'dikerjakan' | 'siap' | 'gagal' | 'hilang'

export const ANIM_STAGE_TEXT: Record<AnimStage, string> = {
  antre: 'Menunggu Claude Code',
  dikerjakan: 'Sedang dibuat',
  siap: 'Siap unggah',
  gagal: 'Ada langkah gagal',
  hilang: 'Tidak ada di antrean',
}

/** Where an animation is opened: its post's Video animasi tab, or the page of the ones without a post. */
export const animPage = (postId: string) => (postId === SOLO_ID ? '/video/animasi' : `/video/${postId}?tab=animasi`)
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
  vo: AnimVo | null // the creator's voice-over, in data/animasi/<ID>/
}

/**
 * Where a long step is (the pipeline's data/progress.json, from reel_progress.py or frames_progress.py): `since` is when
 * the stage began and `at` the last write, so the time left can be estimated; `frame` is the newest frame finished and
 * `preview` the time of its small picture (data/pratinjau/proses.jpg, served by /api/animasi/<id>/proses), if any.
 */
export interface AnimProgress {
  label: string
  done: number | null
  total: number | null
  unit: string | null
  since: string | null
  at: string | null
  frame: number | null
  preview: number | null
}

/** One line of the pipeline's history (status.json), newest first on the page. */
export interface AnimLogLine {
  t: string
  step: string | null
  event: string
  text: string | null
}

/** Seconds left at the pace so far, or null while there is too little to go on (a few seconds or none done). */
export function progressLeft(p: Pick<AnimProgress, 'done' | 'total' | 'since' | 'at'>): number | null {
  if (!p.done || !p.total || p.done >= p.total || !p.since || !p.at) return null
  const spent = (Date.parse(p.at) - Date.parse(p.since)) / 1000
  if (!(spent >= 20)) return null
  return Math.round(((p.total - p.done) * spent) / p.done)
}

/** "sisa ± 12 mnt" in words: under a minute, minutes, or hours and minutes. */
export function leftText(s: number): string {
  if (s < 60) return 'kurang dari 1 mnt'
  const m = Math.round(s / 60)
  return m < 60 ? `± ${m} mnt` : `± ${Math.floor(m / 60)} jam ${m % 60} mnt`
}

/** A history line in words, with its step's label (a step's start, end, fix or failure, or a note). */
export function logText(l: AnimLogLine): string {
  const label = ANIM_STEPS.find(s => s.key === l.step)?.label ?? ''
  const what = l.event === 'start' ? `${label} dimulai` : l.event === 'done' ? `${label} selesai` : l.event === 'failed' ? `${label} gagal` : l.event === 'fix' ? `${label} diperbaiki` : label
  return [what.trim(), l.text?.trim()].filter(Boolean).join(': ')
}

export interface AnimView extends AnimRecord {
  stage: AnimStage
  queue: { state: 'menunggu' | 'diterima' | 'selesai' | 'gagal'; acceptedAt: string | null; finishedAt: string | null } | null
  steps: Array<{ key: string; label: string; state: AnimStepState; seconds: number | null; result: string | null }>
  current: string | null
  progress: AnimProgress | null
  log: AnimLogLine[] // the last lines of the pipeline's history, newest first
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
  vo: AnimVo | null // the post's voice-over waiting to be sent (with ?post)
  tools: { ffmpeg: boolean; transcribe: boolean } // reading a voice-over; Gemini writing what it says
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
