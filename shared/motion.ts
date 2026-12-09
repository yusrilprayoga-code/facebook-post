// Video motion: the creator's own video with UI motion graphics on it, in the style of the "Dribbble-level UI motion"
// skill: one shape that is never cut, morphing through UI states (button, loader, player, slider, toggle, tabs, chart,
// ⌘K, toast) on every beat of a ~120 BPM song, driven by a cursor with real clicks and drags, springs everywhere.
// The studio takes the video, the song and the creator's choices and queues the request for the Claude Code chat that
// watches hasil-render/_antrian (the same queue as Video animasi and Ruang Produksi), in two passes, like the skill's
// start: first the state list on the beat grid (data/rencana.json, nothing coded yet), which the creator approves or
// asks to change here; then the code, one frame per beat to check, and the full render. Series M (M01, M02, …).
// The creator also picks the colours (black and white, one accent, or a free palette), where the UI sits in the video
// (start to end, one round at the start, or a span; a long span is one flow or the round repeated) and the subtitles
// of what they say in it (with, without, or both files).
import { clockText, SOLO_ID, wslPath } from './animasi'
import type { AnimFile, AnimLogLine, AnimProgress, AnimStepState } from './animasi'

/** The motion series of the production board: /^[A-Z]\d{2,3}$/ like every board id. */
export const MOTION_ID = /^M\d{2,3}$/

export type MotionStateKey = 'tombol' | 'loader' | 'centang' | 'island' | 'player' | 'progress' | 'volume' | 'toggle' | 'tab' | 'grafik' | 'cmdk' | 'toast'

export interface MotionStateDef {
  id: MotionStateKey
  label: string
  hint: string
  needs?: MotionStateKey[] // states it grows out of: the chain breaks without them
}

/** The UI states the shape can become, in the order of the skill's example chain (it loops back to the button). */
export const MOTION_STATES: MotionStateDef[] = [
  { id: 'tombol', label: 'Tombol', hint: 'diklik kursor, lalu berubah' },
  { id: 'loader', label: 'Loader', hint: 'lingkaran yang berputar' },
  { id: 'centang', label: 'Centang', hint: 'tanda berhasil tergambar' },
  { id: 'island', label: 'Dynamic island', hint: 'pil hitam di atas layar' },
  { id: 'player', label: 'Music player', hint: 'play berubah bentuk jadi pause' },
  { id: 'progress', label: 'Geser progress', hint: 'kursor menggeser bilah lagu', needs: ['player'] },
  { id: 'volume', label: 'Volume slider', hint: 'meregang saat ditarik lewat batas', needs: ['player', 'progress'] },
  { id: 'toggle', label: 'Toggle', hint: 'menyala tepat di ketukan' },
  { id: 'tab', label: 'Tab', hint: 'indikator cair, tepi depan meregang duluan' },
  { id: 'grafik', label: 'Grafik', hint: 'garis tergambar sendiri, tooltip saat disorot' },
  { id: 'cmdk', label: '⌘K', hint: 'ketik untuk menyaring, lalu Enter' },
  { id: 'toast', label: 'Toast', hint: 'notifikasi singkat, lalu kembali ke tombol' },
]
export const MOTION_MIN_STATES = 8
export const MOTION_MAX_STATES = 12

/**
 * The look. "editorial" (from the creator's example, 9 Dec): the talking head alternates with full-screen motion
 * graphics that show what is said, giant words stand behind the speaker (cut out with a person matte), interface cards
 * float over the chest, curved sweeps / pops / slides between them, clean white subtitles. "podcast" (the creator's
 * second example, 9 Dec): gold script hero-word captions, the video shrinking into a rounded window on cream paper with
 * cut-out stickers, lime chips, halos behind the head. Both are made with the video-motion skill (edit.json + run.sh).
 * "ui": the UI motion skill, one shape morphing on every beat over the video.
 */
export type MotionStyle = 'editorial' | 'podcast' | 'ui'
export const MOTION_STYLES: Array<{ id: MotionStyle; label: string; hint: string }> = [
  { id: 'editorial', label: 'Editorial', hint: 'rekamanmu berselang dengan ilustrasi motion graphics penuh layar, tulisan raksasa di belakangmu, kartu UI, transisi, dan subtitle bersih' },
  { id: 'podcast', label: 'Podcast', hint: 'caption kata kunci emas bergaya tulisan tangan, video mengecil ke jendela di atas kertas krem dengan stiker, chip lime, dan halo di belakang kepala' },
  { id: 'ui', label: 'UI motion', hint: 'satu bentuk UI yang terus berubah di atas rekamanmu, mengikuti ketukan lagu' },
]
/** The looks made with the video-motion skill: a plan of segments, not of beats. */
export const isSkillStyle = (s: MotionStyle): boolean => s !== 'ui'

export type MotionColor = 'mono' | 'aksen' | 'bebas'
export type MotionMode = 'atas' | 'dalam'
export type MotionAspect = 'ikut' | '9:16' | '1:1'
export type MotionPlace = 'penuh' | 'awal' | 'rentang'
export type MotionFill = 'alur' | 'ulang'
export type MotionSound = 'pelan' | 'asli' | 'mati'
export type MotionSubtitle = 'pakai' | 'tanpa' | 'keduanya'

export const MOTION_COLORS: Array<{ id: MotionColor; label: string; hint: string }> = [
  { id: 'mono', label: 'Hitam-putih', hint: 'hitam dan putih murni, seperti contoh skill' },
  { id: 'aksen', label: 'Satu aksen', hint: 'hitam-putih dengan satu warna' },
  { id: 'bebas', label: 'Bebas', hint: 'warna sebanyak yang kamu mau, atau dipilihkan dari warna videomu' },
]
/** Colours offered for a free palette; the picker adds any other. */
export const MOTION_SWATCHES = ['#111111', '#FFFFFF', '#ECE8E1', '#FFC800', '#FF5A36', '#FF7AB6', '#2F80ED', '#14B8A6', '#27AE60', '#1E2A5A']
export const MOTION_MAX_COLORS = 6

export const MOTION_MODES: Array<{ id: MotionMode; label: string; hint: string }> = [
  { id: 'atas', label: 'UI di atas video', hint: 'bentuknya melayang di atas rekamanmu, di bagian yang kosong' },
  { id: 'dalam', label: 'Video di dalam bentuk', hint: 'kanvas abu-abu hangat; rekamanmu diputar di dalam bentuk saat jadi player atau island' },
]
export const MOTION_ASPECTS: Array<{ id: MotionAspect; label: string; hint: string }> = [
  { id: 'ikut', label: 'Ikut video', hint: 'bentuk frame mengikuti rekamanmu' },
  { id: '9:16', label: '9:16', hint: '1080×1920 · TikTok dan Reels' },
  { id: '1:1', label: '1:1', hint: '1440×1440 · kotak, seperti contoh skill' },
]
export const MOTION_PLACES: Array<{ id: MotionPlace; label: string; hint: string }> = [
  { id: 'penuh', label: 'Awal sampai akhir', hint: 'UI ikut dari detik pertama sampai videonya habis' },
  { id: 'awal', label: 'Di awal', hint: 'satu putaran 7 bar dari detik 0, lalu video berlanjut tanpa UI' },
  { id: 'rentang', label: 'Rentang', hint: 'dari detik sekian sampai detik sekian; di luar itu video tampil bersih' },
]
export const MOTION_FILLS: Array<{ id: MotionFill; label: string; hint: string }> = [
  { id: 'alur', label: 'Satu alur', hint: 'state disebar sepanjang rentangnya, mengikuti isi videonya, tanpa pengulangan (paling panjang 64 bar, sekitar 2 menit; yang lebih panjang mengulang alur itu)' },
  { id: 'ulang', label: 'Diulang', hint: 'putaran 7 bar yang sama berulang, sambungannya mulus' },
]
export const MOTION_SOUNDS: Array<{ id: MotionSound; label: string; text: string }> = [
  { id: 'pelan', label: 'Pelan', text: 'pelan di bawah lagu' },
  { id: 'asli', label: 'Asli', text: 'tetap seperti aslinya' },
  { id: 'mati', label: 'Mati', text: 'dimatikan' },
]
export const MOTION_SUBTITLES: Array<{ id: MotionSubtitle; label: string; hint: string }> = [
  { id: 'pakai', label: 'Pakai', hint: 'ucapan di videomu ditulis di layar' },
  { id: 'tanpa', label: 'Tanpa', hint: 'hanya UI-nya, tanpa subtitle' },
  { id: 'keduanya', label: 'Keduanya', hint: 'dua file dari render yang sama: dengan subtitle dan tanpa subtitle' },
]
/** Color grading of the creator's video: off by default (the creator asked, 9 Dec), a choice per request. */
export type MotionGrade = 'tanpa' | 'pakai'
export const MOTION_GRADES: Array<{ id: MotionGrade; label: string; hint: string }> = [
  { id: 'tanpa', label: 'Tanpa', hint: 'warna rekamanmu tetap seperti aslinya' },
  { id: 'pakai', label: 'Pakai', hint: 'grade sinematik: sorotan hangat, bayangan teal, kontras filmik (hanya rekamanmu, ilustrasi tidak berubah)' },
]

