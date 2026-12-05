// File names for exported posts (the browser download and the copy in output/ use the same name).
import { stripMarks } from './render/text'

export function slugify(s: string): string {
  return s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/** "neotivee-kucing-oren-langsung-ambil-pose-m4k2x1a3f9c2" (no extension). */
export function exportBaseName(pageName: string, headline: string, id: string): string {
  const full = slugify(stripMarks(headline))
  const words = (full.length > 48 ? full.slice(0, 48).replace(/-[^-]*$/, '') : full) || 'post'
  return `${slugify(pageName) || 'post'}-${words}-${id}`
}

/** Local date as YYYY-MM-DD (folder name in output/). */
export function localDay(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}
