// The Afiliasi menu: which post goes with which product from the shelf, the week's schedule, product suggestions
// from the creator's own topics, the search keyword in the filming script, and renders that queue one at a time.
import { describe, expect, it } from 'vitest'
import { addDays, candidateOf, fitScore, isoDay, planWeek, suggestProducts } from '../shared/affiliate/planner'
import { assignTakes, takeOrder } from '../shared/affiliate/session'
import type { ShelfProduct } from '../shared/affiliate/types'
import { defaultBrand } from '../shared/brand'
import type { PostDoc } from '../shared/types'
import { newVideoDoc, normalizeIdea, normalizeShoot } from '../shared/video/plan'
import { offlineShoot } from '../shared/video/shoot'
import { getVideoJob, startVideoJob } from '../server/utils/videoEncode'

const brand = defaultBrand()

function post(id: string, headline: string, caption = '', createdAt = '2026-12-01T00:00:00.000Z'): PostDoc {
  return { id, headline, caption, createdAt, source: { kind: 'upload' }, headlineOptions: [], label: '', credit: '', lang: 'id' } as unknown as PostDoc
}

function product(p: Partial<ShelfProduct> & Pick<ShelfProduct, 'id' | 'name'>): ShelfProduct {
  return { search: '', keywords: [], topics: [], format: '', why: '', bridge: '', caution: '', createdAt: '', ...p }
}

const KUCING_TIKUS = post('mxkucingtikus1', 'Kucing Oren dan Tikus Kecil Ini Membuat Internet Tak Percaya Setelah Ketahuan Tidur Bersama')
const KUCING_KUDA = post('mxkucingkuda01', 'Kucing Ini Menjadikan Punggung Kuda sebagai Kasur Pribadinya untuk Tidur Siang')
const ANJING = post('mxanjingbadai1', 'Pria Ini Memasukkan 300 Anjing ke Dalam Rumahnya Demi Menyelamatkan Mereka dari Badai')
const PUDU = post('mxpudurusa001', 'Mengenal Pudu, Rusa Terkecil di Dunia yang Tingginya Hanya Setara Tumpukan 4 Apel')
const PESAWAT = post('mxpesawat0001', 'Pria Ini Selamat dari Kecelakaan Pesawat, Lalu Mengetahui Dirinya Menang Lotre')

const MAINAN = product({ id: 'mainan01', name: 'Mainan tikus untuk kucing', search: 'mainan kucing', keywords: ['mainan tikus kucing'], topics: ['kucing'] })
const KASUR = product({ id: 'kasur001', name: 'Kasur kucing donat', search: 'kasur kucing', keywords: ['kasur kucing'], topics: ['kucing'], format: 'review' })
const BUKU = product({ id: 'bukuhwn1', name: 'Buku ensiklopedia hewan', search: 'buku ensiklopedia hewan anak', keywords: ['ensiklopedia hewan'], topics: ['satwa'] })