/**
 * Visual effects that answer the sounds and the cuts (the video-motion skill's vfxlib.py), each one on or off.
 * Default (the creator asked, 9 Dec): the glare sweep, the zoom blur and the glitch; no shake and no flash.
 */
export type MotionEffect = 'glare' | 'zoomblur' | 'glitch' | 'getar' | 'kilat'
export const MOTION_EFFECTS: Array<{ id: MotionEffect; label: string; hint: string; key: string }> = [
  { id: 'glare', label: 'Glare transisi', hint: 'sapuan cahaya diagonal yang hangat melintas di setiap potongan', key: 'glare' },
  { id: 'zoomblur', label: 'Zoom blur', hint: 'blur radial singkat tepat di setiap potongan', key: 'zoomblur' },
  { id: 'glitch', label: 'Glitch', hint: 'warna RGB terbelah sesaat di kata ancaman', key: 'glitch' },
  { id: 'getar', label: 'Getar', hint: 'layar bergetar saat kata besar atau cap mendarat', key: 'shake' },
  { id: 'kilat', label: 'Kilat', hint: 'kilatan putih singkat saat kata besar mendarat dan di potongan', key: 'flash' },
]
export const DEFAULT_EFFECTS: MotionEffect[] = ['glare', 'zoomblur', 'glitch']
/** The skill's edit.json "vfx" for these effects: every one named, 1 on and 0 off. */
export function effectsVfx(effects: readonly MotionEffect[]): string {
  return `{${MOTION_EFFECTS.map(e => `"${e.key}": ${effects.includes(e.id) ? 1 : 0}`).join(', ')}}`
}
/** "glare transisi, zoom blur (tanpa getar, kilat)" */
export function effectsText(effects: readonly MotionEffect[]): string {
  const on = MOTION_EFFECTS.filter(e => effects.includes(e.id)).map(e => e.label.toLowerCase())
  const off = MOTION_EFFECTS.filter(e => !effects.includes(e.id)).map(e => e.label.toLowerCase())
  return `${on.length ? on.join(', ') : 'tidak ada'}${off.length && on.length ? ` (tanpa ${off.join(', ')})` : ''}`
}

/** The skill's sequence is 7 bars; one long flow is at most 64 (about two minutes at 120 BPM), then it repeats. */
export const MOTION_ROUND_BARS = 7
export const MOTION_MAX_BARS = 64
const BAR_SECONDS = 2 // four beats at 120 BPM; the maker measures the song's own tempo

/** Where to find a royalty-free song that may be used commercially. */
export const SONG_SOURCE = { label: 'Mixkit', url: 'https://mixkit.co/free-stock-music/' }

export interface MotionOptions {
  style: MotionStyle // editorial (the creator's example) or the UI motion skill
  states: MotionStateKey[] // 8 to 12, always in the chain's order (the UI motion look; editorial uses them for its cards)
  color: MotionColor // pure black and white, with one accent, or free
  accent: string // #RRGGBB, used with color "aksen"
  palette: string[] // #RRGGBB, used with color "bebas", the most used first; empty: the maker picks from the video
  mode: MotionMode
  aspect: MotionAspect
  place: MotionPlace // the whole video, one round at the start, or a span
  at: number // with place "rentang": where the UI comes in, in seconds of the video
  until: number // with place "rentang": where it has gone
  fill: MotionFill // a span longer than one round: one long flow, or the round repeated
  sound: MotionSound // the video's own sound under the song
  subtitle: MotionSubtitle // what the creator says in the video, on screen: with, without, or both files
  grade: MotionGrade // a filmic colour grade on the creator's video, or its own colours (the default)
  effects: MotionEffect[] // the visual effects on the cuts and the sounds, in MOTION_EFFECTS' order
  texts: string // the words on the UI (button label, toast, island…), as the creator writes them
  note: string // anything else for the maker
}

/** A video or a song as it was uploaded. */
export interface MotionMedia {
  name: string
  ext: string
  seconds: number
  bytes: number
  uploadedAt: string
  width: number // 0 for a song
  height: number
  audio: boolean
}
export type MotionMediaKind = 'video' | 'lagu'

export const MOTION_VIDEO_EXTS = ['mp4', 'mov', 'm4v', 'webm', 'mkv']
export const MOTION_SONG_EXTS = ['mp3', 'm4a', 'aac', 'wav', 'ogg', 'opus', 'flac']
export const MOTION_MAX_SECONDS = 600

export const DEFAULT_ACCENT = '#FFC800'

export function defaultMotionOptions(): MotionOptions {
  return {
    style: 'editorial',
    states: MOTION_STATES.map(s => s.id),
    color: 'mono',
    accent: DEFAULT_ACCENT,
    palette: [],
    mode: 'atas',
    aspect: 'ikut',
    place: 'penuh',
    at: 0,
    until: 0,
    fill: 'alur',
    sound: 'pelan',
    subtitle: 'keduanya',
    grade: 'tanpa',
    effects: [...DEFAULT_EFFECTS],
    texts: '',
    note: '',
  }
}

const ORDER = MOTION_STATES.map(s => s.id)
const pick = <T extends string>(v: unknown, ok: readonly T[], d: T): T => (ok.includes(v as T) ? (v as T) : d)
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\r/g, '').trim().slice(0, max) : '')
const hexOf = (v: unknown) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v.trim()) ? v.trim().toUpperCase() : '')
const secondsOf = (v: unknown, d: number) => {
  const n = Number(v)
  return Number.isFinite(n) ? Math.round(Math.min(MOTION_MAX_SECONDS, Math.max(0, n)) * 10) / 10 : d
}

/** States in the chain's order, each with the ones it grows out of. */
export function withNeeds(states: readonly string[]): MotionStateKey[] {
  const on = new Set<MotionStateKey>()
  for (const s of states) {
    const def = MOTION_STATES.find(d => d.id === s)
    if (!def) continue
    on.add(def.id)
    for (const n of def.needs ?? []) on.add(n)
  }
  return ORDER.filter(s => on.has(s))
}

/** Turn a state on (with the ones it needs) or off (with the ones that need it). */
export function toggleState(states: readonly MotionStateKey[], id: MotionStateKey): MotionStateKey[] {
  if (!states.includes(id)) return withNeeds([...states, id])
  const off = new Set<MotionStateKey>([id])
  for (const d of MOTION_STATES) if (d.needs?.includes(id)) off.add(d.id)
  return withNeeds(states.filter(s => !off.has(s)))
}

