// Afiliasi → Hasil: reading TikTok's results downloads (numbers and dates as people write them, headers in
// Indonesian or English, CSV and XLSX), telling which row is which cart video, keeping the numbers, and what the
// results say: totals, what sells, views before and after cart videos, and what the next plan favours.
import { strToU8, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { readCsv, readSheets, readXlsx } from '../server/utils/sheetRead'
import {
  baselineOf, columnOf, findHeader, matchRows, mergeAccount, mergeResults, normalizeResults, overlap, parseDay, parseNumber, readTable, videoIdOf,
} from '../shared/affiliate/import'
import type { MatchItem, VideoRow } from '../shared/affiliate/import'
import type { Candidate } from '../shared/affiliate/planner'
import { planWeek } from '../shared/affiliate/planner'
import { advice, leaderboard, productBonus, totals, trend } from '../shared/affiliate/stats'
import type { ResultItem } from '../shared/affiliate/stats'
import type { AccountDay, ShelfProduct, VideoResults } from '../shared/affiliate/types'

const TODAY = new Date('2026-12-05T10:00:00')

function results(r: Partial<VideoResults>): VideoResults {
  return { views: null, likes: null, comments: null, shares: null, clicks: null, orders: null, commission: null, updatedAt: '', source: 'impor', ...r }
}

describe('numbers and dates as TikTok and spreadsheets write them', () => {
  it('reads counts and rupiah in Indonesian and English ways', () => {
    expect(parseNumber('12.345')).toBe(12345)
    expect(parseNumber('12,345')).toBe(12345)
    expect(parseNumber('1.234.567')).toBe(1234567)
    expect(parseNumber('1,2 rb')).toBe(1200)
    expect(parseNumber('12.3K')).toBe(12300)
    expect(parseNumber('2 jt')).toBe(2000000)
    expect(parseNumber('1,5M')).toBe(1500000)
    expect(parseNumber('Rp 12.500')).toBe(12500)
    expect(parseNumber('Rp12,500.50')).toBe(12500.5)
    expect(parseNumber('1.234,56')).toBe(1234.56)
    expect(parseNumber('0,5')).toBe(0.5)
    expect(parseNumber('1.5')).toBe(1.5)
    expect(parseNumber('-3')).toBe(-3)
    expect(parseNumber('1.5E3')).toBe(1500)
    expect(parseNumber(42)).toBe(42)
    for (const none of ['', '-', '–', 'n/a', 'abc', null, undefined]) expect(parseNumber(none)).toBeNull()
  })

  it('reads days in many forms, and Excel day numbers', () => {
    expect(parseDay('2026-11-28')).toBe('2026-11-28')
    expect(parseDay('2026/11/28 19:30:00')).toBe('2026-11-28')
    expect(parseDay('28/11/2026')).toBe('2026-11-28')
    expect(parseDay('11/28/2026')).toBe('2026-11-28') // day 28 cannot be a month
    expect(parseDay('03/04/2026')).toBe('2026-04-03') // day first, as in Indonesia
    expect(parseDay('28 Nov 2026')).toBe('2026-11-28')
    expect(parseDay('28 Desember 2025')).toBe('2025-12-28')
    expect(parseDay('Nov 28, 2026')).toBe('2026-11-28')
    expect(parseDay('3 Agu 2026')).toBe('2026-08-03')
    expect(parseDay('28 November', TODAY)).toBe('2026-11-28')
    expect(parseDay('Dec 30', TODAY)).toBe('2025-12-30') // later than today this year: last year
    expect(parseDay(46353)).toBe('2026-11-27')
    expect(parseDay('46353.5')).toBe('2026-11-27')
    expect(parseDay('31/02/2026')).toBe('')
    expect(parseDay('kemarin')).toBe('')
  })
})

describe('what a column is', () => {
  it('knows TikTok Studio\'s headers in English and Indonesian', () => {
    const en = ['Video title', 'Video link', 'Post time', 'Total views', 'Total likes', 'Total comments', 'Total shares', 'Average watch time', 'Total play time']
    expect(en.map(columnOf)).toEqual(['title', 'link', 'date', 'views', 'likes', 'comments', 'shares', null, null])
    const id = ['Tanggal', 'Tayangan video', 'Tayangan profil', 'Suka', 'Komentar', 'Dibagikan', 'Pengikut baru', 'Rata-rata waktu tonton']
    expect(id.map(columnOf)).toEqual(['date', 'views', 'profileViews', 'likes', 'comments', 'shares', 'followers', null])
  })

  it('knows TikTok Shop\'s, and leaves rates, money and other ids alone', () => {
    const shop = ['ID Video', 'Nama video', 'Waktu posting', 'Klik produk', 'Pesanan', 'Item terjual', 'Estimasi komisi', 'Tingkat komisi', 'GMV', 'CTR (%)', 'ID Pesanan', 'Product ID', 'Link produk']
    expect(shop.map(columnOf)).toEqual(['videoId', 'title', 'date', 'clicks', 'orders', 'orders', 'commission', null, null, null, null, null, null])
  })

  it('finds the header under a title line, the first column of a meaning winning', () => {
    const rows = [['Data overview', '2026-11-01 - 2026-11-28'], [], ['Date', 'Video views', 'Product views', 'Views'], ['2026-11-01', '10', '2', '9']]
    expect(findHeader(rows)).toEqual({ at: 2, columns: ['date', 'views', null, null] })
    expect(findHeader([['nama', 'alamat'], ['a', 'b']])).toBeNull()
  })
})

describe('reading files', () => {
  it('reads CSV with semicolons, quotes, line breaks in a cell, and a BOM', () => {
    const csv = '﻿Judul video;Penayangan;Suka\r\n"Kucing; oren ""lucu""";"12.300";450\r\n"Baris\ndua";1.200;30\r\n;;\r\n'
    expect(readCsv(csv)).toEqual([['Judul video', 'Penayangan', 'Suka'], ['Kucing; oren "lucu"', '12.300', '450'], ['Baris\ndua', '1.200', '30']])
    expect(readCsv('a,b\n1,2')).toEqual([['a', 'b'], ['1', '2']])
  })

  it('reads every sheet of an XLSX: shared, rich and inline text, numbers, long ids kept exact', () => {
    const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
    const files = {
      'xl/workbook.xml': `<?xml version="1.0"?><workbook xmlns:r="${rel}"><sheets><sheet name="Ringkasan &amp; info" sheetId="1" r:id="rId1"/><sheet name="Content" sheetId="2" r:id="rId2"/></sheets></workbook>`,
      'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Type="x/worksheet" Target="worksheets/sheet1.xml"/><Relationship Target="/xl/worksheets/sheet2.xml" Id="rId2" Type="x/worksheet"/></Relationships>',
      'xl/sharedStrings.xml': '<sst><si><t>Video title</t></si><si><t>Video link</t></si><si><r><t>Total </t></r><r><t>views</t></r></si><si><t xml:space="preserve">Kucing &amp; kardus</t></si><si><t>Tanggal</t></si><si><t>Tayangan video</t></si></sst>',
      'xl/worksheets/sheet1.xml': '<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Ikhtisar</t></is></c></row><row r="2"><c r="A2" t="s"><v>4</v></c><c r="B2" t="s"><v>5</v></c></row><row r="3"><c r="A3"><v>46353</v></c><c r="B3"><v>10200</v></c></row></sheetData></worksheet>',
      'xl/worksheets/sheet2.xml': '<worksheet><cols><col min="1" max="1"/></cols><sheetData>'
        + '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c><c r="D1" t="inlineStr"><is><t>Post time</t></is></c><c r="E1" t="inlineStr"><is><t>Video ID</t></is></c></row>'
        + '<row r="2"><c r="A2" t="s"><v>3</v></c><c r="B2" t="str"><v>https://www.tiktok.com/@neotivee/video/7442000000000000001</v></c><c r="C2"><v>12300</v></c><c r="D2"><v>46353.5</v></c><c r="E2"><v>7442000000000000001</v></c></row>'
        + '<row r="4"><c r="A4" t="inlineStr"><is><t>Tanpa tautan</t></is></c><c r="C4"><v>1.5E3</v></c><c r="D4"/></row>'
        + '</sheetData></worksheet>',
      'docProps/app.xml': '<Properties/>',
    }
    const zip = zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])))
    const sheets = readXlsx(zip)
    expect(sheets.map(s => s.name)).toEqual(['Ringkasan & info', 'Content'])
    expect(sheets[1]!.rows).toEqual([
      ['Video title', 'Video link', 'Total views', 'Post time', 'Video ID'],
      ['Kucing & kardus', 'https://www.tiktok.com/@neotivee/video/7442000000000000001', '12300', 46353.5, '7442000000000000001'],
      ['Tanpa tautan', '', 1500, ''],
    ])
    expect(readSheets(zip)).toHaveLength(2) // told apart from CSV by the zip signature

    const video = readTable(sheets[1]!.rows, TODAY)!
    expect(video.kind).toBe('video')
    expect(video.rows[0]).toEqual({ link: 'https://www.tiktok.com/@neotivee/video/7442000000000000001', videoId: '7442000000000000001', title: 'Kucing & kardus', date: '2026-11-27', values: { views: 12300 } })
    expect(video.rows[1]!.values.views).toBe(1500)
    const account = readTable(sheets[0]!.rows, TODAY)!
    expect(account.kind).toBe('akun')
    expect(account.rows).toEqual([{ date: '2026-11-27', views: 10200, profileViews: null, likes: null, comments: null, shares: null, followers: null }])
  })

  it('reads a UTF-16 CSV, as Excel saves "Unicode text"', () => {
    const text = '﻿Tanggal\tPenayangan video\n2026-11-01\t1.234\n'
    const bytes = new Uint8Array(Buffer.from(text, 'utf16le'))
    const [sheet] = readSheets(bytes)
    expect(sheet!.rows).toEqual([['Tanggal', 'Penayangan video'], ['2026-11-01', '1.234']])
    expect(() => readSheets(new Uint8Array([0, 1, 2, 0, 0, 3]))).toThrow()
  })
})

