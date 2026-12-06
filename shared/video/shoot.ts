// The cart video's filming script ("naskah rekam"): the shots to film with the real product, what to say in the
// creator's own voice, and the short texts that go on screen as cards. Offline: one template per filming format,
// filled with the plan's facts and the chosen product. What only the creator can know (how it looked, what they
// did not like) is left as "(isi sendiri: …)": a review must be their own.
import { plain } from './plan'
import type { ProductIdea, ShootFormat, ShootPlan, Shot, VideoDoc, VideoScene } from './types'

/** How a kind of product is best filmed, when the idea does not say. */
export function guessFormat(product: string): ShootFormat {
  const p = ` ${product.toLowerCase()} `
  if (/lampu|proyektor|miniatur|boneka|kasur|tempat makan|organizer|koleksi|poster/.test(p)) return 'review'
  if (/\bkit\b|terarium|benih|bibit|eksperimen|slime|fosil|gunung meletus|kristal|peta gosok|album|bingkai/.test(p)) return 'coba'
  if (/buku|ensiklopedia|kartu|globe/.test(p)) return 'jawab'
  return 'demo'
}

export const formatFor = (idea: ProductIdea): ShootFormat => idea.format ?? guessFormat(idea.product)

const sentence = (s: string) => {
  const t = s.trim()
  return !t || /[.!?…]$/.test(t) ? t : `${t}.`
}

/** At most `n` words for a card on screen; a highlight cut in half loses its marks. */
export function cardText(s: string, n = 14): string {
  const words = s.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean)
  let t = words.length > n ? `${words.slice(0, n).join(' ').replace(/[,;:]$/, '')}…` : words.join(' ')
  if ((t.match(/\*/g) ?? []).length % 2) t = t.replace(/\*(?=[^*]*$)/, '')
  return t
}

const lower = (s: string) => (s ? s.charAt(0).toLowerCase() + s.slice(1) : s)

interface Material {
  name: string // as in the cart
  lname: string // inside a sentence
  why: string
  bridge: string
  hook: string // the title, plain
  hookCard: string // the title with its highlight
  facts: Array<{ say: string; card: string }>
  question: string
  date: string // "tanggal" scene's big text
  list: string[] // "daftar" lines
}

function material(doc: Pick<VideoDoc, 'scenes' | 'topic'>, idea: ProductIdea, name: string): Material {
  const title = doc.scenes.find(s => s.kind === 'judul')
  const closing = doc.scenes.find(s => s.kind === 'tutup')
  const factScenes = doc.scenes.filter((s): s is VideoScene => ['fakta', 'angka', 'zoom', 'tanggal'].includes(s.kind) && !!plain(s.text))
  return {
    name,
    lname: lower(name),
    why: sentence(idea.why),
    bridge: sentence(idea.bridge),
    hook: sentence(plain(title?.text ?? doc.topic)),
    hookCard: cardText(title?.text ?? doc.topic, 10),
    facts: factScenes.slice(0, 3).map(s => ({ say: sentence(plain(s.text)), card: cardText(s.text) })),
    question: sentence(plain(closing?.text ?? '')) || 'Kamu pernah coba juga?',
    date: doc.scenes.find(s => s.kind === 'tanggal')?.big ?? '',
    list: doc.scenes.find(s => s.kind === 'daftar')?.text.split('\n').map(l => plain(l)).filter(Boolean) ?? [],
  }
}

const shot = (title: string, seconds: number, see: string, say: string, text = ''): Shot => ({ title, seconds, see, say: say.replace(/\s+/g, ' ').trim(), text })