/** Options from a request body: anything unknown falls back to the default. */
export function normalizeMotionOptions(raw: Partial<MotionOptions> | null | undefined): MotionOptions {
  const d = defaultMotionOptions()
  const r = raw ?? {}
  // the first version's places: "detik" played one round from a second, "ulang" repeated it through the video
  const old = String(r.place)
  const at = secondsOf(r.at, d.at)
  return {
    style: pick(r.style, MOTION_STYLES.map(s => s.id), d.style),
    states: Array.isArray(r.states) ? withNeeds(r.states.map(String)) : d.states,
    color: pick(r.color, MOTION_COLORS.map(c => c.id), d.color),
    accent: hexOf(r.accent) || d.accent,
    palette: Array.isArray(r.palette) ? [...new Set(r.palette.map(hexOf).filter(Boolean))].slice(0, MOTION_MAX_COLORS) : d.palette,
    mode: pick(r.mode, MOTION_MODES.map(m => m.id), d.mode),
    aspect: pick(r.aspect, MOTION_ASPECTS.map(a => a.id), d.aspect),
    place: old === 'ulang' ? 'penuh' : old === 'detik' ? 'rentang' : pick(r.place, MOTION_PLACES.map(p => p.id), d.place),
    at,
    until: old === 'detik' && r.until === undefined ? secondsOf(at + MOTION_ROUND_BARS * BAR_SECONDS, d.until) : secondsOf(r.until, d.until),
    fill: old === 'ulang' ? 'ulang' : pick(r.fill, MOTION_FILLS.map(f => f.id), d.fill),
    sound: pick(r.sound, MOTION_SOUNDS.map(s => s.id), d.sound),
    subtitle: pick(r.subtitle, MOTION_SUBTITLES.map(s => s.id), d.subtitle),
    grade: pick(r.grade, MOTION_GRADES.map(g => g.id), d.grade),
    effects: Array.isArray(r.effects) ? MOTION_EFFECTS.map(e => e.id).filter(id => (r.effects as unknown[]).includes(id)) : d.effects,
    texts: text(r.texts, 1500),
    note: text(r.note, 1500),
  }
}

/** What still keeps a request from being sent, or '' when it can go. */
export function motionMissing(o: MotionOptions, video: MotionMedia | null): string {
  if (!video) return 'Upload videonya dulu.'
  if (o.style === 'ui' && o.states.length < MOTION_MIN_STATES) return `Pilih paling sedikit ${MOTION_MIN_STATES} state UI (sekarang ${o.states.length}).`
  if (o.style === 'ui' && o.states.length > MOTION_MAX_STATES) return `Paling banyak ${MOTION_MAX_STATES} state UI.`
  if (o.place === 'rentang') {
    if (o.at >= video.seconds) return `Detik mulai harus sebelum video habis (${clockText(video.seconds)}).`
    if (o.until <= o.at) return 'Detik selesai harus sesudah detik mulai.'
    if (Math.min(o.until, video.seconds) - o.at < BAR_SECONDS) return `Rentangnya paling sedikit ${BAR_SECONDS} detik (satu bar).`
  }
  return ''
}

/** Where the UI is in the video, in seconds, with the bars of one round (at 120 BPM) and how many rounds fill it. */
export interface MotionSpan {
  from: number
  to: number
  bars: number
  rounds: number // the last one may be cut short
}

export function motionSpan(o: Pick<MotionOptions, 'place' | 'at' | 'until' | 'fill'>, video: Pick<MotionMedia, 'seconds'> | null): MotionSpan {
  const end = video?.seconds ?? 0
  const barsIn = (s: number) => Math.max(1, Math.round(s / BAR_SECONDS))
  if (o.place === 'awal') {
    const to = Math.min(end || Infinity, MOTION_ROUND_BARS * BAR_SECONDS)
    return { from: 0, to, bars: Math.min(MOTION_ROUND_BARS, barsIn(to)), rounds: 1 }
  }
  const from = o.place === 'rentang' ? Math.min(o.at, end) : 0
  const to = o.place === 'rentang' ? Math.max(from, Math.min(o.until, end)) : end
  const total = barsIn(to - from)
  const bars = Math.min(o.fill === 'ulang' ? MOTION_ROUND_BARS : MOTION_MAX_BARS, total)
  return { from, to, bars, rounds: Math.ceil(total / bars) }
}

/** The colours in a few words. */
export function colorText(o: Pick<MotionOptions, 'color' | 'accent' | 'palette'>): string {
  if (o.color === 'aksen') return `hitam-putih + satu aksen ${o.accent}`
  if (o.color === 'bebas') return o.palette.length ? `bebas: ${o.palette.join(', ')}` : 'bebas, dipilih dari warna videonya'
  return 'hitam-putih murni'
}

/** Where the UI is, in a few words. */
export function placeText(o: Pick<MotionOptions, 'place' | 'at' | 'until' | 'fill'>): string {
  if (o.place === 'awal') return 'di awal'
  const fill = o.fill === 'ulang' ? ', diulang' : ''
  return o.place === 'rentang' ? `${clockText(o.at)}–${clockText(o.until)}${fill}` : `awal sampai akhir${fill}`
}

export const subtitleText = (s: MotionSubtitle) => (s === 'pakai' ? 'dengan subtitle' : s === 'keduanya' ? 'dengan dan tanpa subtitle' : 'tanpa subtitle')

/** The copy without subtitles of a request for both files (M01-<slug>.tanpa-subtitle.mp4). */
export const isNoSubtitleFile = (name: string) => /[.-]tanpa-subtitle\.mp4$/i.test(name)

/**
 * The size of the result: 9:16 is 1080×1920, 1:1 the skill's 1440×1440, and "ikut video" the video's own shape with
 * its long side at 1920 (a nearly square video becomes 1440×1440). Even numbers, for the encoder.
 */
export function motionSize(aspect: MotionAspect, video: Pick<MotionMedia, 'width' | 'height'> | null): { w: number; h: number } {
  if (aspect === '9:16') return { w: 1080, h: 1920 }
  if (aspect === '1:1') return { w: 1440, h: 1440 }
  const w = video?.width ?? 0
  const h = video?.height ?? 0
  if (!(w > 0 && h > 0)) return { w: 1080, h: 1920 }
  const r = w / h
  if (r > 0.9 && r < 1.1) return { w: 1440, h: 1440 }
  const even = (n: number) => Math.round(n / 2) * 2
  return r < 1 ? { w: even((1920 * w) / h), h: 1920 } : { w: 1920, h: even((1920 * h) / w) }
}

const stateLabel = (id: string) => MOTION_STATES.find(s => s.id === id)?.label ?? id

// ---------------------------------------------------------------- the prompt

export interface MotionPromptInput {
  id: string
  title: string
  postId: string | null // null for a video without a post (menu Video → Video motion baru)
  headline: string
  pageName: string
  options: MotionOptions
  hasilDir: string // Windows path of hasil-render
  video: { path: string; media: MotionMedia } // Windows paths
  song: { path: string; media: MotionMedia } | null
}

export type MotionFase = 'rencana' | 'render'

const indent = (s: string) => s.split('\n').map(l => `  ${l}`).join('\n')

/** The colours as a rule for the maker. */
function colorRule(o: MotionOptions): string {
  if (o.color === 'aksen') return `komponen hitam dan putih dengan satu warna aksen ${o.accent}`
  if (o.color === 'bebas') {
    return o.palette.length
      ? `warna bebas dari palet pembuat: ${o.palette.join(', ')} (urutan = paling banyak dipakai duluan; tentukan sendiri mana untuk latar, permukaan, teks, dan aksen; teks selalu kontras)`
      : 'warna bebas: susun sendiri palet 3–5 warna yang serasi dengan warna videonya (ambil dari beberapa frame-nya); teks selalu kontras'
  }
  return 'komponen hitam dan putih murni, tanpa warna lain'
}