describe('pairing posts with the shelf', () => {
  it('scores a product by its topic and by its own words in the post', () => {
    const c = candidateOf(KUCING_TIKUS)
    expect(c.topic).toBe('kucing')
    const fit = fitScore(c, MAINAN)
    expect(fit.topic).toBe(true)
    expect(fit.hits).toEqual(expect.arrayContaining(['tikus', 'kucing']))
    expect(fit.score).toBe(5)
    expect(fitScore(candidateOf(PUDU), MAINAN).score).toBe(0)
  })

  it('plans one post per video, each product at most twice, one video a day from the start', () => {
    const cands = [KUCING_TIKUS, KUCING_KUDA, ANJING, PUDU, PESAWAT, post('mxkucing00003', 'Anak Kucing Ini Belajar Berjalan Lagi')].map(p => candidateOf(p))
    const plan = planWeek(cands, [MAINAN, KASUR, BUKU], { count: 7, start: '2026-12-07', now: new Date('2026-12-05') })
    expect(new Set(plan.map(i => i.postId)).size).toBe(plan.length)
    for (const id of ['mainan01', 'kasur001']) expect(plan.filter(i => i.productId === id).length).toBeLessThanOrEqual(2)
    // the cat posts go to the cat products, the pudu to the book; the plane crash and the dogs fit nothing on the shelf
    expect(plan.find(i => i.postId === 'mxkucingtikus1')?.productId).toBe('mainan01')
    expect(plan.find(i => i.postId === 'mxpudurusa001')?.productId).toBe('bukuhwn1')
    expect(plan.some(i => i.postId === 'mxpesawat0001')).toBe(false)
    expect(plan.map(i => i.day)).toEqual(plan.map((_, n) => addDays('2026-12-07', n)))
    // the keyword is what buyers search; the format follows the product (or is guessed from its name)
    const tikus = plan.find(i => i.postId === 'mxkucingtikus1')!
    expect(tikus.keyword).toBe('mainan kucing')
    expect(tikus.format).toBe('demo')
    expect(plan.find(i => i.productId === 'kasur001')?.format).toBe('review')
    expect(plan.find(i => i.productId === 'bukuhwn1')?.format).toBe('jawab')
  })

  it('leaves out sad topics and posts already in use, and doubles up past seven', () => {
    const sad = candidateOf(post('mxkucingsedih', 'Kucing Ini Jadi Korban Banjir Bandang dan Tewas'))
    expect(sad.sensitive).toBe(true)
    const busy = { ...candidateOf(KUCING_KUDA), busy: true }
    expect(planWeek([sad, busy], [MAINAN, KASUR], { count: 7, start: '2026-12-07' })).toEqual([])
    const many = Array.from({ length: 14 }, (_, n) => candidateOf(post(`mxkucingbanyak${n}`, `Kucing Lucu Nomor ${n} Ini Suka Tidur di Kasur`)))
    const shelf = Array.from({ length: 7 }, (_, n) => product({ id: `produk0${n}`, name: `Kasur kucing model ${n}`, topics: ['kucing'] }))
    const plan = planWeek(many, shelf, { count: 14, start: '2026-12-07' })
    expect(plan).toHaveLength(14)
    expect(plan.filter(i => i.day === '2026-12-07')).toHaveLength(2)
    expect(plan.at(-1)!.day).toBe('2026-12-13')
  })

  it('suggests products from the topics of the creator\'s own posts, not those on the shelf', () => {
    const cands = [KUCING_TIKUS, KUCING_KUDA, PUDU].map(p => candidateOf(p))
    const s = suggestProducts(cands, [product({ id: 'adaaja01', name: 'Mainan kucing interaktif' })])
    expect(s[0]!.topics).toEqual(['kucing']) // the most common topic first
    expect(s.some(p => p.name === 'Mainan kucing interaktif')).toBe(false)
    expect(s.some(p => p.topics[0] === 'satwa')).toBe(true)
    expect(s.every(p => p.search && p.keywords.length)).toBe(true)
  })

  it('posts a sky event first, before its date passes', () => {
    const cat = candidateOf(KUCING_TIKUS)
    const sky = { ...candidateOf(post('momen-geminid-2026', 'Catat Tanggalnya: Hujan Meteor Geminid', 'bintang meteor langit malam')), until: '2026-12-14' }
    const lamp = product({ id: 'lampu001', name: 'Lampu kepala mode merah', topics: ['langit'] })
    const plan = planWeek([cat, sky], [MAINAN, lamp], { count: 7, start: '2026-12-07' })
    expect(plan.map(i => i.postId)).toEqual(['momen-geminid-2026', 'mxkucingtikus1'])
    expect(plan[0]!.day).toBe('2026-12-07')
  })

  it('counts days in the local calendar', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02')
    expect(isoDay(new Date(2026, 11, 5))).toBe('2026-12-05')
  })
})

describe('the search keyword in the filming script', () => {
  const doc = newVideoDoc(KUCING_TIKUS, brand)

  it('is said first, shown first and leads the caption', () => {
    const s = offlineShoot(doc, { format: 'demo', keyword: 'mainan kucing' })
    expect(s.keyword).toBe('mainan kucing')
    expect(s.shots[0]!.say.startsWith('Lagi cari mainan kucing?')).toBe(true)
    expect(s.shots[0]!.text).toBe('Cari *mainan kucing*?')
    expect(s.caption.startsWith('Mainan kucing: ')).toBe(true)
    const none = offlineShoot(doc, { format: 'demo' })
    expect(none.keyword).toBe('')
    expect(none.shots[0]!.say.startsWith('Lagi cari')).toBe(false)
  })

  it('follows the viewer\'s question when answering one', () => {
    const s = offlineShoot(doc, { format: 'jawab', keyword: 'buku hewan anak', question: 'Kok bisa akur?' })
    expect(s.shots[0]!.say).toContain('Kok bisa akur?')
    expect(s.shots[1]!.say.startsWith('Buat yang lagi cari buku hewan anak:')).toBe(true)
    expect(s.shots[2]!.text).toBe('*buku hewan anak*')
  })

  it('survives a stored plan', () => {
    expect(normalizeShoot({ keyword: '  mainan kucing 🐱 ' } as never).keyword).toBe('mainan kucing')
    expect(normalizeIdea({ product: 'Kasur kucing', fromShelf: 'kasur001' })?.fromShelf).toBe('kasur001')
    expect(normalizeIdea({ product: 'Kasur kucing', fromShelf: '../x' })?.fromShelf).toBeUndefined()
  })
})