describe('what a table is', () => {
  it('reads TikTok Studio\'s account overview day by day, skipping the total row', () => {
    const rows = [
      ['Tanggal', 'Tayangan video', 'Tayangan profil', 'Suka', 'Komentar', 'Dibagikan', 'Pengikut baru'],
      ['2026-11-01', '10.200', '320', '900', '41', '12', '15'],
      ['02/11/2026', '9,8 rb', '310', '850', '40', '-', '-3'],
      ['Total', '20.000', '630', '1.750', '81', '12', '12'],
    ]
    const t = readTable(rows, TODAY)!
    expect(t.kind).toBe('akun')
    expect(t.rows).toEqual([
      { date: '2026-11-01', views: 10200, profileViews: 320, likes: 900, comments: 41, shares: 12, followers: 15 },
      { date: '2026-11-02', views: 9800, profileViews: 310, likes: 850, comments: 40, shares: null, followers: -3 },
    ])
  })

  it('reads a TikTok Shop video export', () => {
    const rows = [
      ['ID Video', 'Nama video', 'Waktu posting', 'Klik produk', 'Pesanan', 'Estimasi komisi', 'GMV'],
      ['7442000000000000002', 'Lagi cari mainan kucing interaktif?', '22/11/2026 19:03', '41', '2', 'Rp 12.500', 'Rp 250.000'],
    ]
    const t = readTable(rows, TODAY)!
    expect(t.kind).toBe('video')
    expect(t.columns).toEqual(['videoId', 'title', 'date', 'clicks', 'orders', 'commission'])
    expect(t.rows[0]).toMatchObject({ videoId: '7442000000000000002', date: '2026-11-22', values: { clicks: 41, orders: 2, commission: 12500 } })
  })

  it('reads nothing from a table that is not TikTok\'s', () => {
    expect(readTable([['Nama', 'Alamat'], ['Budi', 'Jakarta']], TODAY)).toBeNull()
    // numbers per date with a video title: per video, not the account
    expect(readTable([['Judul', 'Tanggal', 'Penayangan'], ['A', '2026-11-01', '5']], TODAY)!.kind).toBe('video')
  })
})

