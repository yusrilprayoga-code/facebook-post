// A post (or a sky event) as two TikTok videos, stored together in data/video/<id>.json:
//
// 1. The fact video ("video fakta"): paper-collage scenes the studio draws from the post. It never carries the
//    yellow cart: TikTok Shop Indonesia bans cart content that is not filmed live or that comes from other users
//    or platforms, and it counts still or animated content without a person talking as low quality.
// 2. The cart video ("video keranjang"): the creator's own footage of the real product, filmed from a script the
//    studio writes (naskah rekam), with the studio's fact cards laid over it.

/** What a fact-video scene shows. */
export type SceneKind = 'judul' | 'fakta' | 'angka' | 'zoom' | 'tanggal' | 'daftar' | 'tutup'

export interface VideoScene {
  kind: SceneKind
  text: string // on screen; *word* = marker highlight; "daftar": one item per line
  big: string // "angka": the big number ("48 tahun"); "tanggal": the date ("13–14 DES"); empty for the others
  vo: string // what the creator says over this scene (recorded in TikTok; not in the video)
  seconds: number // 0 = automatic, from the length of text and vo
}

/** How the cart video is filmed. */
export type ShootFormat = 'demo' | 'coba' | 'jawab' | 'review' | 'momen'

/** A product that fits the content, to look for in TikTok Shop's affiliate marketplace. */
export interface ProductIdea {
  product: string // a kind of product, not a brand ("Teropong binokular")
  keywords: string[] // what to type in TikTok Shop search
  bridge: string // the line that leads from the fact to the product
  why: string // why it fits this video
  audience: string // who usually buys it
  caution: string // what not to claim about it
  format?: ShootFormat // how to film it (missing = guessed from the product)
  fromShelf?: string // a product from the creator's own shelf (Afiliasi menu): kept when the fact video is rewritten
}

/** One shot of the filming script. */
export interface Shot {
  title: string // "Hook", "Kenalan sama alatnya"...
  seconds: number // suggested length
  see: string // what to film
  say: string // what to say, in the creator's own voice; "(isi sendiri: …)" marks their own opinion
  text: string // short text on screen ('' = none); becomes a card over the footage
}

export interface ShootPlan {
  format: ShootFormat
  mode: 'offline' | 'ai'
  product: string // the product this script was written for
  keyword: string // what buyers type in TikTok search: said first, shown first, leads the caption ('' = none)
  question: string // "jawab": the viewer's question being answered
  shots: Shot[]
  caption: string // TikTok caption of the cart video (hashtags are the plan's)
  createdAt: string // '' = not written yet
}

/** A piece of the creator's own footage, kept in data/clips/<videoId>/<id>.<ext>. */
export interface Clip {
  id: string
  ext: string // mp4, mov, m4v, webm, mkv
  name: string // the original file name
  seconds: number
  width: number // as shown, rotation applied
  height: number
  audio: boolean
  hdr: boolean // HLG / PQ footage from a phone: tone-mapped to SDR when rendered
  bytes: number
  keep?: Array<[number, number]> // the parts with speech, clip-local seconds (silences cut); missing = all of it
  words?: Caption[] // what is said, clip-local seconds, in short subtitle pieces (from the transcript)
}

/** A subtitle piece: a few words and when they are said. */
export interface Caption {
  start: number
  end: number
  text: string
}

/** The cart video's automatic edit. */
export interface CartAuto {
  trim: boolean // cut silences and the empty start and end of each clip
  loud: boolean // even loudness (about -14 LUFS, like most TikTok videos)
  subs: boolean // subtitles from what is said
}

export type CardPlace = 'atas' | 'bawah'

/** A paper fact card over the footage. */
export interface OverlayCard {
  text: string // *word* = marker highlight
  start: number // seconds from the start of the cart video
  seconds: number
  place: CardPlace // top or bottom band: keep the product clear
}

export interface VideoRender {
  file: string // relative to output/, e.g. tiktok/2026-12-05/biawak-pohon-114512.mp4
  script: string // the .txt next to it
  createdAt: string
  seconds: number
  frames: number
  bytes: number
}

/** A piece of one clip on the timeline (timeline.ts): its own seconds from–to, played at a speed and volume. */
export interface Segment {
  id: string
  clip: string // clip id
  from: number
  to: number
  speed: number // 0.25..4
  volume: number // 0..2 (1 = as recorded)
  flip?: boolean // mirrored left to right
}