/** The skill's direction, structure, build rules and gotchas, in the words the maker works from. */
function skillPart(o: MotionOptions, size: { w: number; h: number }, span: MotionSpan): string {
  const ground = o.mode === 'dalam' ? (o.color === 'bebas' ? 'kanvas polos (abu-abu hangat yang terang, atau warna latar dari paletnya)' : 'kanvas abu-abu hangat yang terang') : 'rekaman pembuat sebagai latar'
  const chain = o.states.map(stateLabel).join(' → ')
  return [
    'ARAH (dari skill UI motion, wajib)',
    `- Gerak UI setingkat Dribbble. Satu bentuk, tidak pernah dipotong: setiap state adalah elemen yang sama yang berubah ukuran, radius, dan warnanya, sementara isinya berganti dengan blur singkat.`,
    '- Kursor menggerakkan setiap perubahan dengan klik dan drag sungguhan.',
    `- ${ground}, ${colorRule(o)}, satu font UI yang bersih (Geist).`,
    '- Pegas di mana-mana, paling banyak sedikit overshoot. Kamera zoom supaya tiap state mengisi frame. Frame terakhir sama dengan frame pertama, jadi berulang mulus.',
    '- Dilarang: easing memantul, ledakan partikel, glow, gradien di UI, ketebalan garis ikon yang tidak sama, waktu mati, apa pun yang terlihat seperti template.',
    '',
    'STRUKTUR',
    `- Ikuti tempo lagu (sekitar 120 BPM): satu putaran ±${span.bars} bar${span.rounds > 1 ? `, diputar ±${span.rounds}×` : ''}, sesuatu terjadi di setiap ketukan (lihat Penempatan).`,
    `- State yang dipilih pembuat, dengan urutan ini, lalu kembali ke awal: ${chain} → ${stateLabel(o.states[0] ?? 'tombol')}.`,
    '- Rantai contoh skill sebagai pegangan (pakai hanya bagian yang dipilih): tombol → loader → centang → dynamic island → music player dengan play/pause yang berubah bentuk → kursor menggeser bilah progress → bilah itu jadi volume slider yang meregang saat ditarik lewat batas → toggle menyala tepat di ketukan → knob-nya jadi indikator tab yang cair → tab membuka grafik yang tergambar sendiri, dengan tooltip saat disorot → menyusut jadi ⌘K → ketik untuk menyaring → Enter → toast → kembali ke tombol.',
    '',
    'CARA MEMBUAT (kode baru ditulis di fase 2)',
    `1. Satu file HTML berukuran ${size.w}×${size.h}. Semua gaya dihitung dari waktu di dalam seek(t): tanpa transisi CSS, tanpa timer, tanpa state yang dibawa dari frame ke frame.`,
    '2. Pegas = respons langkah dalam bentuk tertutup. Nilai yang targetnya berubah berkali-kali = jumlah satu pegas per perubahan, jadi tetap fungsi murni dari waktu.',
    '3. Dua tepi indikator tab memakai pegas berbeda, jadi tepi depan meregang mendahului tepi belakang. Trik yang sama untuk knob toggle.',
    '4. Drag adalah manipulasi langsung: selama kursor ditekan, nilainya dihitung dari posisi kursor. Saat dilepas, pegas membawanya kembali dari posisi terakhirnya.',
    '5. Analisis lagu dengan numpy untuk grid ketukan, mulai di downbeat. Tempatkan setiap bunyi UI berdasarkan puncak terukurnya, bukan awal filenya.',
    '6. Render dengan Playwright: 4 subframe per frame, digabung dengan ffmpeg tmix untuk motion blur di 60 fps.',
    '7. Render satu frame per ketukan sebelum render penuh. Perbaiki yang keluar dari grid, sempit, atau sulit dibaca.',
    'Jebakan: jangan beri will-change pada apa pun yang di-scale kamera, atau teksnya buram. Teks yang berganti di dalam wadah yang sedang berubah butuh waktu masuk dan keluar sendiri, atau saling menumpuk. Frame terakhir harus identik dengan frame pertama, termasuk posisi dan kecepatan kursor, atau loop-nya tersendat.',
  ].join('\n')
}

function modePart(o: MotionOptions): string {
  const partly = o.place !== 'penuh'
  return o.mode === 'dalam'
    ? [
        'CARA GABUNG: VIDEO DI DALAM BENTUK',
        `- ${o.color === 'bebas' ? 'Kanvas polos' : 'Kanvas abu-abu hangat'} memenuhi frame. Rekaman pembuat diputar di dalam bentuk saat state-nya punya ruang untuk gambar (cover music player, dynamic island yang membesar, kartu grafik, toast), terpotong rapi mengikuti radius bentuk.`,
        '- Videonya ikut berubah ukuran bersama bentuknya, tanpa pernah dipotong keluar dari bentuk itu.',
        partly ? '- Di luar rentang UI, rekamannya memenuhi frame. Masuk ke rentang: frame video menyusut jadi bentuknya; keluar: bentuknya membesar lagi jadi frame penuh, dalam satu gerak pegas tanpa potongan.' : null,
      ].filter(Boolean).join('\n')
    : [
        'CARA GABUNG: UI DI ATAS VIDEO',
        '- Rekaman pembuat memenuhi frame (diskalakan, crop tengah). Lapisan UI dirender transparan, lalu ditumpuk di atasnya.',
        '- Lihat beberapa frame videonya dulu, lalu letakkan bentuknya di bagian yang kosong: jangan menutupi wajah, produk, atau teks penting di video.',
        '- "Kamera zoom" berlaku untuk lapisan UI. Videonya boleh punch-in sangat halus di downbeat, asal wajah dan produk tidak terpotong.',
        `- Komponen tetap terbaca di atas gambar apa pun: isi solid ${o.color === 'bebas' ? 'dari paletnya' : 'hitam atau putih'}, tanpa glow atau bayangan tebal.`,
        partly ? '- Di luar rentang UI, videonya tampil bersih. Bentuknya masuk dan keluar dengan pegas, tidak muncul atau hilang tiba-tiba.' : null,
      ].filter(Boolean).join('\n')
}

/** Where the UI is in the video and how its beat grid fills that, for the maker. */
function placeLine(o: MotionOptions, s: MotionSpan): string {
  const range = `${clockText(s.from)}–${clockText(s.to)}`
  const end = `ditutup rapi tepat di ${clockText(s.to)}`
  if (o.place === 'awal') return `di awal (${range}): satu putaran ±${s.bars} bar dari detik 0, lalu video berlanjut tanpa UI`
  const where = o.place === 'penuh' ? `dari awal sampai akhir video (${range})` : `rentang ${range} video`
  if (o.fill === 'ulang') return `${where}: putaran ±${s.bars} bar diulang ±${s.rounds}× sampai rentangnya habis; sambungan antarputaran mulus, putaran terakhir ${end}`
  if (s.rounds > 1) return `${where}: satu alur panjang ${s.bars} bar (batasnya ${MOTION_MAX_BARS} bar) yang diulang ±${s.rounds}×; sambungannya mulus, ${end}`
  return `${where}: satu alur panjang ±${s.bars} bar yang menutupi seluruh rentang tanpa pengulangan; state boleh muncul lagi dengan isi lain, ${end}`
}

/** Subtitles need speech: a video without sound has none to write. */
const subtitled = (o: MotionOptions, video: MotionMedia) => video.audio && o.subtitle !== 'tanpa'

function subtitleLine(o: MotionOptions, video: MotionMedia): string {
  if (!video.audio) return 'tidak ada (videonya tanpa suara)'
  if (o.subtitle === 'tanpa') return 'tidak dipakai'
  return o.subtitle === 'keduanya' ? 'dua versi, dengan subtitle dan tanpa subtitle' : 'dengan subtitle'
}

function subtitlePart(o: MotionOptions, video: MotionMedia): string | null {
  if (!subtitled(o, video)) return null
  const plate = o.color === 'aksen'
    ? `pelat hitam dan teks putih, kata yang sedang diucapkan boleh beraksen ${o.accent}`
    : o.color === 'bebas' ? 'pelat dan teks dari paletnya, kontras tinggi' : 'pelat hitam dan teks putih'
  return [
    `SUBTITLE (${o.subtitle === 'keduanya' ? 'dua versi: dengan subtitle dan tanpa subtitle' : 'dengan subtitle'})`,
    `- Isinya ucapan di video sumber, persis seperti yang terdengar: transkrip dengan whisper large-v3-turbo (~/.venvs/whisper) atau Parakeet di kit, dengan waktu per kata. Dengar ulang bagian yang ragu, jangan menebak, dan jangan menambah kata.${o.sound === 'mati' ? ' Suara aslinya dimatikan di hasil, tapi subtitle tetap mengikuti ucapannya.' : ''}`,
    `- Gayanya ikut UI: Geist 500, potongan kalimat pendek (paling banyak 2 baris, sekitar 32 karakter per baris), ${plate}, radius kecil. Letaknya rendah, tapi di atas zona tombol TikTok dan Reels (sekitar 15% bawah frame dibiarkan kosong). Masuk dan keluar dengan pegas yang sama, tanpa glow atau bayangan tebal.`,
    '- Subtitle dan UI tidak boleh bertabrakan. Di rencana (fase 1), sisakan zona subtitle dan sebut di notes.',
    `- Subtitle dibakar di tahap gabung (ffmpeg), di atas lapisan UI.${o.subtitle === 'keduanya' ? ' Lapisan UI dirender sekali, lalu digabung dua kali: dengan subtitle dan tanpa subtitle.' : ''}`,
    '- Tidak ada ucapan di videonya? Lewati subtitle, buat satu file tanpa subtitle, dan tulis di catatan.',
  ].join('\n')
}