describe('which row is which cart video', () => {
  const items: MatchItem[] = [
    { id: 'aaaa1', link: 'https://www.tiktok.com/@neotivee/video/7442000000000000001', caption: 'Lagi cari buku ensiklopedia hewan? Isinya seru.', day: '2026-11-20', postedAt: '2026-11-20T05:00:00.000Z' },
    { id: 'bbbb2', link: '', caption: 'Lagi cari mainan kucing interaktif? Aku coba sendiri bola bulu ini buat si oren. 🛒 Produknya ada di keranjang kuning. #kucing #mainankucing', day: '2026-11-22', postedAt: '' },
    { id: 'cccc3', link: '', caption: 'Lagi cari lampu tidur proyektor bintang? Langit kamarku jadi kayak planetarium sungguhan. #langit #geminid', day: '2026-11-25', postedAt: '2026-11-25T12:00:00.000Z' },
  ]
  const row = (r: Partial<VideoRow>): VideoRow => ({ link: '', videoId: '', title: '', date: '', values: { views: 1 }, ...r })

  it('reads the video id from links and id cells', () => {
    expect(videoIdOf('https://www.tiktok.com/@neotivee/video/7442000000000000001?is_from_webapp=1')).toBe('7442000000000000001')
    expect(videoIdOf('7442000000000000001')).toBe('7442000000000000001')
    expect(videoIdOf('https://vt.tiktok.com/ZSabc/')).toBe('')
  })

  it('matches by link first, then by the caption, even cut short', () => {
    const rows = [
      row({ title: 'something else entirely', link: 'https://www.tiktok.com/@neotivee/video/7442000000000000001' }),
      row({ title: 'Lagi cari mainan kucing interaktif? Aku coba sendiri bola bulu ini buat si oren…' }),
      row({ title: 'Lagi cari lampu tidur proyektor bintang? Langit kamarku jadi kayak planetarium sungguhan.' }),
    ]
    expect(matchRows(rows, items)).toEqual([
      { row: 0, itemId: 'aaaa1', how: 'tautan' },
      { row: 1, itemId: 'bbbb2', how: 'caption' },
      { row: 2, itemId: 'cccc3', how: 'caption' },
    ])
  })

  it('does not take the fact video of the same post, posted the same day, for the cart video', () => {
    const fact = row({ title: 'Kucing oren ini tidur di kardus tiap hari, ternyata ada alasannya #kucing #mainankucing', date: '2026-11-22' })
    expect(overlap(fact.title, items[1]!.caption)).toBeLessThan(0.4)
    expect(matchRows([fact], items)).toEqual([])
    // and a date alone is never enough
    expect(matchRows([row({ title: 'Video lain', date: '2026-11-25' })], items)).toEqual([])
  })

  it('takes a half-similar caption only when it was posted within a day', () => {
    const half = 'lampu tidur proyektor bintang kamar estetik murah'
    expect(matchRows([row({ title: half, date: '2026-11-26' })], items)).toEqual([{ row: 0, itemId: 'cccc3', how: 'caption' }])
    expect(matchRows([row({ title: half, date: '2026-12-03' })], items)).toEqual([])
    expect(matchRows([row({ title: half })], items)).toEqual([])
  })

  it('never gives one video to two rows, nor a row with another video\'s id', () => {
    const cap = 'Lagi cari mainan kucing interaktif? Aku coba sendiri bola bulu ini buat si oren.'
    expect(matchRows([row({ title: cap }), row({ title: cap })], items)).toHaveLength(1)
    const linked = [{ ...items[1]!, link: 'https://www.tiktok.com/@neotivee/video/7442000000000000009' }]
    expect(matchRows([row({ title: cap, videoId: '7442000000000000002' })], linked)).toEqual([])
  })
})