describe('the filming session\'s files', () => {
  it('puts the files back in filming order: phone numbering, numbers as numbers', () => {
    const files = [
      { name: 'IMG_0012.MOV', lastModified: 5 },
      { name: 'IMG_0007.MOV', lastModified: 9 },
      { name: 'img_0100.mov', lastModified: 1 },
      { name: 'IMG_0009.MOV', lastModified: 3 },
      { name: 'VID_2.mp4', lastModified: 2 },
      { name: 'VID_2.mp4', lastModified: 1 }, // same name (two folders): the older first
    ]
    expect(takeOrder(files).map(f => `${f.name}@${f.lastModified}`)).toEqual([
      'IMG_0007.MOV@9', 'IMG_0009.MOV@3', 'IMG_0012.MOV@5', 'img_0100.mov@1', 'VID_2.mp4@1', 'VID_2.mp4@2',
    ])
    expect(files[0]!.name).toBe('IMG_0012.MOV') // the list given is left as it was
  })

  it('shares the files out over the session\'s videos', () => {
    const shots = [4, 3, 5] // three videos and the shots of their scripts
    // one file per video, and fewer files than videos
    expect(assignTakes(3, shots)).toEqual([0, 1, 2])
    expect(assignTakes(2, shots)).toEqual([0, 1])
    // one file per shot
    expect(assignTakes(12, shots)).toEqual([0, 0, 0, 0, 1, 1, 1, 2, 2, 2, 2, 2])
    // anything else: in order, in even runs
    expect(assignTakes(6, shots)).toEqual([0, 0, 1, 1, 2, 2])
    expect(assignTakes(7, shots)).toEqual([0, 0, 0, 1, 1, 2, 2])
    expect(assignTakes(2, [])).toEqual([-1, -1])
  })

  it('never gives a video more files than it can hold', () => {
    // 20 files over 2 videos, at most 8 each: the rest are left out
    const to = assignTakes(20, [3, 3], 8)
    expect(to.filter(i => i === 0)).toHaveLength(8)
    expect(to.filter(i => i === 1)).toHaveLength(8)
    expect(to.filter(i => i === -1)).toHaveLength(4)
    // a video that already has 7 takes only one more
    expect(assignTakes(4, [2, 2], 8, [7, 0])).toEqual([0, -1, 1, 1])
  })
})

describe('render queue', () => {
  it('runs renders one after another, the later ones waiting their turn', async () => {
    const order: string[] = []
    let release: () => void = () => undefined
    const gate = new Promise<void>(r => (release = r))
    const fake = (name: string, wait?: Promise<void>) => async () => {
      order.push(`${name}:start`)
      if (wait) await wait
      order.push(`${name}:end`)
      return { file: `${name}.mp4`, script: `${name}.txt`, createdAt: '', seconds: 1, frames: 12, bytes: 1 }
    }
    const a = startVideoJob('mxantri000001', 'keranjang', fake('a', gate))
    const b = startVideoJob('mxantri000002', 'keranjang', fake('b'))
    expect(b.state).toBe('antri')
    await new Promise(r => setTimeout(r, 10))
    expect(getVideoJob(a.id)?.state).toBe('render')
    expect(getVideoJob(b.id)?.state).toBe('antri')
    release()
    await new Promise(r => setTimeout(r, 10))
    expect(order).toEqual(['a:start', 'a:end', 'b:start', 'b:end'])
    expect(getVideoJob(b.id)?.state).toBe('selesai')
    expect(getVideoJob(b.id)?.result?.file).toBe('b.mp4')
  })
})
