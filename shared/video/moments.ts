// Sky events as ready-made videos ("momen fenomena"): no post and no photo of someone else. The picture is a
// night sky the studio draws itself (videoRender.ts skyPicture), so the fact video is wholly the page's own.
// A moment is shown in the Video menu until its date has passed.
import { tiktokHashtags } from './plan'
import type { PlanFields } from './plan'
import type { Brand, PostDoc } from '../types'
import type { ProductIdea, VideoScene } from './types'

export interface SkyArt {
  seed: number
  meteors: number // streaks in the picture
  radiant: { x: number; y: number } // where the streaks come from, 0..1 of the picture (may lie outside)
}

export interface MomentPreset {
  id: string // momen-…: also the file name in data/video/
  title: string
  when: string // for people: "13–14 Desember 2026"
  until: string // YYYY-MM-DD: the last day it is offered
  summary: string // one line for the list
  headline: string // *word* = highlight
  label: string // the stamp on the first scene
  facts: string // what the AI writer may use, nothing else
  scenes: VideoScene[]
  caption: string
  hashtags: string[]
  ideas: ProductIdea[] // for the cart video later; the fact video has no product
  sources: Array<{ label: string; url: string }>
  sky: SkyArt
}

const sc = (kind: VideoScene['kind'], text: string, vo: string, big = ''): VideoScene => ({ kind, text, big, vo, seconds: 0 })

const idea = (product: string, keywords: string[], bridge: string, why: string, audience: string, caution: string): ProductIdea =>
  ({ product, keywords, bridge, why, audience, caution, format: 'momen' })

export const MOMENTS: MomentPreset[] = [
  {
    id: 'momen-geminid-2026',
    title: 'Hujan meteor Geminid',
    when: '13–14 Desember 2026',
    until: '2026-12-14',
    summary: 'Puncak hujan meteor terbaik tahun ini, bulan sabit tipis jadi langit gelap.',
    headline: 'Catat Tanggalnya: *Hujan Meteor* Geminid',
    label: 'LANGIT MALAM',
    facts: [
      'Hujan meteor Geminid 2026 puncaknya sekitar 13–14 Desember (puncak lebar, sekitar 12 jam).',
      'Dari Indonesia, coba lihat Minggu malam 13 Desember dan Senin malam 14 Desember, mulai sekitar jam 10 malam sampai menjelang subuh; paling ramai lewat tengah malam.',
      'Bulan saat puncak tinggal sabit tipis dan terbenam sebelum tengah malam, jadi langit gelap.',
      'Di langit yang sangat gelap bisa sampai sekitar 120 meteor per jam; dari kota jauh lebih sedikit.',
      'Geminid berasal dari serpihan asteroid 3200 Phaethon, bukan dari komet seperti kebanyakan hujan meteor.',
      'Tidak perlu teropong: meteor muncul di seluruh langit, paling enak dilihat dengan mata sambil rebahan. Cari tempat gelap jauh dari lampu dan biarkan mata terbiasa sekitar 20 menit.',
    ].join('\n'),
    scenes: [
      sc('judul', 'Catat Tanggalnya: *Hujan Meteor* Geminid', 'Catat tanggalnya. Minggu depan langit bakal hujan meteor.'),
      sc('tanggal', 'Minggu malam 13 Desember dan Senin malam 14 Desember, jam 10 malam sampai menjelang subuh.', 'Puncaknya Minggu malam tanggal tiga belas sama Senin malam tanggal empat belas Desember. Paling ramai lewat tengah malam.', '13–14 DES'),
      sc('fakta', 'Di langit yang *benar-benar gelap*, bisa sampai 100-an meteor per jam. Dari kota jauh lebih sedikit.', 'Kalau langitnya benar-benar gelap, bisa sampai seratusan meteor per jam. Dari kota memang jauh lebih sedikit.'),
      sc('fakta', 'Bulannya cuma *sabit tipis* dan cepat terbenam, jadi langit lebih gelap.', 'Untungnya bulan lagi sabit tipis dan cepat terbenam, jadi langitnya gelap.'),
      sc('fakta', 'Asalnya bukan dari komet, tapi dari serpihan *asteroid 3200 Phaethon*.', 'Uniknya, Geminid bukan dari komet, tapi dari serpihan asteroid namanya Phaethon.'),
      sc('daftar', 'Cari tempat gelap, jauh dari lampu\nRebahan pakai matras atau kursi lipat\nTunggu 20 menit biar mata terbiasa\nNggak perlu teropong, lihat seluruh langit', 'Caranya gampang. Cari tempat gelap, rebahan, tunggu dua puluh menit biar mata terbiasa. Nggak perlu teropong.'),
      sc('tutup', 'Kamu bakal nonton dari mana?', 'Kamu bakal nonton dari mana? Tulis kotamu di komentar, ya.'),
    ],
    caption: 'Hujan meteor Geminid puncaknya Minggu malam 13 Desember dan Senin malam 14 Desember. Nggak perlu teropong, cukup tempat gelap dan sedikit sabar. Kamu bakal nonton dari mana?',
    hashtags: ['#hujanmeteor', '#geminid', '#langitmalam', '#faktaunik'],
    ideas: [
      idea('Kursi lipat camping', ['kursi lipat camping', 'kursi lipat outdoor sandaran'],
        'Nonton hujan meteor bisa berjam-jam, kursi lipat yang bisa rebahan bikin leher nggak pegal.',
        'Hujan meteor paling enak dilihat sambil rebahan menghadap langit.', 'Yang suka camping dan nonton langit.',
        'Sebut beban maksimal sesuai keterangan produk; jangan klaim lebih.'),
      idea('Lampu kepala mode merah', ['headlamp lampu merah', 'senter kepala'],
        'Lampu merah nggak bikin silau, jadi mata tetap terbiasa sama gelap.',
        'Cahaya merah menjaga penglihatan malam saat siap-siap di lokasi.', 'Pendaki, pecinta langit malam.',
        'Pastikan produknya benar-benar punya mode lampu merah.'),
      idea('Matras piknik', ['matras piknik lipat', 'tikar piknik anti air'],
        'Rebahan di rumput malam-malam? Matras anti air bikin badan tetap kering.',
        'Nonton meteor paling nyaman sambil tiduran.', 'Keluarga, pasangan, anak kos.',
        'Jangan klaim anti air kalau keterangan produknya tidak bilang begitu.'),
      idea('Teropong binokular', ['teropong binokular 10x50', 'binocular outdoor'],
        'Meteornya lihat pakai mata aja. Teropong buat lihat bulan dan planet sesudahnya.',
        'Sekalian menikmati langit setelah hujan meteor.', 'Pemula astronomi, keluarga.',
        'Jangan bilang teropong membantu melihat meteor; ikuti spesifikasi lensanya.'),
    ],
    sources: [
      { label: 'EarthSky', url: 'https://earthsky.org/astronomy-essentials/everything-you-need-to-know-geminid-meteor-shower/' },
      { label: 'Star Walk', url: 'https://starwalk.space/en/news/see-the-geminid-meteor-shower-possibly-the-best-of-2020' },
      { label: 'Royal Museums Greenwich', url: 'https://www.rmg.co.uk/discover/explore/geminid-meteor-shower-when-and-where-see-it-uk' },
    ],
    sky: { seed: 1314, meteors: 9, radiant: { x: 0.78, y: -0.08 } },
  },
]