/** The editorial look (from the creator's example video, 9 Dec): what it is made of, for the maker. */
function editorialPart(o: MotionOptions): string {
  return [
    'ARAH: GAYA EDITORIAL (dari contoh video pembuat, wajib)',
    '- Rekaman pembuat (A) bergantian dengan adegan motion graphics penuh layar (B) yang menunjukkan apa yang sedang diucapkan, sekitar separuh durasi B. Tidak ada wajah yang lama tanpa apa-apa: setiap A punya tulisan di belakang, kartu, atau zoom.',
    '- Tulisan raksasa di BELAKANG pembicara (Anton, putih): kata kunci yang diucapkan, masuk tepat di katanya dengan hantaman singkat, sebagian tertutup kepala. Orangnya dipotong dengan matte (Robust Video Matting) supaya tulisannya ada di belakang. Hanya di bidikan depan; di bidikan samping kepala menutupinya, jadi pakai kartu.',
    '- Kartu UI kecil melayang di dada (panel gelap membulat, ikon di kotak lime, judul dan baris kedua yang berganti di katanya), dengan kursor yang mengklik dan menyeret sungguhan.',
    '- Adegan B: latar gradasi lime terang atau gelap bergrid, mockup UI (HP, bar prompt yang mengetik, panel kode, kartu), ikon dan diagram buatan sendiri, kata besar (Anton) yang menghantam masuk di katanya. Tanpa foto, logo, atau merek orang lain.',
    '- Transisi bervariasi tepat di potongan: sapuan bertepi lengkung, kartu yang membesar sementara rekaman di belakangnya blur, geser cepat; semuanya dengan motion blur (4 subframe). Potong di pergantian sudut kamera sumber kalau ada.',
    '- Zoom rekaman: punch-in 1,08–1,12× di kata yang ditekankan dan pertanyaan, push-in pelan di kalimat penting, kembali saat topik berganti. Titik zoom di antara mata dan dagu, kepala tidak terpotong.',
    '- Bunyi: whoosh di setiap potongan, dentum pelan untuk kata besar, klik dan ketikan untuk kursor, semuanya jauh di bawah suara.',
    `- Warna: ${colorRule(o)}. Dasar adegan: lime #DFFF3F dan panel gelap #1D1E22, kecuali pembuat memberi palet.`,
  ].join('\n')
}

/** The podcast look (from the creator's second example video, 9 Dec): what it is made of, for the maker. */
function podcastPart(o: MotionOptions): string {
  return [
    'ARAH: GAYA PODCAST (dari contoh video podcast pembuat, wajib)',
    '- Rekaman pembuat tetap jadi pusat. Di bagian penting videonya mengecil ke jendela membulat berbingkai putih di atas kertas krem bervignet (segmen P, scene "pip"), dengan stiker potongan (ilustrasi di lingkaran lime) yang meletup di atasnya dan chip lime di bawahnya.',
    '- Di bagian bicara biasa (A): halo stiker besar di BELAKANG kepala (matte orang), chip lime pendek di atas kepala ("Langkah 1", kata kuncinya), stiker kecil di samping dada; tidak menutupi wajah.',
    '- Sesekali adegan judul penuh layar di kertas krem (scene "title", bg cream) dengan kata besar Anton zaitun di katanya.',
    '- Transisi: jendela yang membuka dan menutup dengan zoom-blur, pop. Zoom rekaman: punch-in di kata yang ditekankan.',
    '- Bunyi: pop untuk stiker dan chip, whoosh di transisi, dentum untuk kata besar; efek visual yang dipilih (lihat "Efek visual") mengikuti bunyi dan potongannya.',
    `- Warna: ${colorRule(o)}. Dasar: krem #ECE7C9, lime #DFFF3F, zaitun #27310A, emas untuk caption, kecuali pembuat memberi palet.`,
  ].join('\n')
}

function editorialSubtitlePart(o: MotionOptions, video: MotionMedia): string | null {
  if (!subtitled(o, video)) return null
  const podcast = o.style === 'podcast'
  return [
    `SUBTITLE (${o.subtitle === 'keduanya' ? 'dua versi: dengan subtitle dan tanpa subtitle' : 'dengan subtitle'}), seperti contoh`,
    '- Isinya ucapan di video sumber, persis seperti yang terdengar (whisper large-v3-turbo, waktu per kata, dengar ulang yang ragu; nama ditulis dengan ejaannya: subtitles.spell di edit.json).',
    podcast
      ? '- Caption kinetik: satu kata kunci per potongan (subtitles.key, atau kata terpanjang) sebagai kata besar Playfair Display italic berwarna emas metalik yang tumbuh saat diucapkan; kata lain kecil, tebal, putih di atas dan di bawahnya. Potongan 1–3 kata, di dada; tetap tampil di atas jendela video, hilang hanya di adegan judul penuh layar.'
      : '- Poppins putih tanpa pelat, bayangan lembut, potongan 2–4 kata yang muncul utuh, di bawah dagu. Kata kunci lebih besar dan tebal, tumbuh saat diucapkan.',
    podcast ? null : '- Hanya di bagian rekaman (A), seperti contoh: adegan B membawa kata besarnya sendiri. File .srt tetap berisi semua ucapan.',
    o.subtitle === 'keduanya' ? '- Lapisan subtitle dirender terpisah, lalu digabung dua kali: dengan dan tanpa subtitle.' : null,
  ].filter(Boolean).join('\n')
}

/**
 * The full prompt of one pass: the request (video, song, choices), the skill's rules, how the UI meets the video, and
 * what this pass does. Pass 1 ("rencana") writes the state list on the beat grid and stops; pass 2 ("render") is sent
 * after the creator approved it (or with the changes they asked for in `change`).
 */
