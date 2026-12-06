// The TikTok videos: the fact video's plan without AI (scenes, topic, product for the cart video, timing), the AI
// writers against a local mock of Gemini and NVIDIA, the filming script, sky events, the paper-collage renderer
// (storyboards in test-output/video/ to look at) and, when ffmpeg is installed, a fact video and a cart video made
// from generated test clips.
import { spawnSync } from 'node:child_process'
import { mkdirSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { IncomingMessage, Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import { createCanvas } from '@napi-rs/canvas'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { AiPlan } from '../server/utils/ai'
import { aiVideoPlan, finishVideoPlan, parseVideoJson, videoSystemPrompt } from '../server/utils/videoAi'
import type { RawVideo } from '../server/utils/videoAi'
import { cartArgs, cartPreview, clipFrame, encodeCart, parseProbe, probeClip } from '../server/utils/videoCart'
import { encodeVideo, findFfmpeg, soundGraph } from '../server/utils/videoEncode'
import { VH, VW, cardImage, drawFrame, drawPreview, frameCanvas, prepareVideo, registerVideoFonts, skyPicture, splitDate } from '../server/utils/videoRender'
import type { FrameCanvas, Picture, VideoInputs } from '../server/utils/videoRender'
import { aiShootPlan, parseShootJson } from '../server/utils/videoShootAi'
import { defaultBrand } from '../shared/brand'
import type { PostDoc } from '../shared/types'
import { activeMoments, isMomentId, momentById, momentPlan, momentPost } from '../shared/video/moments'
import {
  FPS, WIPE, autoSeconds, bigNumber, cardsFromShots, cartCaption, cartSeconds, chooseIdea, detectTopic, docFromPlan, fullTiktokCaption,
  isSensitive, markOne, newVideoDoc, normalizeCart, normalizeScene, normalizeStyle, offlinePlan, sceneSeconds, timeline, voScript,
} from '../shared/video/plan'
import { cardText, guessFormat, offlineShoot, shootText } from '../shared/video/shoot'
import type { VideoDoc, VideoScene } from '../shared/video/types'
import { analyse, root } from './helpers'

const out = join(root, 'test-output', 'video')
const brand = defaultBrand()

function post(p: Partial<Omit<PostDoc, 'source'>> & { source?: Partial<PostDoc['source']> } = {}): PostDoc {
  const { source, ...rest } = p
  return {
    id: 'mxtestvideo01',
    createdAt: '2026-12-05T05:00:00.000Z',
    updatedAt: '2026-12-05T05:00:00.000Z',
    photo: null,
    templateId: 'kolom',
    seed: 1,
    knobs: {},
    headline: '',
    headlineOptions: [],
    caption: '',
    hashtags: [],
    category: '',
    label: '',
    copyMode: 'offline',
    text: {},
    credit: '',
    status: 'draft',
    notes: [],
    ...rest,
    source: { kind: 'upload', ...source },
  } as unknown as PostDoc
}

const GAJAH = post({
  headline: 'Bayi Gajah Ini Selalu Ikut ke Mana Pun *Induknya* Pergi',
  headlineOptions: ['Bayi Gajah Ini Nempel Terus Sama Induknya', 'Gemes! Bayi Gajah Ini Nggak Mau Jauh dari Induknya Sama Sekali'],
  caption: 'Bayi gajah bisa minum susu induknya sampai 4 tahun. Belalainya belum lancar dipakai di bulan-bulan pertama, jadi dia sering minum pakai mulut. Kawanan gajah dipimpin betina paling tua.\n\nKamu pernah lihat gajah langsung? #gajah #satwa',
  label: 'SATWA',
  credit: 'Foto: pemilik foto',
})

const NUKLIR = post({
  headline: 'Ledakan Bom Nuklir 23 Kiloton yang Mengubah Gurun Jadi Kaca',
  caption: 'Uji coba nuklir ini dilakukan di tengah gurun. Kekuatan ledakannya sekitar 23 kiloton. Pasir di sekitarnya meleleh jadi kaca hijau.',
  label: 'SEJARAH',
})

describe('fact video plan without AI', () => {
  it('turns a post into a title, facts and a question, with no product in the video', () => {
    const plan = offlinePlan(GAJAH, brand)
    expect(plan.mode).toBe('offline')
    expect(plan.topicId).toBe('satwa')
    expect(plan.sensitive).toBe(false)
    expect(plan.scenes.map(s => s.kind)).toEqual(['judul', 'angka', 'fakta', 'fakta', 'tutup'])
    // the shortest headline with at least five words, with one highlighted phrase
    expect(plan.scenes[0]!.text.replace(/\*/g, '')).toBe('Bayi Gajah Ini Nempel Terus Sama Induknya')
    expect(plan.scenes[0]!.text).toMatch(/\*[^*]+\*/)
    expect(plan.scenes[1]!.big).toBe('4 tahun')
    expect(plan.scenes.at(-1)!.text).toBe('Kamu pernah lihat gajah langsung?')
    expect(plan.scenes.at(-1)!.vo).toContain('komentar')
    // the first idea is the cart video's product
    expect(plan.chosen).toBe(0)
    expect(plan.caption).toContain('Kamu pernah lihat gajah langsung?')
    expect(plan.caption).not.toContain('#')
    expect(plan.hashtags.length).toBeLessThanOrEqual(5)
    expect(plan.hashtags).toContain('#neotivee')
    expect(plan.tag).toBe('SATWA')
  })

  it('names the cart product and starts with no script, footage or videos', () => {
    const doc = newVideoDoc(GAJAH, brand, '2026-12-05T05:00:00.000Z')
    expect(doc.product.name).toBe(doc.ideas[0]!.product)
    expect(doc.style).toEqual({ palette: 'kertas', photo: 'warna', sfx: true, handle: '@neotivee', credit: 'Foto: pemilik foto' })
    expect(doc.renders).toEqual([])
    expect(doc.shoot.shots).toEqual([])
    expect(doc.cart).toEqual({ clips: [], cards: [], renders: [], auto: { trim: true, loud: true, subs: true } })
  })

  it('gives a sad or violent topic no product at all', () => {
    expect(isSensitive('Ledakan bom di kota itu')).toBe(true)
    expect(isSensitive('Bombastis! Kucing ini juara lomba')).toBe(false) // whole words only
    const plan = offlinePlan(NUKLIR, brand)
    expect(plan.sensitive).toBe(true)
    expect(plan.chosen).toBe(-1)
    expect(plan.notes.join(' ')).toMatch(/sensitif/)
    expect(plan.scenes.find(s => s.kind === 'angka')?.big).toBe('23 kiloton')
    expect(plan.scenes.at(-1)!.text).toBe('Kamu baru tahu juga nggak?') // no question in the caption
  })

  it('finds the topic from whole words and phrases', () => {
    expect(detectTopic('Gerhana bulan total malam ini').id).toBe('langit')
    expect(detectTopic('Sudah dua bulan kucing oren ini tidur di toko').id).toBe('kucing') // "bulan" as a month is not the sky
    // a dog never gets the cat toys, and a post about both gets things for any pet
    expect(detectTopic('Anjing menggemaskan bernama Cinnamon punya telinga unik').id).toBe('anjing')
    expect(detectTopic('Anabul ini hobi tidur di kardus').id).toBe('peliharaan')
    expect(detectTopic('Persahabatan kucing dan anjing ini bikin gemas').id).toBe('peliharaan')
    expect(detectTopic('Biawak pohon tutul biru dari Papua').id).toBe('satwa')
    // words that come with any animal count for half: a stray cat at the vet is still about cats
    expect(detectTopic('Kucing liar ini akhirnya dibawa ke dokter hewan, dan kucing itu kini sehat').id).toBe('kucing')
    expect(detectTopic('Mengenal pudu, rusa terkecil di dunia').id).toBe('satwa')
    expect(detectTopic('Tidak ada kata yang cocok di sini').id).toBe('umum')
  })

  it('highlights one phrase in every strip', () => {
    expect(markOne('Bayi Gajah Ini Nempel Terus Sama Induknya')).toBe('*Bayi Gajah* Ini Nempel Terus Sama Induknya')
    expect(markOne('Zork qux blorptastic.')).toBe('Zork qux *blorptastic*.')
    expect(markOne('Sudah *ditandai* ya')).toBe('Sudah *ditandai* ya')
    expect(markOne('Oke')).toBe('Oke')
  })

  it('reads the big number with its unit', () => {
    expect(bigNumber('Mereka bersahabat selama 48 tahun')).toBe('48 tahun')
    expect(bigNumber('Suhunya bisa 45 °C di siang hari')).toBe('45°C')
    expect(bigNumber('Kekuatannya 23 Kiloton')).toBe('23 kiloton')
    expect(bigNumber('Ada 2.000 spesies di sana')).toBe('2.000 spesies')
    expect(bigNumber('Naik 90% dari tahun lalu')).toBe('90%')
    expect(bigNumber('Tanpa angka sama sekali')).toBe('')
  })

  it('uses the Indonesian copy of an English post, and says so when there is none', () => {
    const en = post({ lang: 'en', headline: 'This Baby Elephant Follows Its Mother Everywhere', caption: 'Baby elephants can drink their mother\'s milk for 4 years.' })
    expect(offlinePlan(en, brand).notes.join(' ')).toMatch(/bahasa Inggris/)
    const both = post({
      lang: 'en',
      headline: 'This Baby Elephant Follows Its Mother Everywhere',
      caption: 'Baby elephants can drink milk for 4 years.',
      alt: { lang: 'id', headline: 'Bayi Gajah Ini Ngikutin Induknya ke Mana Aja', headlineOptions: [], caption: 'Bayi gajah bisa minum susu sampai 4 tahun.', hashtags: [], label: 'SATWA' },
    })
    const plan = offlinePlan(both, brand)
    expect(plan.notes).toEqual([])
    expect(plan.scenes[0]!.text.replace(/\*/g, '')).toBe('Bayi Gajah Ini Ngikutin Induknya ke Mana Aja')
  })
})

describe('product choice and captions', () => {
  const doc = newVideoDoc(GAJAH, brand)

  it('picks the cart product without touching the fact video, and keeps an edited name', () => {
    const second = chooseIdea(doc, 1)
    expect(second.chosen).toBe(1)
    expect(second.product.name).toBe(doc.ideas[1]!.product)
    expect(second.scenes).toBe(doc.scenes)
    const again = chooseIdea({ ...second, product: { name: 'Buku hewan bergambar' } }, 1)
    expect(again.product.name).toBe('Buku hewan bergambar')
    expect(chooseIdea(again, -1).chosen).toBe(-1)
    expect(chooseIdea(doc, 99).chosen).toBe(-1)
  })

  it('never sends the fact video to the cart; the cart video points to it', () => {
    const fact = fullTiktokCaption(doc)
    expect(fact).not.toContain('keranjang')
    expect(fact).toContain('Foto: pemilik foto')
    expect(fact.split('\n\n').at(-1)).toBe(doc.hashtags.join(' '))
    const withScript = { ...doc, shoot: offlineShoot(doc, { format: 'demo' }) }
    expect(cartCaption(withScript)).toContain('🛒 Produknya ada di keranjang kuning.')
    expect(cartCaption(withScript, false)).not.toContain('🛒')
    expect(cartCaption(withScript).startsWith(withScript.shoot.caption)).toBe(true)
  })
})

describe('timing and cleaning', () => {
  const sc = (kind: VideoScene['kind'], text: string, seconds = 0, vo = ''): VideoScene => ({ kind, text, big: '', vo, seconds })

  it('keeps the total equal to the sum of the scenes, with the wipes inside', () => {
    const t = timeline([sc('judul', 'a', 3), sc('fakta', 'b', 3)])
    expect(t.items).toEqual([{ index: 0, start: 0, frames: 36 }, { index: 1, start: 30, frames: 42 }])
    expect(t.frames).toBe(72)
    expect(t.seconds).toBe(6)
    expect(timeline([]).frames).toBe(0)
  })

  it('gives each scene time to read and to speak, within limits', () => {
    expect(autoSeconds(sc('judul', 'Pendek'))).toBe(2.6)
    const long = 'kata '.repeat(40)
    expect(autoSeconds(sc('fakta', long))).toBe(7)
    expect(autoSeconds(sc('fakta', 'Satu dua tiga empat lima', 0, 'kata '.repeat(14)))).toBe(5.4)
    expect(autoSeconds(sc('daftar', 'satu\ndua'))).toBe(3.4)
    expect(sceneSeconds(sc('fakta', 'x', 30))).toBe(12)
    expect(sceneSeconds(sc('fakta', 'x', 0.5))).toBe(1.5)
  })

  it('writes the voice-over script with times', () => {
    const scenes = [sc('judul', 'Judul *ini*', 3), sc('fakta', 'Fakta', 3, 'Kalimat yang diucapkan.')]
    const lines = voScript(scenes).split('\n')
    expect(lines).toEqual(['00:00–00:03  [Judul] Judul ini', '00:03–00:06  [Fakta] Kalimat yang diucapkan.'])
  })

  it('cleans stored and edited scenes, styles and the cart', () => {
    expect(normalizeScene({ kind: 'apa' as never, text: 'Halo 🐘 dunia', seconds: 99 })).toEqual({ kind: 'fakta', text: 'Halo dunia', big: '', vo: '', seconds: 12 })
    expect(normalizeScene({ kind: 'fakta', text: '', big: '48 tahun' })).toBeNull()
    expect(normalizeScene({ kind: 'angka', text: 'x', big: '48 tahun' })?.big).toBe('48 tahun')
    expect(normalizeScene({ kind: 'tanggal', text: 'x', big: '13–14 DES' })?.big).toBe('13–14 DES')
    expect(normalizeScene({ kind: 'fakta', text: 'x', big: 'buang' })?.big).toBe('')
    expect(normalizeScene({ kind: 'daftar', text: '- satu\n• dua\n\n✓ tiga' })?.text).toBe('satu\ndua\ntiga')
    // a "produk" scene from an older plan is no kind any more
    expect(normalizeScene({ kind: 'produk' as never, text: 'iklan' })?.kind).toBe('fakta')
    const fallback = newVideoDoc(GAJAH, brand).style
    expect(normalizeStyle({ palette: 'neon' as never, photo: 'cetak', sfx: false }, fallback)).toEqual({ ...fallback, photo: 'cetak', sfx: false })
    const cart = normalizeCart({
      clips: [
        { id: 'abcdef0123456789', ext: 'mov', name: 'IMG_1.MOV', seconds: 4.5, width: 1080, height: 1920, audio: true, hdr: true, bytes: 1000 },
        { id: '../../etc', ext: 'mov' } as never,
        { id: 'abcdef0123456780', ext: 'exe' } as never,
      ],
      cards: [{ text: 'Kartu', start: -3, seconds: 99, place: 'tengah' as never }, { text: '  ', start: 0, seconds: 2, place: 'atas' }],
    })
    expect(cart.clips.map(c => c.id)).toEqual(['abcdef0123456789'])
    expect(cart.cards).toEqual([{ text: 'Kartu', start: 0, seconds: 30, place: 'atas' }])
    expect(cartSeconds(cart)).toBe(4.5)
  })
})

describe('filming script (naskah rekam)', () => {
  const doc = newVideoDoc(GAJAH, brand)

  it('guesses how a product is best filmed', () => {
    expect(guessFormat('Teropong binokular')).toBe('demo')
    expect(guessFormat('Kit terarium mini')).toBe('coba')
    expect(guessFormat('Kit gali fosil')).toBe('coba')
    expect(guessFormat('Buku ensiklopedia hewan')).toBe('jawab')
    expect(guessFormat('Lampu proyektor galaksi')).toBe('review')
    expect(guessFormat('Globe lampu')).toBe('review')
    expect(guessFormat('Globe')).toBe('jawab')
  })

  it('writes every format in the creator\'s own voice, with the product named and the cart at the end', () => {
    for (const f of ['demo', 'coba', 'jawab', 'review', 'momen'] as const) {
      const s = offlineShoot(doc, { format: f })
      expect(s.format).toBe(f)
      expect(s.mode).toBe('offline')
      expect(s.shots.length).toBeGreaterThanOrEqual(5)
      expect(s.product).toBe(doc.product.name)
      expect(s.shots.map(x => x.say).join(' ').toLowerCase()).toContain(doc.product.name.toLowerCase())
      expect(s.shots.at(-1)!.say).toMatch(/keranjang kuning/)
      expect(s.shots.every(x => x.seconds >= 1 && x.see)).toBe(true)
      expect(s.caption).not.toBe('')
    }
    // a review is the creator's own: the studio leaves those parts open
    expect(offlineShoot(doc, { format: 'review' }).shots.some(x => /\(isi sendiri/.test(x.say))).toBe(true)
    expect(offlineShoot(doc, { format: 'jawab' }).question).toBe('Gimana caranya biar bisa lihat ini sendiri?')
    expect(offlineShoot(doc, { format: 'jawab', question: 'Bisa dipakai anak SD?' }).shots[0]!.say).toContain('Bisa dipakai anak SD?')
  })

  it('writes nothing without a product or for a sensitive topic', () => {
    expect(offlineShoot({ ...doc, chosen: -1 }).shots).toEqual([])
    expect(offlineShoot({ ...doc, sensitive: true }).shots).toEqual([])
  })

  it('turns the script into cards over the footage, and into text for a teleprompter app', () => {
    const s = offlineShoot(doc, { format: 'demo' })
    const cards = cardsFromShots(s.shots, 0)
    expect(cards).toHaveLength(s.shots.filter(x => x.text).length)
    expect(cards[0]!.place).toBe('atas')
    expect(cards[0]!.start).toBeLessThan(1)
    expect(cards.some(c => c.place === 'bawah')).toBe(true)
    // spread over the footage's real length
    const planned = s.shots.reduce((a, x) => a + x.seconds, 0)
    const half = cardsFromShots(s.shots, planned / 2)
    expect(half.at(-1)!.start + half.at(-1)!.seconds).toBeLessThanOrEqual(planned / 2 + 0.2)
    const txt = shootText(s, 'Bayi gajah')
    expect(txt).toContain('NASKAH REKAM · Bayi gajah')
    expect(txt).toContain('Ucapkan:')
    expect(cardText('satu *dua tiga* empat', 2)).toBe('satu dua…')
    expect(cardText('*sabit tipis* dan cepat terbenam')).toBe('*sabit tipis* dan cepat terbenam')
  })
})

describe('sky events (momen)', () => {
  it('offers a moment until its night has passed', () => {
    expect(isMomentId('momen-geminid-2026')).toBe(true)
    expect(isMomentId('mx9wqn2a5ceb44')).toBe(false)
    expect(activeMoments(new Date(2026, 11, 5)).map(m => m.id)).toContain('momen-geminid-2026')
    expect(activeMoments(new Date(2026, 11, 14, 23)).map(m => m.id)).toContain('momen-geminid-2026')
    expect(activeMoments(new Date(2026, 11, 15)).map(m => m.id)).not.toContain('momen-geminid-2026')
  })

  it('has its own script with a date and a checklist, and products for a cart video later', () => {
    // the script says "Minggu malam 13 Desember": 13 December 2026 is a Sunday
    expect(new Date(2026, 11, 13).getDay()).toBe(0)
    const m = momentById('momen-geminid-2026')!
    const plan = momentPlan(m, brand)
    expect(plan.scenes.map(s => s.kind)).toEqual(['judul', 'tanggal', 'fakta', 'fakta', 'fakta', 'daftar', 'tutup'])
    expect(plan.scenes[1]!.big).toBe('13–14 DES')
    expect(plan.chosen).toBe(0)
    expect(plan.ideas.every(i => i.format === 'momen')).toBe(true)
    expect(plan.hashtags).toContain('#neotivee')
    const p = momentPost(m)
    expect(p.id).toBe(m.id)
    expect(p.source.text).toContain('3200 Phaethon')
    expect(splitDate('13–14 DES')).toEqual({ day: '13–14', month: 'DESEMBER' })
    expect(splitDate('48')).toEqual({ day: '48', month: '' })
    const shoot = offlineShoot(docFromPlan(m.id, plan, newVideoDoc(GAJAH, brand).style))
    expect(shoot.format).toBe('momen')
    expect(shoot.shots[1]!.text).toBe('13–14 DES')
  })
})

// ---------- the AI writers ----------

const AI_ANSWER = {
  topic: 'Bayi gajah dan induknya',
  sensitive: false,
  tag: 'satwa liar',
  scenes: [
    { kind: 'judul', text: 'Bayi gajah ini *nempel terus* sama induknya', big: '', vo: 'Lihat deh bayi gajah ini.' },
    { kind: 'angka', text: 'Bayi gajah bisa nyusu sampai *4 tahun*', big: '4 tahun', vo: 'Bayi gajah bisa nyusu sampai empat tahun, lho.' },
    { kind: 'angka', text: 'Belalainya belum lancar dipakai', big: '', vo: '' },
    { kind: 'tutup', text: 'Kamu pernah lihat gajah langsung?', big: '', vo: 'Kamu pernah lihat gajah langsung?' },
  ],
  ideas: [
    { product: 'Buku ensiklopedia hewan', keywords: ['ensiklopedia hewan anak', 'buku satwa'], bridge: 'Kalau penasaran sama gajah, buku ini isinya seru banget.', why: 'Nyambung sama fakta satwa.', audience: 'Orang tua', caution: 'Jangan bilang bikin anak pintar.', format: 'jawab' },
    { product: 'Miniatur hewan', keywords: ['miniatur gajah'], bridge: 'Ada juga miniatur gajah buat pajangan.', why: 'Dekorasi bertema.', audience: 'Kolektor', caution: '' },
  ],
  caption: 'Bayi gajah ini nggak mau jauh dari induknya. Kamu pernah lihat gajah langsung? #gajah #satwa',
  hashtags: '#gajah #satwa #faktaunik',
}

const SHOOT_ANSWER = {
  question: '',
  shots: [
    { title: 'Hook', seconds: 3, see: 'Pegang bukunya di depan kamera.', say: 'Bayi gajah bisa nyusu sampai empat tahun. Aku cek di buku ini.', text: 'Nyusu sampai *4 tahun*, beneran nggak sih kata bukunya' },
    { title: 'Isi buku', seconds: 9, see: 'Buka halaman tentang gajah, close-up.', say: 'Ini halamannya. (isi sendiri: kesanmu sama gambarnya)', text: '' },
    { title: 'Batasnya', seconds: 4, see: 'Buku di tangan.', say: 'Tapi jujur, (isi sendiri: kekurangannya).', text: '' },
    { title: 'Ajakan', seconds: 4, see: 'Lihat ke kamera.', say: 'Mau aku bahas hewan apa lagi? Bukunya di keranjang kuning.', text: 'Hewan apa lagi?' },
  ],
  caption: 'Aku cek sendiri di buku ensiklopedia. Kamu tahu fakta ini? #gajah',
}

interface Seen { url: string; headers: IncomingMessage['headers']; body: any }
const seen: Seen[] = []
let server: Server
let base = ''

beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = ''
    req.on('data', c => (raw += c))
    req.on('end', () => {
      const body = raw ? JSON.parse(raw) : null
      seen.push({ url: req.url ?? '', headers: req.headers, body })
      res.writeHead(200, { 'content-type': 'application/json' })
      const gemini = (answer: unknown) => res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(answer) }] }, finishReason: 'STOP' }] }))
      if (req.url === '/gemini/models/gemini-test:generateContent') return gemini({ ...AI_ANSWER, hashtags: ['#gajah', '#satwa'] })
      if (req.url === '/gemini/models/gemini-shoot:generateContent') return gemini(SHOOT_ANSWER)
      const content = `<think>susun adegan</think>\nIni rencananya:\n\`\`\`json\n${JSON.stringify(AI_ANSWER)}\n\`\`\``
      res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content }, finish_reason: 'stop' }] }))
    })
  })
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  process.env.GEMINI_API_KEY = 'test-gemini-key'
  process.env.NVIDIA_API_KEY = 'test-nvidia-key'
})