const MOMENT_ID = /^momen-[a-z0-9-]{3,40}$/

export const isMomentId = (id: string): boolean => MOMENT_ID.test(id)

export function momentById(id: string): MomentPreset | undefined {
  return MOMENTS.find(m => m.id === id)
}

/** Moments still ahead (or today), by local date. */
export function activeMoments(today = new Date()): MomentPreset[] {
  const d = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
  return MOMENTS.filter(m => m.until >= d)
}

/** A stand-in post, so the rest of the studio (file names, AI writer, renderer) can treat a moment like a post. */
export function momentPost(m: MomentPreset): PostDoc {
  return {
    id: m.id,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    source: { kind: 'upload', text: m.facts },
    photo: { mediaId: '', width: 1080, height: 1350, region: { x: 0, y: 0, w: 1080, h: 1350 }, focus: { x: 0.5, y: 0.42 }, zoom: 1 },
    templateId: '',
    seed: m.sky.seed,
    headline: m.headline,
    headlineOptions: [],
    caption: m.caption,
    hashtags: m.hashtags,
    category: 'alam',
    label: m.label,
    copyMode: 'offline',
    lang: 'id',
    alt: null,
    credit: '',
    status: 'draft',
    notes: [],
  } as unknown as PostDoc
}

export function momentPlan(m: MomentPreset, brand: Brand): PlanFields {
  return {
    mode: 'offline',
    topic: m.title,
    topicId: 'langit',
    sensitive: false,
    tag: m.label,
    scenes: m.scenes.map(s => ({ ...s })),
    ideas: m.ideas.map(i => ({ ...i, keywords: [...i.keywords] })),
    chosen: 0,
    caption: m.caption,
    hashtags: tiktokHashtags(m.hashtags, brand),
    notes: [`Momen ini dibuat untuk ${m.when}. Gambar langitnya digambar studio sendiri, jadi aman dipakai.`],
  }
}