/** The timeline once edited by hand (split, trimmed, moved, sped up…); missing = follows the clips. */
export interface CartEdit {
  segments: Segment[]
}

/** Music under the creator's voice: a file of their own (from TikTok's commercial library for cart videos). */
export interface CartMusic {
  id: string // file data/clips/<video id>/<id>.<ext>
  ext: string // mp3, m4a, aac, wav, ogg
  name: string
  seconds: number
  volume: number // 0..1.5, under the voice
}

/** The timeline's lanes switched off as a whole (the header buttons): the clips' sound, the music, the cards. */
export interface CartTracks {
  videoMuted: boolean
  musicMuted: boolean
  textHidden: boolean
}

export interface CartVideo {
  clips: Clip[] // in order
  cards: OverlayCard[]
  renders: VideoRender[] // newest first
  auto: CartAuto
  edit?: CartEdit | null
  music?: CartMusic | null
  tracks?: CartTracks
  marks?: number[] // markers on the timeline, seconds of the video
}

export interface VideoStyle {
  palette: VideoPalette
  photo: PhotoLook // natural colour print, or a halftone newspaper print
  sfx: boolean // paper sounds on the cuts and slaps
  handle: string // the TikTok account shown on the last scene
  credit: string // photo credit on the first scene ('' = none)
}

export type VideoPalette = 'kertas' | 'biru' | 'malam'
export type PhotoLook = 'warna' | 'cetak'

export interface VideoDoc {
  postId: string // a post id, or a sky event (momen-…)
  createdAt: string
  updatedAt: string
  mode: 'offline' | 'ai'
  topic: string // what the video is about, in a few words
  topicId: string // offline topic pack used for product ideas ('' when the AI wrote them)
  sensitive: boolean // disaster, war, death...: no product at all
  tag: string // small stamp on the first scene (FAKTA UNIK, HEWAN...)
  scenes: VideoScene[] // the fact video
  ideas: ProductIdea[]
  chosen: number // the product of the cart video; -1 = none
  product: { name: string } // the exact product as it is called in the cart video
  caption: string // TikTok caption of the fact video
  hashtags: string[]
  style: VideoStyle
  notes: string[]
  renders: VideoRender[] // fact videos, newest first
  shoot: ShootPlan
  cart: CartVideo
}

export const SCENE_KINDS: Array<{ id: SceneKind; label: string; hint: string }> = [
  { id: 'judul', label: 'Judul', hint: 'pembuka: foto besar + judul di sobekan kertas' },
  { id: 'fakta', label: 'Fakta', hint: 'foto lebih dekat + catatan fakta' },
  { id: 'angka', label: 'Angka', hint: 'angka besar di kertas, misalnya "48 tahun"' },
  { id: 'zoom', label: 'Zoom', hint: 'zoom ke detail foto + lingkaran spidol' },
  { id: 'tanggal', label: 'Tanggal', hint: 'tanggal besar di sobekan kalender, misalnya "13–14 DES"' },
  { id: 'daftar', label: 'Daftar', hint: 'daftar centang, satu baris satu hal' },
  { id: 'tutup', label: 'Penutup', hint: 'pertanyaan untuk komentar + nama akun' },
]

export const SHOOT_FORMATS: Array<{ id: ShootFormat; label: string; hint: string }> = [
  { id: 'demo', label: 'Buktikan sendiri', hint: 'pakai produknya untuk melihat faktanya langsung' },
  { id: 'coba', label: 'Coba di rumah', hint: 'eksperimen atau kit: prosesnya, lalu hasilnya' },
  { id: 'jawab', label: 'Jawab pertanyaan', hint: 'balas komentar penonton sambil memakai produknya' },
  { id: 'review', label: 'Hasil asli di kamarku', hint: 'review jujur: yang bagus dan yang kurang' },
  { id: 'momen', label: 'Momen fenomena', hint: 'persiapan nonton fenomena alam' },
]

export const PALETTES: Array<{ id: VideoPalette; label: string; swatch: [string, string, string] }> = [
  { id: 'kertas', label: 'Kertas krem', swatch: ['#E8DDC6', '#7F9CB0', '#F2C230'] },
  { id: 'biru', label: 'Biru debu', swatch: ['#91A9BA', '#F5EFE2', '#F4C531'] },
  { id: 'malam', label: 'Malam', swatch: ['#1E232B', '#EFE6D3', '#F2C230'] },
]