afterAll(async () => {
  delete process.env.GEMINI_API_KEY
  delete process.env.NVIDIA_API_KEY
  await new Promise(r => server.close(r))
})

describe('fact video plan with AI', () => {
  const raw = (p: Partial<RawVideo>): RawVideo => ({ ...parseVideoJson(JSON.stringify(AI_ANSWER)), ...p })

  it('asks Gemini for the plan with a JSON schema and the post text, and keeps products out of the video', async () => {
    seen.length = 0
    const plan: AiPlan = { provider: 'gemini', model: 'gemini-test', effort: 'medium', baseUrl: `${base}/gemini` }
    const fields = await aiVideoPlan(GAJAH, brand, null, plan)
    const req = seen[0]!
    expect(req.headers['x-goog-api-key']).toBe('test-gemini-key')
    const sys: string = req.body.systemInstruction.parts[0].text
    expect(sys).toContain('kolase kertas')
    expect(sys).toContain('tanpa keranjang kuning')
    expect(sys).toContain('tidak baku')
    expect(sys).toMatch(/suplemen/) // no health products
    expect(sys).toContain('"daftar"')
    expect(req.body.generationConfig.responseJsonSchema.required).toEqual(expect.arrayContaining(['scenes', 'ideas', 'sensitive']))
    expect(req.body.contents[0].parts.at(-1).text).toContain('Kamu pernah lihat gajah langsung?')

    expect(fields.mode).toBe('ai')
    expect(fields.scenes.map(s => s.kind)).toEqual(['judul', 'angka', 'fakta', 'tutup'])
    expect(fields.chosen).toBe(0)
    expect(fields.ideas.map(i => i.format)).toEqual(['jawab', 'demo']) // a missing format reads as "demo"
    expect(fields.tag).toBe('SATWA LIAR')
    expect(fields.caption).toBe('Bayi gajah ini nggak mau jauh dari induknya. Kamu pernah lihat gajah langsung?')
    expect(fields.hashtags).toEqual(['#gajah', '#satwa', '#neotivee'])
  })

  it('reads a fenced NVIDIA answer with thinking and hashtags in one string', async () => {
    const plan: AiPlan = { provider: 'nvidia', model: 'some/model', effort: 'medium', baseUrl: `${base}/nvidia` }
    const fields = await aiVideoPlan(GAJAH, brand, null, plan)
    expect(fields.scenes[0]!.kind).toBe('judul')
    expect(fields.hashtags).toEqual(['#gajah', '#satwa', '#faktaunik', '#neotivee'])
  })

  it('puts the title first and one question last, whatever order comes back', () => {
    const f = finishVideoPlan(raw({
      scenes: [
        { kind: 'fakta', text: 'Fakta pertama yang panjang', big: '', vo: '' },
        { kind: 'tutup', text: 'Pertanyaan satu?', big: '', vo: '' },
        { kind: 'judul', text: 'Judul di tengah', big: '', vo: '' },
        { kind: 'tanggal', text: 'Tanpa tanggalnya', big: '', vo: '' },
        { kind: 'tutup', text: 'Pertanyaan dua?', big: '', vo: '' },
      ],
    }), brand, GAJAH)
    expect(f.scenes.map(s => `${s.kind}:${s.text.replace(/\*/g, '')}`)).toEqual([
      'judul:Judul di tengah', 'fakta:Fakta pertama yang panjang', 'fakta:Pertanyaan satu?', 'fakta:Tanpa tanggalnya', 'tutup:Pertanyaan dua?',
    ])
    expect(f.scenes.every(s => s.vo)).toBe(true)

    const lone = finishVideoPlan(raw({ scenes: [{ kind: 'tutup', text: 'Cuma pertanyaan?', big: '', vo: '' }], ideas: [] }), brand, GAJAH)
    expect(lone.scenes.map(s => s.kind)).toEqual(['judul', 'tutup'])
    expect(lone.chosen).toBe(-1)
  })

  it('gives no product when the AI calls the topic sensitive', () => {
    const f = finishVideoPlan(raw({ sensitive: true }), brand, NUKLIR)
    expect(f.chosen).toBe(-1)
    expect(f.notes.join(' ')).toMatch(/sensitif/)
    expect(f.ideas).toHaveLength(2) // still there to pick by hand
  })

  it('refuses an answer without scenes and guards unknown kinds', () => {
    expect(() => parseVideoJson('{"scenes": []}')).toThrow(/adegan/)
    const p = parseVideoJson('{"sensitive": "true", "scenes": [{"kind": "produk", "text": "x"}], "hashtags": "#a, #b"}')
    expect(p.sensitive).toBe(true)
    expect(p.scenes[0]!.kind).toBe('fakta')
    expect(p.hashtags).toEqual(['#a', '#b'])
    expect(videoSystemPrompt({ ...brand, emoji: false })).toContain('Tanpa emoji.')
  })
})

