// POST /api/import
//   JSON { url, text? }                     -> fetch the picture behind a link (Facebook photo, news page, image URL)
//   JSON { imageUrl, url?, text?, alt?, author?, site? }
//                                           -> a photo the user's browser showed ("Kirim ke Studio" bookmark, /kirim)
//   multipart file=<image> [url] [text] [author] [site] [kind=upload|paste] -> a saved or pasted picture
// Returns the new draft post (photo area found, headline options + caption written, template chosen by rotation).
import { textFromAlt } from '../../shared/bookmarklet'
import type { ImportInput } from '../utils/pipeline'
import { downloadImageFrom, SourceError } from '../utils/source'

interface JsonBody {
  url?: string
  text?: string
  imageUrl?: string
  alt?: string
  author?: string
  site?: string
}

function cleanUrl(raw: string | undefined): string | undefined {
  const s = raw?.trim()
  if (!s) return undefined
  try {
    const u = new URL(s)
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.toString() : undefined
  } catch {
    return undefined
  }
}

/** One line of at most `max` characters, or undefined. */
const clip = (s: unknown, max: number) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, max) : '') || undefined

export default defineEventHandler(async (event) => {
  const type = getRequestHeader(event, 'content-type') ?? ''
  let input: ImportInput
  let imageUrl: string | undefined

  if (type.includes('multipart/form-data')) {
    const parts = (await readMultipartFormData(event)) ?? []
    const field = (name: string) => parts.find(p => p.name === name && !p.filename)?.data.toString('utf8').trim() || undefined
    const file = parts.find(p => p.name === 'file' && p.data?.length)
    if (!file) throw createError({ statusCode: 400, message: 'Tidak ada gambar yang terkirim.' })
    if (file.data.length > 30 * 1024 * 1024) throw createError({ statusCode: 413, message: 'Gambar lebih dari 30 MB.' })
    input = {
      file: { data: file.data, name: file.filename },
      kind: field('kind') === 'paste' ? 'paste' : 'upload',
      text: field('text')?.slice(0, 4000),
      url: cleanUrl(field('url')),
      author: clip(field('author'), 80),
      site: clip(field('site'), 80),
    }
  } else {
    const body = await readBody<JsonBody | null>(event)
    imageUrl = typeof body?.imageUrl === 'string' ? body.imageUrl.trim() : undefined
    if (imageUrl) {
      if (imageUrl.length > 4000) throw createError({ statusCode: 400, message: 'Alamat foto terlalu panjang.' })
      // the photo is downloaded below; the post link is only kept as the source
      const text = (typeof body?.text === 'string' ? body.text.trim() : '') || textFromAlt(typeof body?.alt === 'string' ? body.alt : '')
      input = {
        kind: 'link',
        url: cleanUrl(body?.url),
        text: text.slice(0, 4000) || undefined,
        author: clip(body?.author, 80),
        site: clip(body?.site, 80),
      }
    } else {
      const url = body?.url?.trim()
      if (!url) throw createError({ statusCode: 400, message: 'Tempel link postingan, atau upload / tempel gambarnya.' })
      input = { url, text: body?.text?.trim().slice(0, 4000) || undefined }
    }
  }

  try {
    if (imageUrl) input.file = { data: await downloadImageFrom(imageUrl), name: 'kirim' }
    return await importPost(input)
  } catch (err) {
    if (err instanceof SourceError) throw createError({ statusCode: 422, message: err.message })
    if (err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
      throw createError({ statusCode: 504, message: 'Halaman terlalu lama merespons. Coba lagi, atau upload gambarnya.' })
    }
    if (err instanceof TypeError && /fetch failed/i.test(err.message)) {
      throw createError({ statusCode: 502, message: 'Tidak bisa terhubung ke situs itu (cek internet atau linknya).' })
    }
    throw err
  }
})