export function motionPrompt(i: MotionPromptInput, fase: MotionFase, change = ''): string {
  const o = i.options
  const size = motionSize(o.aspect, i.video.media)
  const hasil = wslPath(i.hasilDir)
  const dir = `${hasil}/${i.id}`
  const v = i.video.media
  const song = i.song
  const span = motionSpan(o, v)
  const subs = subtitled(o, v)
  const both = subs && o.subtitle === 'keduanya'
  // editorial and podcast are both made with the video-motion skill (a plan of segments); "ui" is the beat-grid skill
  const editorial = isSkillStyle(o.style)
  const podcast = o.style === 'podcast'
  const head = [
    `VIDEO MOTION: ${i.id} "${i.title}"`,
    i.postId ? `- Dari: Studio Post ${i.pageName}, post ${i.postId} (menu Video → Video motion)` : `- Dari: Studio Post ${i.pageName} (menu Video → Video motion baru, tanpa post)`,
    i.headline ? `- Judul post: ${i.headline}` : null,
    `- Gaya: ${podcast ? 'podcast, seperti contoh video podcast pembuat' : editorial ? 'editorial, seperti contoh video pembuat' : 'UI motion (skill)'}`,
    `- Fase: ${fase === 'rencana' ? (editorial ? '1 dari 2, rencana suntingan (belum dirender)' : '1 dari 2, rencana ketukan (belum ada kode)') : '2 dari 2, kode dan render (rencana sudah disetujui)'}`,
    `- Video sumber: ${wslPath(i.video.path)} (${v.name}, ${clockText(v.seconds)}, ${v.width}×${v.height}${v.audio ? ', ada suara' : ', tanpa suara'})`,
    song ? `- Lagu: ${wslPath(song.path)} (${song.media.name}, ${clockText(song.media.seconds)}); bebas royalti, dari pembuat` : '- Lagu: tidak ada. Pakai grid tetap 120 BPM dan tanpa musik; bunyi UI tetap ada.',
    v.audio ? `- Suara asli video: ${MOTION_SOUNDS.find(s => s.id === o.sound)?.text ?? 'pelan di bawah lagu'}` : null,
    `- Hasil: ${size.w}×${size.h}, 60 fps${both ? ', dua file (dengan dan tanpa subtitle)' : ''}`,
    editorial ? null : `- Cara gabung: ${MOTION_MODES.find(m => m.id === o.mode)?.label ?? 'UI di atas video'}`,
    editorial ? `- Rentang: ${clockText(span.from)}–${clockText(span.to)} video` : `- Penempatan: ${placeLine(o, span)}`,
    editorial ? null : `- State UI (${o.states.length}, urutan ini): ${o.states.map(stateLabel).join(' → ')}`,
    `- Warna: ${colorText(o)}`,
    `- Subtitle: ${subtitleLine(o, v)}`,
    `- Efek visual: ${effectsText(o.effects)}`,
    `- Color grading: ${o.grade === 'pakai' ? 'pakai, grade sinematik pada rekaman saja (sorotan hangat, bayangan teal, kontras filmik, kulit tetap natural); ilustrasi dan teks tidak ikut di-grade' : 'tanpa, warna rekaman tetap seperti aslinya (jangan di-grade)'}`,
  ].filter(Boolean)
  const textsPart = o.texts
    ? `TEKS DI UI (dari pembuat, pakai apa adanya)\n${indent(o.texts)}`
    : editorial
      ? 'TEKS DI LAYAR\n- Kata besar, kartu, dan adegan memakai kata dari ucapan pembuat, dalam bahasa Indonesia, tanpa klaim, angka, atau merek tambahan.'
      : 'TEKS DI UI\n- Pembuat tidak menulis teks: pakai kata UI yang umum dan pendek (Mulai, Memuat, Selesai, Volume, Cari…), dalam bahasa Indonesia.'
  const R = 'skills/video-motion/engine/tools/run.sh'
  const proj = `renders/motion-${i.id.toLowerCase()}`
  const work = editorial
    ? [
        `CARA MEMBUAT: skill video-motion di ~/animation-skills (WSL). Baca skills/video-motion/SKILL.md saja (kosakata edit.json dan perintahnya); jangan membuka engine-nya kecuali butuh adegan baru.`,
        `- Proyek: ${proj}. Mulai: bash ${R} new ${proj} ${wslPath(i.video.path)} ${podcast ? 'podcast' : 'editorial'}`,
        `- Di edit.json isi juga "id": "${i.id}", "hasil": "${dir}", "title", "name": "${i.id}-<slug>", "outputs": "${subs ? (both ? 'keduanya' : 'pakai') : 'tanpa'}", "grade": ${o.grade === 'pakai' ? '{"strength": 0.6}' : 'null'}, "vfx": ${effectsVfx(o.effects)}${span.from > 0 || span.to < v.seconds ? `, dan potong ke rentangnya (dur ${span.to.toFixed(1)}; segmen sebelum ${clockText(span.from)} tanpa adegan)` : ''}.`,
        `- Contoh lengkap: skills/video-motion/examples/${podcast ? 'podcast-demo.json' : 'm01.json'}${podcast ? '' : ' (M01, "Ancaman AI Terhadap Enkripsi")'}.`,
      ].join('\n')
    : `Folder kerja: renders/motion-${i.id.toLowerCase()} di ~/animation-skills (WSL). Salin kerangka renders/motion-ui (resep: docs/RESEP-MOTION-UI.md, gaya UI motion: engine.js, ui.html dengan seek(t), render.mjs, beat.py untuk ketukan lagu).`
  const status = (step: string, rest: string) => `python3 skills/reels-loop/engine/tools/status.py ${hasil} ${i.id} ${rest.replace('%s', step)}`
  const progress = [
    'PROGRES (supaya Ruang Produksi dan Studio Post menampilkannya)',
    'Catat setiap langkah dengan status.py, dari ~/animation-skills di WSL:',
    `  ${status('naskah', `start %s --title "${i.title.replace(/"/g, "'")}"`)}`,
    `  ${status('naskah', 'end %s 0 --result "<ringkasan>"')}`,
    'Langkah pertama menandai permintaan ini "diterima"; "end salin 0" menandainya "selesai". status.py ... event "<teks>" --step <langkah> mencatat apa yang sedang dikerjakan.',
  ].join('\n')

  const pass1E = [
    'FASE 1: RENCANA SUNTINGAN (sekarang). Jangan merender dulu.',
    '1. status.py start naskah.',
    `2. bash ${R} new …, lalu bash ${R} listen ${proj}: kata dan waktunya. Lihat beberapa frame (ffmpeg) untuk pergantian sudut kamera, letak wajah, ruang kosong.`,
    podcast
      ? `3. Tulis edit.json dari ${clockText(span.from)} sampai ${clockText(span.to)}: A (rekaman + halo, chip, stiker) dan P (jendela "pip" di kertas krem dengan stiker) bergantian mengikuti isi ucapan, sekitar sepertiga P, tiap segmen 2–8 detik, ditambah satu atau dua adegan "title" krem untuk kalimat kunci. Waktu pakai jangkar "@kata". Setiap segmen punya "name" dan "what".${song ? ' Lagu: "mix": {"music": "<path>"}.' : ''}`
      : `3. Tulis edit.json dari ${clockText(span.from)} sampai ${clockText(span.to)}: A (rekaman + tulisan di belakang atau kartu) dan B (adegan ilustrasi penuh layar dari pustaka scene) bergantian mengikuti isi ucapan, sekitar separuh B, tiap segmen 2–10 detik, potongan di pergantian sudut sumber kalau ada. Waktu pakai jangkar "@kata". Setiap segmen punya "name" dan "what".${song ? ' Lagu: "mix": {"music": "<path>"}.' : ''}`,
    `4. bash ${R} build ${proj} (harus tanpa ERRORS), lalu salin ${proj}/out/rencana.json ke ${dir}/data/rencana.json. Boleh tambah "notes" untuk pembuat lewat "plan": {"notes": […]} di edit.json.`,
    '5. status.py end naskah 0 --result "<jumlah segmen, ringkasan>", lalu status.py event "Rencana siap disetujui" --step naskah.',
    '6. Berhenti di sini. Studio menampilkan daftar segmennya; pembuat menyetujui atau meminta perubahan, lalu permintaan ini masuk antrean lagi dengan fase berikutnya.',
  ].join('\n')

  const pass2E = [
    `FASE 2: BANGUN DAN RENDER (sekarang). Rencana yang disetujui: ${dir}/data/rencana.json; edit-nya ${proj}/edit.json.`,
    change ? `Perubahan yang diminta pembuat saat menyetujui (ubah edit.json):\n${indent(change)}` : null,
    `1. status.py start cek. bash ${R} stills ${proj} <12–20 detik, 2–3 per adegan>: satu lembar look/stills.jpg dan gambar cek ke ${dir}/data/pratinjau/ketukan-NN.jpg. Perbaiki edit.json sampai tidak ada yang menutupi wajah, bertabrakan, terlalu kecil, atau sulit dibaca. end cek 0.`,
    `2. status.py start render. bash ${R} all ${proj} (matte, lapisan, suara −14 LUFS dengan efek bunyi dan ducking, gabung dengan efek visual${o.grade === 'pakai' ? ' dan grade' : ', tanpa grade'}${both ? ', dua file: dengan dan tanpa subtitle' : ''}). Lama: kira-kira 30 detik kerja per detik video. end render 0 (start/end suara di dalamnya boleh dicatat sebagai event).`,
    `3. status.py start sampul. bash ${R} cover ${proj} <detik> "<judul pendek>" <kata yang diberi warna>. end sampul 0.`,
    `4. status.py start catatan: tulis ${proj}/out/catatan-${i.id}.md (pilihan yang diambil, angka QA terukur, yang belum dicek) dan captions-${i.id}.md; out/publish-extra.json (intro, story, cover, caption, choices, unknown) untuk website. end catatan 0.`,
    `5. status.py start salin. bash ${R} publish ${proj} (salin ke ${dir}/ dan tulis data/video.json, qa.json). end salin 0.`,
  ].filter(Boolean).join('\n')

  const pass1 = [
    'FASE 1: RENCANA (sekarang). Jangan menulis kode animasi dulu.',
    '1. status.py start naskah.',
    `2. Ukur lagunya dengan numpy: tempo, grid ketukan, dan downbeat pertama. Urutannya mulai di downbeat.${song ? '' : ' (Tanpa lagu: grid tetap 120 BPM.)'}`,
    `3. Susun daftar state di grid ketukan untuk satu putaran: ±${span.bars} bar × 4 ketukan (dihitung dari 120 BPM; sesuaikan dengan tempo terukur supaya ${span.rounds > 1 ? `${span.rounds} putaran` : 'putarannya'} pas di ${clockText(span.from)}–${clockText(span.to)} video). Sesuatu terjadi di setiap ketukan, hanya state yang dipilih, dengan urutan di atas${span.bars > MOTION_ROUND_BARS ? '; rangkaiannya boleh berulang di dalam putaran dengan isi lain (teks, nilai, arah)' : ''}. Ketukan terakhir kembali ke keadaan ketukan pertama.`,
    `4. Tulis ${dir}/data/rencana.json (UTF-8):`,
    indent('{"bpm": 120.0, "beat": 0.5, "downbeat": <detik di lagu>, "bars": <bar satu putaran>, "length": <detik satu putaran>,'),
    indent(' "at": <detik mulai di video>, "until": <detik selesai di video>, "rounds": <berapa kali putarannya diputar>,'),
    indent(' "beats": [{"n": 1, "bar": 1, "t": 0.0, "state": "tombol", "what": "kursor masuk, tombol diam"}, … satu baris per ketukan satu putaran],'),
    indent(' "notes": ["catatan singkat untuk pembuat"]}'),
    indent('t = detik dari awal putaran; state = id state (tombol, loader, centang, island, player, progress, volume, toggle, tab, grafik, cmdk, toast); what = yang terjadi di ketukan itu, singkat, bahasa Indonesia.'),
    '5. status.py end naskah 0 --result "<BPM, panjang, ringkasan>", lalu status.py event "Rencana siap disetujui" --step naskah.',
    '6. Berhenti di sini. Studio menampilkan rencananya; pembuat menyetujuinya atau meminta perubahan, lalu permintaan ini masuk antrean lagi dengan fase berikutnya.',
  ].join('\n')

  const pass2 = [
    `FASE 2: KODE DAN RENDER (sekarang). Rencana yang disetujui: ${dir}/data/rencana.json.`,
    change ? `Perubahan yang diminta pembuat saat menyetujui:\n${indent(change)}` : null,
    `1. status.py start cek. Tulis HTML-nya (aturan CARA MEMBUAT), render satu frame per ketukan ke ${dir}/data/pratinjau/ketukan-01.jpg, ketukan-02.jpg, … (urut n, lebar sekitar 540 px), perbaiki semua yang keluar grid, sempit, atau sulit dibaca, lalu end cek 0.`,
    `2. status.py start suara. ${song ? 'Lagu dari pembuat (kalau lebih pendek dari rentangnya, sambung di batas bar supaya tidak putus) + ' : ''}bunyi UI yang disintesis sendiri (sfx.py), masing-masing di puncak terukurnya, + suara asli video sesuai pilihan; loudnorm ke −14 LUFS.${subs ? ` Lalu transkrip ucapan video sumber dengan waktu per kata (lihat SUBTITLE) ke ${i.id}-<slug>.srt.` : ''} end suara 0.`,
    `3. status.py start render. Render penuh 60 fps (4 subframe per frame + tmix), gabungkan dengan video sumber sesuai cara gabung dan penempatan${both ? ', dua kali: dengan subtitle dan tanpa subtitle' : subs ? ', dengan subtitle' : ''}.${subs ? ' Cek beberapa frame hasil gabung: subtitle terbaca dan tidak menabrak UI.' : ''} Selama render, jalankan di latar: ~/.venvs/whisper/bin/python skills/reels-loop/engine/tools/frames_progress.py ${hasil} ${i.id} <folder frame> <jumlah frame>. end render 0.`,
    '4. status.py start sampul: still dari hasil + judul pendek. end sampul 0.',
    `5. status.py start catatan: tulis catatan-${i.id}.md (pilihan yang diambil, angka QA terukur, yang belum dicek). end catatan 0.`,
    `6. status.py start salin: salin hasilnya ke ${dir}/, lalu end salin 0.`,
  ].filter(Boolean).join('\n')

  const rules = [
    'WAJIB',
    editorial
      ? '1. Suara pembuat tetap utuh: jangan memotong, mempercepat, atau mengganti ucapannya. Gambarnya bergantian dengan adegan ilustrasi sesuai rencana yang disetujui; rekamannya sendiri tidak diubah selain zoom, blur transisi, dan crop.'
      : '1. Video pembuat tetap utuh: jangan memotong, mempercepat, atau mengganti isinya, selain crop ke ukuran hasil. Suaranya mengikuti pilihan di atas.',
    '2. Musik hanya dari lagu pembuat. Bunyi UI disintesis sendiri, tanpa klip atau musik orang lain.',
    editorial
      ? `3. Teks di layar dari ucapan pembuat dan "Teks di UI": tanpa klaim, angka, harga, atau merek tambahan. Nama yang diucapkan boleh ditulis sebagai teks biasa, tanpa logo. Diagram tanpa angka kecuali diucapkan.${subs ? ' Subtitle hanya berisi yang diucapkan.' : ''}`
      : `3. Teks di UI hanya dari "Teks di UI" dan kata UI yang umum. Jangan menambah klaim, angka, harga, atau nama merek. Grafik tanpa angka kecuali pembuat memberinya.${subs ? ' Subtitle hanya berisi yang diucapkan di video.' : ''}`,
    '4. Tanpa logo, watermark, atau nama halaman lain.',
    '5. Jangan bertanya: ambil pilihan paling masuk akal dan tulis di catatan. Jangan memosting dan jangan commit.',
  ].join('\n')

  const result = [
    `HASIL di hasil-render/${i.id}/ (${dir}/):`,
    `- ${i.id}-<slug>.mp4, ${size.w}×${size.h}, 60 fps${subs ? ', dengan subtitle' : ''}`,
    both ? `- ${i.id}-<slug>.tanpa-subtitle.mp4: sama persis, tanpa subtitle` : null,
    subs ? `- ${i.id}-<slug>.srt: subtitlenya` : null,
    `- ${i.id}-<slug>.cover.jpg, ${i.id}-<slug>.sheet.jpg (satu frame per ketukan)`,
    `- catatan-${i.id}.md, dan data/ (status.json, rencana.json, video.json, qa.json, pratinjau/ketukan-NN.jpg)`,
  ].filter(Boolean).join('\n')

  return [
    head.join('\n'),
    textsPart,
    o.note ? `CATATAN DARI PEMBUAT\n${o.note}` : null,
    ...(editorial ? [podcast ? podcastPart(o) : editorialPart(o), editorialSubtitlePart(o, v)] : [skillPart(o, size, span), modePart(o), subtitlePart(o, v)]),
    work,
    progress,
    fase === 'rencana' ? (change ? `PERUBAHAN YANG DIMINTA PADA RENCANA SEBELUMNYA (${dir}/data/rencana.json)\n${indent(change)}` : null) : null,
    fase === 'rencana' ? (editorial ? pass1E : pass1) : (editorial ? pass2E : pass2),
    rules,
    fase === 'render' ? result : null,
  ].filter(Boolean).join('\n\n')
}