describe('keeping the numbers', () => {
  it('lets an import fill what its file has and keep the rest; typing replaces', () => {
    const studio = mergeResults(null, { views: 12300, likes: 450 }, 'impor', 't1')
    expect(studio).toMatchObject({ views: 12300, likes: 450, clicks: null, source: 'impor', updatedAt: 't1' })
    const shop = mergeResults(studio, { clicks: 41, orders: 2, commission: 12500.5, views: null }, 'impor', 't2')
    expect(shop).toMatchObject({ views: 12300, likes: 450, clicks: 41, orders: 2, commission: 12500.5 })
    const typed = mergeResults(shop, { views: 13000, likes: null }, 'manual', 't3')
    expect(typed).toMatchObject({ views: 13000, likes: null, clicks: 41, source: 'manual' })
    expect(mergeResults(null, { views: -5, orders: 2.6 }, 'impor', 't')).toMatchObject({ views: null, orders: 3 })
    expect(normalizeResults({ views: 'x' })).toBeNull()
    expect(normalizeResults({ views: 12, source: 'manual' })).toMatchObject({ views: 12, source: 'manual' })
  })

  it('merges the account\'s days by date, a newer file winning where it has a number', () => {
    const old: AccountDay[] = [{ date: '2026-11-01', views: 100, profileViews: 5, likes: null, comments: null, shares: null, followers: null }]
    const { days, added } = mergeAccount(old, [
      { date: '2026-11-01', views: 120, profileViews: null, likes: 9, comments: null, shares: null, followers: null },
      { date: '2026-10-31', views: 90, profileViews: null, likes: null, comments: null, shares: null, followers: -2 },
    ])
    expect(added).toBe(1)
    expect(days.map(d => [d.date, d.views, d.profileViews, d.likes, d.followers])).toEqual([['2026-10-31', 90, null, null, -2], ['2026-11-01', 120, 5, 9, null]])
  })

  it('takes the other videos of a Studio file as the baseline, never a shop file', () => {
    const others = [1000, 3000, 2000, 8000].map((v, k) => ({ link: '', videoId: '', title: `v${k}`, date: `2026-11-0${k + 1}`, values: { views: v } }))
    expect(baselineOf(others, ['title', 'views'], 'now')).toEqual({ videos: 4, medianViews: 2500, from: '2026-11-01', to: '2026-11-04', updatedAt: 'now' })
    expect(baselineOf(others, ['title', 'views', 'clicks'], 'now')).toBeNull()
    expect(baselineOf(others.slice(0, 2), ['title', 'views'], 'now')).toBeNull()
  })
})