describe('filming script with AI', () => {
  it('asks for a script that follows TikTok Shop\'s rules, and keeps the given question', async () => {
    seen.length = 0
    const doc = newVideoDoc(GAJAH, brand)
    const idea = { ...doc.ideas[0]!, product: 'Buku ensiklopedia hewan' }
    const plan: AiPlan = { provider: 'gemini', model: 'gemini-shoot', effort: 'medium', baseUrl: `${base}/gemini` }
    const shoot = await aiShootPlan(doc, idea, { name: 'Buku ensiklopedia hewan', format: 'jawab', question: 'Beneran sampai 4 tahun?', keyword: 'buku ensiklopedia hewan anak' }, brand, plan)
    const req = seen[0]!
    const sys: string = req.body.systemInstruction.parts[0].text
    expect(sys).toContain('direkam langsung')
    expect(sys).toContain('keranjang kuning')
    expect(sys).toContain('(isi sendiri: …)')
    const user: string = req.body.contents[0].parts.at(-1).text
    expect(user).toContain('Format: jawab')
    expect(user).toContain('Produk di keranjang: Buku ensiklopedia hewan')
    expect(user).toContain('Pertanyaan penonton: Beneran sampai 4 tahun?')
    expect(user).toContain('Kata kunci pencarian: buku ensiklopedia hewan anak')
    expect(shoot).toMatchObject({ mode: 'ai', format: 'jawab', product: 'Buku ensiklopedia hewan', question: 'Beneran sampai 4 tahun?', keyword: 'buku ensiklopedia hewan anak' })
    expect(shoot.shots).toHaveLength(4)
    expect(shoot.shots[0]!.text.split(' ').length).toBeLessThanOrEqual(12)
    expect(shoot.caption).toBe('Aku cek sendiri di buku ensiklopedia. Kamu tahu fakta ini?')
    expect(() => parseShootJson('{"shots": []}')).toThrow(/shot/)
  })
})