function shotsFor(format: ShootFormat, m: Material, question: string): Shot[] {
  const f1 = m.facts[0]
  const f2 = m.facts[1] ?? m.facts[0]
  const lead = f1?.say ?? m.hook
  switch (format) {
    case 'demo':
      return [
        shot('Hook', 3, `Kamu memegang ${m.lname} di depan kamera. Kalau bisa, objek faktanya ikut kelihatan.`, `${lead} Aku coba sendiri pakai ${m.lname} ini.`, m.hookCard),
        shot('Kenalan sama alatnya', 5, `Close-up ${m.lname}: bentuk, ukurannya di tangan, bagian pentingnya. Dari dekat, lalu dari agak jauh.`, `Ini ${m.lname}. ${m.why}`, m.name),
        shot('Pakai langsung', 12, 'Rekam saat kamu memakainya, dari sudut pandangmu sendiri. Kalau bisa, rekam juga apa yang terlihat lewat alatnya.', `Sekarang aku coba langsung. ${f2?.say ?? ''}`, f2?.card ?? ''),
        shot('Hasilnya', 6, 'Tunjukkan hasilnya apa adanya, tanpa filter berlebihan.', 'Hasilnya kayak gini. (isi sendiri: apa yang kamu lihat atau rasakan)'),
        shot('Jujur soal batasnya', 5, 'Produk di tanganmu; wajahmu juga kalau mau.', 'Tapi jujur ya, (isi sendiri: batas atau kekurangannya, misalnya hasilnya tergantung cuaca atau cahaya).'),
        shot('Ajakan', 4, 'Produk di tangan, lihat ke kamera.', `${m.question} Produknya aku taruh di keranjang kuning, ya.`, cardText(m.question, 10)),
      ]
    case 'coba':
      return [
        shot('Hook', 3, 'Tunjukkan hasil jadinya sebentar, lalu potong ke awal.', `${lead} Aku coba bikin sendiri di rumah.`, m.hookCard),
        shot('Isi kitnya', 5, `Buka ${m.lname} di atas meja, tunjukkan isinya satu per satu.`, `Aku pakai ${m.lname}. Isinya ini.`, m.name),
        shot('Prosesnya', 14, 'Rekam semua langkahnya. Bagian yang lama dipercepat (timelapse) di editor TikTok.', 'Langkahnya: (isi sendiri: dua atau tiga langkah utama).'),
        shot('Fakta di baliknya', 5, 'Close-up hasil atau prosesnya.', f2?.say ?? m.why, f2?.card ?? ''),
        shot('Sebelum dan sesudah', 5, 'Tampilkan keadaan awal dan hasil akhirnya berurutan.', 'Dan ini hasilnya. (isi sendiri: kesanmu)', 'Sebelum → sesudah'),
        shot('Ajakan', 4, 'Hasil karya di tangan, lihat ke kamera.', `${m.question} Kitnya ada di keranjang kuning.`, cardText(m.question, 10)),
      ]
    case 'jawab': {
      const q = question || 'Gimana caranya biar bisa lihat ini sendiri?'
      return [
        shot('Pertanyaan penonton', 3, 'Pakai fitur balas komentar dengan video di TikTok, supaya komentarnya muncul di layar.', `Ada yang nanya: "${q}"`, cardText(q, 12)),
        shot('Jawaban singkat', 7, 'Bicara langsung ke kamera, atau tanganmu sambil menunjuk.', `${f1?.say ?? m.hook} ${m.facts[1]?.say ?? ''}`, f1?.card ?? m.hookCard),
        shot('Tunjukkan', 10, `Buka atau pakai ${m.lname}, tunjukkan bagian yang menjawab pertanyaannya.`, `Kalau mau lihat atau belajar sendiri, aku pakai ${m.lname} ini. ${m.why}`, m.name),
        shot('Batasnya', 4, 'Tetap pegang produknya.', 'Tapi jujur, (isi sendiri: yang tidak bisa dilakukan produk ini).'),
        shot('Ajakan', 4, 'Lihat ke kamera.', 'Ada pertanyaan lain? Tulis di komentar, nanti aku jawab pakai video. Produknya di keranjang kuning.', 'Ada pertanyaan lain?'),
      ]
    }
    case 'review':
      return [
        shot('Hook', 3, 'Mulai dari ruangan gelap, lalu nyalakan atau buka produknya.', `Ini hasil asli ${m.lname} di kamarku, tanpa filter.`, 'Hasil asli, tanpa filter'),
        shot('Kenalan', 5, 'Close-up: ukurannya di tangan, tombol, kabel atau baterainya.', m.why, m.name),
        shot('Hasil di kamar', 10, 'Rekam hasilnya dari beberapa sudut: dekat, jauh, dinding, langit-langit.', 'Yang aku suka: (isi sendiri: satu atau dua hal).'),
        shot('Yang kurang', 5, 'Tetap rekam hasilnya, jangan dipotong.', 'Yang kurang: (isi sendiri, jujur saja).'),
        shot('Fakta', 5, 'Hasilnya masih menyala di belakang.', `Fun fact: ${lower(lead)}`, f1?.card ?? m.hookCard),
        shot('Ajakan', 4, 'Produk di tangan, lihat ke kamera.', `${m.question} Produknya di keranjang kuning.`, cardText(m.question, 10)),
      ]
    case 'momen':
      return [
        shot('Hook', 3, 'Langit sore, atau lokasi tempat kamu mau nonton.', m.hook, m.hookCard),
        shot('Kapan', 6, 'Tunjukkan tanggalnya di kalender HP atau tulisan tangan.', f1?.say ?? m.hook, m.date || f1?.card || ''),
        shot('Persiapan', 10, `Tunjukkan perlengkapanmu satu per satu, termasuk ${m.lname}.`, `Aku siapin ${m.lname}. ${m.bridge}`, m.name),
        shot('Tips', 7, 'Lokasi gelap, rebahan menghadap langit.', m.list.length ? `${m.list.slice(0, 3).map(sentence).join(' ')}` : (m.facts[1]?.say ?? ''), m.list[0] ? cardText(m.list[0], 10) : ''),
        shot('Ajakan', 4, 'Lihat ke kamera, atau rekam langitnya.', `${m.question} Perlengkapannya aku taruh di keranjang kuning.`, cardText(m.question, 10)),
      ]
  }
}

