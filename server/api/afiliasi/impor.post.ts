// POST /api/afiliasi/impor?name=data.xlsx: a results file (the body is the file) from TikTok Studio ("Unduh data":
// each video, or the account day by day) or from TikTok Shop's affiliate data (product clicks, orders, commission).
// Every sheet that reads as one of those is used. Per-video rows go to the cart videos of the plan they are (by
// link, else by caption), which are marked posted if they were not yet; the other videos in the file tell what a
// normal video of the account does. The account's days are kept to compare views before and after cart videos.
import { COLUMN_LABELS, baselineOf, matchRows, mergeAccount, mergeResults, readTable } from '../../../shared/affiliate/import'
import type { MatchItem, Table } from '../../../shared/affiliate/import'
import type { AffiliateState, ImportReport } from '../../../shared/affiliate/types'

const MAX = 15 * 1024 * 1024

export default defineEventHandler(async (event): Promise<{ state: AffiliateState; reports: ImportReport[] }> => {
  const name = String(getQuery(event).name ?? 'data').replace(/[\\/]/g, '_').slice(0, 120)
  const tooBig = () => createError({ statusCode: 413, message: 'File lebih dari 15 MB. Unduh rentang tanggal yang lebih pendek.' })
  if (Number(getRequestHeader(event, 'content-length') || 0) > MAX) throw tooBig()
  const body = await readRawBody(event, false)
  if (!body?.length) throw createError({ statusCode: 400, message: 'Filenya kosong.' })
  if (body.length > MAX) throw tooBig()

  let sheets: ReturnType<typeof readSheets>
  try {
    sheets = readSheets(new Uint8Array(body))
  } catch {
    throw createError({ statusCode: 415, message: 'File ini bukan CSV atau XLSX yang bisa dibaca. Unduh ulang dari TikTok Studio sebagai CSV atau XLSX.' })
  }
  const today = new Date()
  const tables = sheets.map(s => ({ sheet: s.name, table: readTable(s.rows, today) })).filter((t): t is { sheet: string; table: Table } => !!t.table)
  if (!tables.length) {
    const headers = sheets.flatMap(s => (s.rows.find(r => r.some(c => String(c).trim())) ?? []).map(c => String(c).trim())).filter(Boolean).slice(0, 10)
    throw createError({
      statusCode: 422,
      message: `Kolomnya tidak dikenali${headers.length ? ` (${headers.join(', ')})` : ''}. Pakai file dari TikTok Studio (Analitik → Unduh data) atau ekspor data afiliasi dari TikTok Shop.`,
    })
  }

  // the cart videos that can have results, with the captions the studio wrote for them
  const current = await affiliateState()
  const targets: MatchItem[] = current.plan
    .filter(i => !i.missing && (i.status === 'diposting' || i.status === 'siap'))
    .map(i => ({ id: i.id, link: i.link, caption: i.caption, day: i.day, postedAt: i.postedAt }))
  const titles = new Map(current.plan.map(i => [i.id, i.title]))

  const reports = await withAffiliateLock(async () => {
    const data = await readAffiliate()
    const now = new Date().toISOString()
    const out: ImportReport[] = []
    for (const { sheet, table } of tables) {
      const report: ImportReport = { kind: table.kind, file: name, sheet, rows: table.rows.length, fields: table.columns.map(c => COLUMN_LABELS[c]), matched: [], others: 0, days: null }
      if (table.kind === 'akun') {
        const { days, added } = mergeAccount(data.account, table.rows)
        data.account = days
        const dates = table.rows.map(r => r.date).sort()
        report.days = { count: table.rows.length, from: dates[0] ?? '', to: dates[dates.length - 1] ?? '', added }
      } else {
        const matches = matchRows(table.rows, targets.filter(t => data.plan.some(i => i.id === t.id)))
        for (const m of matches) {
          const item = data.plan.find(i => i.id === m.itemId)
          const row = table.rows[m.row]
          if (!item || !row) continue
          item.results = mergeResults(item.results, row.values, 'impor', now)
          if (!item.link) item.link = cleanVideoLink(row.link)
          const marked = !item.postedAt
          if (marked) item.postedAt = row.date ? new Date(`${row.date}T12:00:00`).toISOString() : now
          report.matched.push({ itemId: item.id, title: titles.get(item.id) ?? '', how: m.how, views: item.results.views, marked })
        }
        const used = new Set(matches.map(m => m.row))
        const others = table.rows.filter((_, k) => !used.has(k))
        report.others = others.length
        const base = baselineOf(others, table.columns, now)
        if (base) data.baseline = base
      }
      out.push(report)
    }
    await writeAffiliate(data)
    return out
  })
  return { state: await affiliateState(), reports }
})