// ---------- the renderer and the encoders ----------

function stats(fc: FrameCanvas): { mean: number; spread: number } {
  const px = fc.c.data()
  let n = 0
  let sum = 0
  let sq = 0
  for (let i = 0; i < px.length; i += 4 * 997) {
    const l = 0.2126 * px[i]! + 0.7152 * px[i + 1]! + 0.0722 * px[i + 2]!
    sum += l
    sq += l * l
    n++
  }
  const mean = sum / n
  return { mean, spread: Math.sqrt(sq / n - mean * mean) }
}

describe('paper-collage renderer', () => {
  let inputs: (doc: VideoDoc, photo?: Picture) => VideoInputs

  beforeAll(async () => {
    registerVideoFonts(join(root, 'public', 'fonts'))
    mkdirSync(out, { recursive: true })
    const a = await analyse('contoh-neotivee.png')
    inputs = (doc, photo) => photo
      ? { doc, photo, region: { x: 0, y: 0, w: photo.width, h: photo.height }, focus: { x: 0.5, y: 0.42 }, seed: 11 }
      : { doc, photo: a.img, region: a.region, focus: a.focus, seed: 11 }
  })

  it('draws every scene in every palette, and the same seed draws the same picture', () => {
    const doc = newVideoDoc(GAJAH, brand)
    const looks = [['kertas', 'warna'], ['biru', 'cetak'], ['malam', 'warna']] as const
    const thumbW = 270
    const thumbH = 480
    const sheet = createCanvas(thumbW * doc.scenes.length, thumbH * looks.length)
    const sctx = sheet.getContext('2d')
    const fc = frameCanvas()
    for (const [row, [palette, photo]] of looks.entries()) {
      const v = prepareVideo(inputs({ ...doc, style: { ...doc.style, palette, photo } }))
      expect(v.frames).toBe(timeline(doc.scenes).frames)
      expect(v.events.filter(e => e.kind === 'rip')).toHaveLength(doc.scenes.length - 1)
      for (let i = 0; i < doc.scenes.length; i++) {
        drawPreview(v, i, fc, 11)
        expect(fc.c.width).toBe(VW)
        expect(fc.c.height).toBe(VH)
        expect(stats(fc).spread, `${palette} scene ${i}`).toBeGreaterThan(18) // a picture, not a flat page
        sctx.drawImage(fc.c, i * thumbW, row * thumbH, thumbW, thumbH)
      }
    }
    writeFileSync(join(out, 'storyboard.jpg'), sheet.toBuffer('image/jpeg', 86))

    const v = prepareVideo(inputs(doc))
    drawPreview(v, 1, fc, 11)
    const a = Buffer.from(fc.c.data())
    drawPreview(prepareVideo(inputs(doc)), 1, fc, 11)
    expect(Buffer.from(fc.c.data()).equals(a)).toBe(true)
  })

  it('draws a sky event on a night sky of its own, with a calendar page and a ticked list', () => {
    const m = momentById('momen-geminid-2026')!
    const doc = docFromPlan(m.id, momentPlan(m, brand), { ...newVideoDoc(GAJAH, brand).style, palette: 'malam', credit: '' })
    const sky = skyPicture(m.sky)
    expect(sky.width).toBe(1080)
    const v = prepareVideo(inputs(doc, sky))
    const fc = frameCanvas()
    const thumbW = 270
    const sheet = createCanvas(thumbW * doc.scenes.length, 480)
    const sctx = sheet.getContext('2d')
    for (let i = 0; i < doc.scenes.length; i++) {
      drawPreview(v, i, fc, 11)
      expect(stats(fc).spread, `momen scene ${i}`).toBeGreaterThan(18)
      sctx.drawImage(fc.c, i * thumbW, 0, thumbW, 480)
    }
    writeFileSync(join(out, 'momen-geminid.jpg'), sheet.toBuffer('image/jpeg', 86))
    // the list's ticks land before the preview frame
    const list = v.scenes[5]!
    expect(list.hero).toBeGreaterThan(WIPE + 7 + 4 * 3)
  })

  it('draws the torn-page cut between two scenes', () => {
    const doc = newVideoDoc(GAJAH, brand)
    const v = prepareVideo(inputs(doc))
    const fc = frameCanvas()
    const cut = v.items[1]!.start + WIPE / 2
    drawFrame(v, cut, fc, 11)
    writeFileSync(join(out, 'wipe.jpg'), fc.c.toBuffer('image/jpeg', 86))
    expect(stats(fc).spread).toBeGreaterThan(18)
    drawFrame(v, v.frames - 1, fc, 11) // the last frame exists
  })

  it('places the cart video\'s cards in the top or bottom band', () => {
    const top = cardImage('Bayi gajah *nempel terus*', 'atas', 3)
    const low = cardImage('Ini bukunya', 'bawah', 4)
    expect(top.y).toBeLessThan(300)
    expect(low.y + low.c.height).toBeLessThan(1500)
    expect(low.y).toBeGreaterThan(1000)
    expect(top.x + top.c.width / 2).toBeGreaterThan(400)
  })

  it('makes a sound cue graph for ffmpeg', () => {
    expect(soundGraph([], 3)).toBeNull()
    const g = soundGraph([{ t: 1, kind: 'rip' }, { t: 1.5, kind: 'tap' }], 3)!
    expect(g).toContain('adelay=1000|1000[s0]')
    expect(g).toContain('amix=inputs=2')
    expect(g.endsWith('[aout]')).toBe(true)
  })

  const ffmpeg = findFfmpeg()
  it.skipIf(!ffmpeg)('encodes a short fact video with sound', async () => {
    const doc = newVideoDoc(GAJAH, brand)
    const short: VideoDoc = { ...doc, scenes: [{ ...doc.scenes[0]!, seconds: 1.5 }, { ...doc.scenes.at(-1)!, seconds: 1.5 }] }
    const v = prepareVideo(inputs(short))
    expect(v.frames).toBe(36)
    const file = join(out, 'pendek.mp4')
    const seen: number[] = []
    await encodeVideo(ffmpeg!, v, file, { sfx: true, seed: 11 }, p => seen.push(p))
    expect(seen.at(-1)).toBe(1)
    expect(statSync(file).size).toBeGreaterThan(20_000)
    const probe = spawnSync(ffmpeg!, ['-hide_banner', '-i', file], { encoding: 'utf8' }).stderr
    expect(probe).toMatch(/Duration: 00:00:03\.0/)
    expect(probe).toMatch(/Video: h264.*1080x1920/)
    expect(probe).toMatch(/24 fps/)
    expect(probe).toMatch(/Audio: aac/)
  }, 120_000)

  it('runs at 12 drawings a second', () => {
    expect(FPS).toBe(12)
  })
})