// ---------------------------------------------------------------- the plan Claude Code sends back (data/rencana.json)

export interface MotionPlanBeat {
  n: number
  bar: number
  t: number // seconds from the start of the sequence
  state: string
  label: string // the state's name in the studio's words
  what: string
}

/** One segment of an editorial plan: the creator on screen (A) or a full-screen illustrated scene (B). */
export interface MotionPlanSegment {
  from: number
  to: number
  kind: 'A' | 'B'
  name: string
  what: string
  behind: string // the giant words behind the creator (A)
  card: string // the small card over the chest (A)
  transition: string // how the segment comes in
}

export interface MotionPlan {
  segments: MotionPlanSegment[] // the editorial look's edit (empty for the UI motion look)
  bpm: number
  beat: number // seconds per beat
  downbeat: number // where the sequence starts in the song
  bars: number // of one round
  length: number // seconds of one round
  at: number // where the UI comes in, in the video
  until: number // where it has gone
  rounds: number // how many times the round plays (the last one may be cut short)
  beats: MotionPlanBeat[] // one round
  notes: string[]
}

const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d)

/** The plan as Claude Code wrote it, or null when it is not one (missing, or half-written right now). */
export function normalizePlan(raw: unknown): MotionPlan | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const list = Array.isArray(r.beats) ? r.beats : []
  const bpm = num(r.bpm, 120)
  const beat = num(r.beat, bpm > 0 ? 60 / bpm : 0.5)
  const beats: MotionPlanBeat[] = []
  for (const [k, b] of list.slice(0, MOTION_MAX_BARS * 4).entries()) {
    if (!b || typeof b !== 'object') continue
    const x = b as Record<string, unknown>
    const state = typeof x.state === 'string' ? x.state.trim().slice(0, 24) : ''
    const n = Math.round(num(x.n, k + 1))
    beats.push({
      n,
      bar: Math.round(num(x.bar, Math.floor((n - 1) / 4) + 1)),
      t: Math.round(num(x.t, (n - 1) * beat) * 100) / 100,
      state,
      label: MOTION_STATES.find(s => s.id === state)?.label ?? state,
      what: typeof x.what === 'string' ? x.what.trim().slice(0, 200) : '',
    })
  }
  const str2 = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
  const segments: MotionPlanSegment[] = (Array.isArray(r.segments) ? r.segments : []).slice(0, 80).flatMap((x) => {
    if (!x || typeof x !== 'object') return []
    const g = x as Record<string, unknown>
    const from = num(g.from, NaN), to = num(g.to, NaN)
    if (!(to > from)) return []
    return [{ from: Math.round(from * 100) / 100, to: Math.round(to * 100) / 100, kind: g.kind === 'B' ? 'B' as const : 'A' as const,
      name: str2(g.name, 40), what: str2(g.what, 240), behind: str2(g.behind, 120), card: str2(g.card, 120), transition: str2(g.transition, 60) }]
  })
  if (!beats.length && !segments.length) return null
  const length = Math.round(num(r.length, beats.length * beat || (segments.length ? segments[segments.length - 1]!.to - segments[0]!.from : 0)) * 100) / 100
  const at = Math.round(num(r.at) * 100) / 100
  const rounds = Math.max(1, Math.round(num(r.rounds, 1)))
  return {
    segments,
    bpm: Math.round(bpm * 10) / 10,
    beat: Math.round(beat * 1000) / 1000,
    downbeat: Math.round(num(r.downbeat) * 100) / 100,
    bars: Math.round(num(r.bars, Math.ceil(beats.length / 4))),
    length,
    at,
    until: Math.round(num(r.until, at + length * rounds) * 100) / 100,
    rounds,
    beats,
    notes: (Array.isArray(r.notes) ? r.notes : []).filter((s): s is string => typeof s === 'string' && !!s.trim()).map(s => s.trim().slice(0, 300)).slice(0, 8),
  }
}

