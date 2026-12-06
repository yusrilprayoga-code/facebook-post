// Reads a downloaded results file into rows of cells: CSV (comma, semicolon or tab; UTF-8 or UTF-16) or XLSX (each
// sheet, in workbook order). Only what tables need: text and numbers, no formulas or styles. XLSX numbers come
// as numbers, except whole ones, which stay text so a 19-digit video id is not rounded.
import { strFromU8, unzipSync } from 'fflate'

export type SheetCell = string | number
export interface Sheet {
  name: string
  rows: SheetCell[][]
}

/** CSV text into rows; the delimiter is the one used most in the first lines. */
export function readCsv(text: string): string[][] {
  const t = text.replace(/^﻿/, '')
  const head = t.slice(0, 4000)
  const delim = [',', ';', '\t'].map(d => ({ d, n: head.split(d).length })).sort((a, b) => b.n - a.n)[0]?.d ?? ','
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < t.length; i++) {
    const ch = t[i] as string
    if (quoted) {
      if (ch !== '"') cell += ch
      else if (t[i + 1] === '"') {
        cell += '"'
        i++
      } else quoted = false
    } else if (ch === '"' && !cell.trim()) {
      quoted = true
      cell = ''
    } else if (ch === delim) {
      row.push(cell)
      cell = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && t[i + 1] === '\n') i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else cell += ch
  }
  if (cell || row.length) {
    row.push(cell)
    rows.push(row)
  }
  return rows.filter(r => r.some(c => c.trim()))
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'' }

function unxml(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, e: string) => {
    if (e[0] !== '#') return ENTITIES[e.toLowerCase()] ?? all
    const code = e[1] === 'x' || e[1] === 'X' ? Number.parseInt(e.slice(2), 16) : Number.parseInt(e.slice(1), 10)
    return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ''
  })
}

const attr = (tag: string, name: string) => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1] ?? ''

/** "AB12" → 27 (the column, from 0). */
function columnIndex(ref: string): number {
  let n = 0
  for (const ch of ref.replace(/\d+$/, '').toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64)
  return n - 1
}

const runs = (xml: string) => [...xml.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map(m => unxml(m[1] as string)).join('')

function sheetRows(xml: string, shared: string[]): SheetCell[][] {
  const rows: SheetCell[][] = []
  for (const r of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const row: SheetCell[] = []
    for (const c of (r[1] as string).matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const tag = c[1] as string
      const inner = c[2] ?? ''
      const ref = attr(tag, 'r')
      const col = ref ? columnIndex(ref) : row.length
      if (col < 0 || col > 500) continue
      const type = attr(tag, 't')
      const v = unxml(/<v>([\s\S]*?)<\/v>/.exec(inner)?.[1] ?? '')
      let value: SheetCell
      if (type === 'inlineStr') value = runs(inner)
      else if (type === 's') value = shared[Number(v)] ?? ''
      else if (type === 'str' || type === 'e') value = v
      else if (type === 'b') value = v === '1' ? 'TRUE' : 'FALSE'
      else value = v === '' || /^-?\d+$/.test(v) ? v : Number.isFinite(Number(v)) ? Number(v) : v
      row[col] = value
    }
    rows.push(Array.from(row, x => x ?? ''))
  }
  return rows
}

/** Every sheet of an XLSX workbook, in the workbook's order. */
export function readXlsx(bytes: Uint8Array): Sheet[] {
  const files = unzipSync(bytes, { filter: f => f.name.startsWith('xl/') && f.originalSize < 60 * 1024 * 1024 })
  const text = (path: string) => (files[path] ? strFromU8(files[path] as Uint8Array) : '')
  const shared = [...text('xl/sharedStrings.xml').matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map(m => runs(m[1] as string))
  const rels = new Map([...text('xl/_rels/workbook.xml.rels').matchAll(/<Relationship\b[^>]*>/g)].map(m => [attr(m[0], 'Id'), attr(m[0], 'Target')]))
  const sheets: Sheet[] = []
  for (const m of text('xl/workbook.xml').matchAll(/<sheet\b[^>]*>/g)) {
    const target = rels.get(attr(m[0], 'r:id')) ?? ''
    const path = target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`
    const xml = text(path)
    if (xml) sheets.push({ name: unxml(attr(m[0], 'name')), rows: sheetRows(xml, shared) })
  }
  if (!sheets.length) throw new Error('XLSX tanpa lembar data')
  return sheets
}

/** The sheets of a file: XLSX by its zip signature, else CSV text (UTF-16 when it starts with that mark). */
export function readSheets(bytes: Uint8Array): Sheet[] {
  if (bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04) return readXlsx(bytes)
  const utf16 = bytes[0] === 0xff && bytes[1] === 0xfe
  const text = new TextDecoder(utf16 ? 'utf-16le' : 'utf-8').decode(bytes)
  if (text.includes('\u0000')) throw new Error('bukan teks')
  return [{ name: '', rows: readCsv(text) }]
}