describe('cart video (rekaman sendiri)', () => {
  it('reads what ffmpeg says about a phone clip', () => {
    const iphone = [
      'Input #0, mov,mp4,m4a,3gp,3g2,mj2, from \'IMG_1234.MOV\':',
      '  Duration: 00:00:12.48, start: 0.000000, bitrate: 15000 kb/s',
      '  Stream #0:0[0x1](und): Video: hevc (Main 10) (hvc1 / 0x31637668), yuv420p10le(tv, bt2020nc/bt2020/arib-std-b67), 1920x1080, 14000 kb/s, 30 fps, 30 tbr, 600 tbn (default)',
      '      Side data:',
      '        displaymatrix: rotation of -90.00 degrees',
      '  Stream #0:1[0x2](und): Audio: aac (LC) (mp4a / 0x6134706D), 44100 Hz, stereo, fltp, 160 kb/s (default)',
    ].join('\n')
    expect(parseProbe(iphone)).toEqual({ video: true, seconds: 12.48, width: 1080, height: 1920, rotation: -90, audio: true, hdr: true })
    const silent = '  Duration: 00:00:03.00, start: 0.000000\n  Stream #0:0: Video: h264 (High), yuv420p(progressive), 720x1280, 30 fps\n  Stream #0:1: Video: mjpeg, yuvj420p, 300x300 (attached pic)'
    expect(parseProbe(silent)).toMatchObject({ video: true, width: 720, height: 1280, audio: false, hdr: false })
    expect(parseProbe('bukan video').video).toBe(false)
  })

  it('builds one ffmpeg graph: clips joined with their sound, cards faded in on top', () => {
    const args = cartArgs(
      [{ file: 'a.mp4', seconds: 2, audio: true, hdr: true }, { file: 'b.mov', seconds: 1.5, audio: false, hdr: false }],
      [{ png: 'k.png', x: 10, y: 20, start: 0.5, end: 2, fade: true }],
      'out.mp4',
      true,
    )
    const graph = args[args.indexOf('-filter_complex') + 1]!
    expect(graph).toContain('[0:v]zscale=t=linear')
    expect(graph).not.toContain('[1:v]zscale')
    expect(graph).toContain('anullsrc=r=44100:cl=stereo,atrim=duration=1.500[a1_0]')
    expect(graph).toContain('concat=n=2:v=1:a=1[vc][ac]')
    expect(graph).toContain('fade=t=in:st=0.50:d=0.2:alpha=1')
    expect(graph).toContain('overlay=10:20:enable=\'between(t,0.50,2.00)\'')
    expect(graph).not.toContain('loudnorm') // only when asked
    expect(graph).not.toContain('trim=start') // whole clips are not cut
    expect(args.at(-1)).toBe('out.mp4')
  })

  const ffmpeg = findFfmpeg()
  it.skipIf(!ffmpeg)('renders a cart video from a portrait clip with sound and a landscape clip without', async () => {
    mkdirSync(out, { recursive: true })
    registerVideoFonts(join(root, 'public', 'fonts'))
    const a = join(out, 'klip-tegak.mp4')
    const b = join(out, 'klip-datar.mp4')
    spawnSync(ffmpeg!, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=720x1280:rate=30:duration=2', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', a])
    spawnSync(ffmpeg!, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=25:duration=1.5', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', b])
    const pa = probeClip(ffmpeg!, a)
    const pb = probeClip(ffmpeg!, b)
    expect(pa).toMatchObject({ video: true, width: 720, height: 1280, audio: true })
    expect(pb).toMatchObject({ video: true, width: 1280, height: 720, audio: false })

    const cards = [
      { text: 'Bayi gajah *nempel terus*', start: 0.2, seconds: 1.5, place: 'atas' as const },
      { text: 'Ini bukunya', start: 2.1, seconds: 1.2, place: 'bawah' as const },
    ]
    const png = await clipFrame(ffmpeg!, b, 0.5, false)
    const jpg = await cartPreview(png, cards, [{ start: 2.2, end: 2.9, text: 'ini dia bukunya' }], 2.5, 3.5, 540)
    expect(jpg.subarray(0, 2).equals(Buffer.from([0xff, 0xd8]))).toBe(true)
    writeFileSync(join(out, 'keranjang-pratinjau.jpg'), jpg)

    const file = join(out, 'keranjang.mp4')
    const seen: number[] = []
    const secs = await encodeCart(ffmpeg!, [
      { file: a, seconds: pa.seconds, audio: pa.audio, hdr: false },
      { file: b, seconds: pb.seconds, audio: pb.audio, hdr: false },
    ], cards, file, p => seen.push(p))
    expect(secs).toBeCloseTo(3.5, 1)
    expect(seen.at(-1)).toBe(1)
    const probe = spawnSync(ffmpeg!, ['-hide_banner', '-i', file], { encoding: 'utf8' }).stderr
    expect(probe).toMatch(/Duration: 00:00:03\.[45]/)
    expect(probe).toMatch(/Video: h264.*1080x1920/)
    expect(probe).toMatch(/30 fps/)
    expect(probe).toMatch(/Audio: aac/)
  }, 120_000)
})