// ---------------------------------------------------------------- what the studio shows of a production

export type MotionStage = 'antre' | 'rencana' | 'setuju' | 'dikerjakan' | 'siap' | 'gagal' | 'hilang'

export const MOTION_STAGE_TEXT: Record<MotionStage, string> = {
  antre: 'Menunggu Claude Code',
  rencana: 'Menyusun rencana ketukan',
  setuju: 'Rencana siap, cek dulu',
  dikerjakan: 'Sedang dibuat',
  siap: 'Siap unggah',
  gagal: 'Ada langkah gagal',
  hilang: 'Tidak ada di antrean',
}

/** The steps status.py records for a motion video, in order (the names Ruang Produksi's board knows). */
export const MOTION_STEPS: Array<{ key: string; label: string }> = [
  { key: 'naskah', label: 'Rencana' },
  { key: 'cek', label: 'Cek per ketukan' },
  { key: 'suara', label: 'Suara' },
  { key: 'render', label: 'Render' },
  { key: 'sampul', label: 'Sampul' },
  { key: 'catatan', label: 'Catatan' },
  { key: 'salin', label: 'Salin' },
]

export type MotionQueueState = 'menunggu' | 'diterima' | 'selesai' | 'gagal'

/**
 * Where a motion video is, from its queue request (with its pass), the pipeline's steps, whether a plan newer than
 * the creator's last change is there, and whether the video is.
 */
export function motionStage(
  queue: { state: MotionQueueState; fase: MotionFase } | null,
  steps: Array<{ key: string; state: string }>,
  hasPlan: boolean,
  hasVideo: boolean,
): MotionStage {
  if (steps.some(s => s.state === 'failed') || queue?.state === 'gagal') return 'gagal'
  if (queue?.state === 'selesai' || (hasVideo && steps.find(s => s.key === 'salin')?.state === 'done')) return 'siap'
  if (!queue) return hasVideo ? 'siap' : 'hilang'
  if (queue.state === 'menunggu') return 'antre'
  if (queue.fase === 'rencana') return hasPlan ? 'setuju' : 'rencana'
  return 'dikerjakan'
}

/** Where a motion video is opened: its post's Video motion tab, or the page of the ones without a post. */
export const motionPage = (postId: string) => (postId === SOLO_ID ? '/video/motion' : `/video/${postId}?tab=motion`)

/** One motion video as the studio keeps it (data/motion.json). */
export interface MotionRecord {
  id: string
  postId: string
  title: string
  headline: string // the post's headline, plain (empty without a post)
  pageName: string
  createdAt: string
  options: MotionOptions
  prompt: string // the newest pass sent
  video: MotionMedia // in data/motion/<ID>/
  song: MotionMedia | null
  fase: MotionFase
  change: string // the change the creator asked for last (to the plan, or with the approval)
  revisedAt: string | null // a plan older than this is the one they asked to change
  approvedAt: string | null
}

export interface MotionView extends MotionRecord {
  stage: MotionStage
  queue: { state: MotionQueueState; fase: MotionFase; acceptedAt: string | null; finishedAt: string | null } | null
  steps: Array<{ key: string; label: string; state: AnimStepState; seconds: number | null; result: string | null }>
  current: string | null
  progress: AnimProgress | null
  log: AnimLogLine[] // newest first
  plan: MotionPlan | null // only one newer than the last change asked for
  frames: number[] // beats with a checked picture (data/pratinjau/ketukan-NN.jpg)
  files: AnimFile[]
  duration: number | null
  updated: string | null
  folder: string
}

/** GET /api/motion */
export interface MotionList {
  items: MotionView[]
  hasil: { dir: string; ok: boolean }
  ruang: { url: string; up: boolean }
  draft: { video: MotionMedia | null; lagu: MotionMedia | null } // waiting in the form (with ?post)
  tools: { ffmpeg: boolean }
}

/** The next free motion id: neither a hasil-render folder nor a queued request uses it. */
export function nextMotionId(used: Iterable<string>): string {
  const nums = new Set<number>()
  for (const u of used) {
    const m = /^M(\d{2,3})(?:\.json)?$/.exec(u)
    if (m) nums.add(Number(m[1]))
  }
  let n = 1
  while (nums.has(n)) n++
  return `M${String(n).padStart(2, '0')}`
}