/**
 * The search keyword (what buyers type in TikTok search) goes first: said in the opening line and shown on the
 * first card, where TikTok reads it. For "jawab" the viewer's question stays first and the keyword follows.
 */
function withKeyword(shots: Shot[], keyword: string, format: ShootFormat): Shot[] {
  const k = keyword.trim()
  if (!k || !shots.length) return shots
  const out = shots.map(x => ({ ...x }))
  if (format === 'jawab' && out.length > 2) {
    const answer = out[1] as Shot
    answer.say = `Buat yang lagi cari ${k}: ${lower(answer.say)}`
    ;(out[2] as Shot).text = cardText(`*${k}*`, 8)
  } else {
    const hook = out[0] as Shot
    hook.say = `Lagi cari ${k}? ${hook.say}`
    hook.text = cardText(`Cari *${k}*?`, 8)
  }
  return out
}

function captionFor(format: ShootFormat, m: Material, question: string): string {
  const lead = {
    demo: `Aku coba sendiri pakai ${m.lname}.`,
    coba: `Aku coba bikin sendiri pakai ${m.lname}.`,
    jawab: `Jawab pertanyaan kalian: ${question || 'gimana caranya lihat ini sendiri?'}`,
    review: `Hasil asli ${m.lname} di kamarku, tanpa filter.`,
    momen: `Persiapan nonton: ${lower(m.hook)}`,
  }[format]
  return [lead, format === 'jawab' ? 'Ada pertanyaan lain?' : m.question].filter(Boolean).join(' ')
}

export interface ShootOptions {
  format?: ShootFormat // missing = the idea's own, or guessed from the product
  question?: string // "jawab": the viewer's question
  keyword?: string // the search keyword ('' = none)
  now?: string
}

/** A filming script for the chosen product, or an empty one when no product is chosen (or the topic is sensitive). */
export function offlineShoot(doc: Pick<VideoDoc, 'scenes' | 'topic' | 'ideas' | 'chosen' | 'product' | 'sensitive'>, opts: ShootOptions = {}): ShootPlan {
  const idea = doc.chosen >= 0 ? doc.ideas[doc.chosen] : undefined
  const question = opts.question ?? ''
  const keyword = (opts.keyword ?? '').trim()
  if (!idea || doc.sensitive) return { format: opts.format ?? 'demo', mode: 'offline', product: '', keyword, question, shots: [], caption: '', createdAt: '' }
  const name = doc.product.name.trim() || idea.product
  const f = opts.format ?? formatFor(idea)
  const m = material(doc, idea, name)
  const q = f === 'jawab' ? question || 'Gimana caranya biar bisa lihat ini sendiri?' : question
  const caption = captionFor(f, m, q)
  return {
    format: f,
    mode: 'offline',
    product: name,
    keyword,
    question: q,
    shots: withKeyword(shotsFor(f, m, q), keyword, f),
    caption: keyword ? `${keyword.charAt(0).toUpperCase()}${keyword.slice(1)}: ${lower(caption)}` : caption,
    createdAt: opts.now ?? new Date().toISOString(),
  }
}

/** The script as plain text: for the .txt, the clipboard, or a teleprompter app on the phone. */
export function shootText(plan: ShootPlan, title: string): string {
  const lines = [`NASKAH REKAM · ${title}`, `Produk: ${plan.product}`]
  if (plan.keyword) lines.push(`Kata kunci pencarian: ${plan.keyword}`)
  if (plan.question) lines.push(`Pertanyaan: ${plan.question}`)
  lines.push('')
  let t = 0
  plan.shots.forEach((s, i) => {
    lines.push(`${i + 1}. ${s.title.toUpperCase()} (±${s.seconds} dtk, mulai ${Math.floor(t / 60)}:${String(Math.round(t % 60)).padStart(2, '0')})`)
    if (s.see) lines.push(`   Rekam: ${s.see}`)
    if (s.say) lines.push(`   Ucapkan: ${s.say}`)
    if (s.text) lines.push(`   Teks: ${plain(s.text)}`)
    lines.push('')
    t += s.seconds
  })
  return lines.join('\n').trimEnd()
}