describe('what the results say', () => {
  const item = (id: string, productId: string, product: string, r: Partial<VideoResults> | null, extra: Partial<ResultItem> = {}): ResultItem => ({
    id, productId, product, format: 'demo', keyword: 'mainan kucing', title: `Video ${id}`, day: '2026-11-20', postedAt: '2026-11-20', results: r ? results(r) : null, ...extra,
  })

  it('adds up the posted videos and ranks what sells', () => {
    const items = [
      item('a', 'p1', 'Bola bulu', { views: 5000, clicks: 50, orders: 2, commission: 12000 }),
      item('b', 'p1', 'Bola bulu', { views: 3000, clicks: 10, orders: 0, commission: 0 }),
      item('c', 'p2', 'Lampu', { views: 20000, clicks: 0, orders: 0 }, { format: 'momen', keyword: 'lampu tidur' }),
      item('d', 'p2', 'Lampu', null),
      item('e', 'p3', 'Buku', { views: 900 }, { postedAt: '' }), // not posted: not counted
    ]
    const t = totals(items)
    expect(t).toMatchObject({ posted: 4, withResults: 3, views: 28000, clicks: 60, orders: 2, commission: 12000 })
    expect(t.known).toEqual({ views: true, clicks: true, orders: true, commission: true })
    const byProduct = leaderboard(items, 'product')
    expect(byProduct.map(r => [r.label, r.videos, r.medianViews, r.orders])).toEqual([['Bola bulu', 2, 4000, 2], ['Lampu', 1, 20000, 0]])
    expect(leaderboard(items, 'format', k => (k === 'demo' ? 'Demo' : k)).map(r => r.label)).toEqual(['Demo', 'momen'])
    expect(leaderboard(items, 'keyword').map(r => r.key)).toEqual(['mainan kucing', 'lampu tidur'])
    expect(totals([]).known.orders).toBe(false)
  })

  it('compares the account\'s daily views before and since the first cart video', () => {
    const days: AccountDay[] = Array.from({ length: 40 }, (_, k) => {
      const date = new Date(Date.UTC(2026, 9, 20 + k)).toISOString().slice(0, 10) // 20 Oct … 28 Nov
      return { date, views: k < 30 ? 1000 : 1300, profileViews: null, likes: null, comments: null, shares: null, followers: null }
    })
    const t = trend(days, ['2026-11-19', '2026-11-19', '2026-11-22T00:00:00'])!
    expect(t.first).toBe('2026-11-19')
    expect(t.before).toBe(1000)
    expect(t.beforeDays).toBe(28)
    expect(t.after).toBe(1300)
    expect(t.afterDays).toBe(10)
    expect(t.days.find(d => d.date === '2026-11-19')!.posts).toBe(2)
    expect(t.days.find(d => d.date === '2026-11-22')!.posts).toBe(1)
    // cart videos older than the data: nothing to compare with
    const late = trend(days.slice(35), ['2026-11-19'])!
    expect(late.before).toBeNull()
    expect(late.after).toBe(1300)
    expect(trend(days.slice(0, 1), [])).toBeNull()
  })

  it('teaches the planner: sold first, clicked sooner, never clicked later', () => {
    const plan = [
      { productId: 'p1', postedAt: 'x', results: results({ views: 5000, clicks: 50, orders: 1 }) },
      { productId: 'p2', postedAt: 'x', results: results({ views: 4000, clicks: 60, orders: 0 }) },
      { productId: 'p3', postedAt: 'x', results: results({ views: 3000, clicks: 0, orders: 0 }) },
      { productId: 'p3', postedAt: 'x', results: results({ views: 2000, clicks: 0, orders: 0 }) },
      { productId: 'p4', postedAt: 'x', results: results({ views: 9000 }) }, // no shop numbers: nothing to say
      { productId: 'p5', postedAt: '', results: results({ orders: 3 }) }, // not posted
    ]
    const b = productBonus(plan)
    expect(Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v.score]))).toEqual({ p1: 2, p2: 1, p3: -1 })
    expect(b.p2!.why).toContain('1,5% penonton klik')
  })

  it('plans a product that sold before an equally fitting one', () => {
    const cand = (id: string): Candidate => ({ postId: id, text: 'kucing oren lucu', createdAt: '2026-12-01T00:00:00Z', topic: 'kucing', sensitive: false, busy: false })
    const shelf = (id: string, name: string): ShelfProduct => ({ id, name, search: '', keywords: [], topics: ['kucing'], format: '', why: '', bridge: '', caution: '', createdAt: '' })
    const opts = { count: 1, start: '2026-12-06', now: TODAY }
    const products = [shelf('aaaa', 'Tongkat bulu'), shelf('bbbb', 'Bola bulu')]
    expect(planWeek([cand('post01')], products, opts)[0]!.productId).toBe('aaaa')
    expect(planWeek([cand('post01')], products, { ...opts, bonus: { bbbb: { score: 2 } } })[0]!.productId).toBe('bbbb')
    expect(planWeek([cand('post01')], products, opts)[0]).toMatchObject({ link: '', results: null })
  })

  it('says it plainly', () => {
    const items = [
      item('a', 'p1', 'Bola bulu', { views: 5000, clicks: 50, orders: 2 }),
      item('b', 'p1', 'Bola bulu', { views: 3000 }),
    ]
    const days: AccountDay[] = ['2026-11-18', '2026-11-19', '2026-11-20', '2026-11-21'].map((date, k) => ({ date, views: k < 2 ? 1000 : 1100, profileViews: null, likes: null, comments: null, shares: null, followers: null }))
    const tips = advice(items, trend(days, ['2026-11-20']), { videos: 30, medianViews: 4200, from: '', to: '', updatedAt: '' }, productBonus(items.map(i => ({ ...i, results: i.results }))), () => 'Bola bulu')
    expect(tips.join('\n')).toContain('Bola bulu: sudah 2 pesanan. Rencana berikutnya mendahulukan produk ini.')
    expect(tips.join('\n')).toContain('median 4.000 view, video lainmu 4.200: penonton tidak kabur')
    expect(tips.join('\n')).toContain('rata-rata 1.100 per hari, sebelumnya 1.000 (+10%). Datanya baru 2 hari')
    expect(advice([], null, null, {}, () => '')[0]).toContain('Belum ada video yang ditandai diposting')
  })
})
