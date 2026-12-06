// POST /api/posts/:id/export?size=hd|4k[&sizes=4k,hd]
//   body: the PNG itself (content-type image/png), or JSON { png?: 'data:image/png;base64,...' }
// Saves output/<date>/<page>-<judul>-<id>.png (HD) or ...-4k.png (4K) and the caption next to it (.txt), marks
// the post "diekspor". The editor sends the PNG it rendered (exactly what was on screen, at the size asked);
// without one the server renders it at that size. `sizes` names every size of this export: a file of this post in
// a size it leaves out is removed, so output/ never holds a 4K file older than the HD one next to it.
import { mkdir, unlink, writeFile } from 'node:fs/promises'
import { join, resolve, sep } from 'node:path'
import { fullCaption } from '../../../../shared/copy'
import { exportBaseName, localDay } from '../../../../shared/files'
import { exportSuffix, exportWidth } from '../../../../shared/render/export'
import type { ExportFile } from '../../../../shared/render/export'
import { getTemplate } from '../../../../shared/templates'

const MAX = 80 * 1024 * 1024 // a 4K PNG is 5–30 MB (the more detail in the photo, the bigger)

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id') ?? ''
  const post = postOr404(await getPost(id))
  const brand = await readBrand()
  const query = getQuery(event)
  const file: ExportFile = query.size === '4k' ? '4k' : 'hd'
  const sizes = String(query.sizes ?? '').split(',').filter((s): s is ExportFile => s === 'hd' || s === '4k')

  let png: Buffer | null = null
  let renderedBy: 'editor' | 'server' = 'editor'
  if ((getRequestHeader(event, 'content-type') ?? '').startsWith('image/png')) {
    if (Number(getRequestHeader(event, 'content-length') || 0) > MAX) throw createError({ statusCode: 413, message: 'PNG lebih dari 80 MB.' })
    png = (await readRawBody(event, false)) ?? Buffer.alloc(0)
  } else {
    const body = (await readBody<{ png?: string } | null>(event)) ?? {}
    if (body.png) {
      const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(body.png)
      png = m ? Buffer.from(m[1] as string, 'base64') : Buffer.alloc(0)
    }
  }
  if (png) {
    if (sniffImage(png) !== 'png') throw createError({ statusCode: 400, message: 'Data PNG dari editor rusak; coba ekspor lagi.' })
  } else {
    png = await renderPostPng(post, exportWidth(file, getTemplate(post.templateId).size), brand)
    renderedBy = 'server'
  }

  const out = resolve(studioPaths().output)
  const day = localDay()
  const base = exportBaseName(brand.pageName, post.headline, post.id)
  const dir = join(out, day)
  await mkdir(dir, { recursive: true })
  const pngPath = join(dir, `${base}${exportSuffix(file)}.png`)
  const txtPath = join(dir, `${base}.txt`)
  const caption = fullCaption(post)
  await writeFile(pngPath, png)
  await writeFile(txtPath, `${caption}\n`, 'utf8')

  // the sizes this export does not make go (an earlier export in that size shows an older post)
  if (sizes.length) {
    for (const f of ['hd', '4k'] as const) {
      if (!sizes.includes(f)) await unlink(join(dir, `${base}${exportSuffix(f)}.png`)).catch(() => undefined)
    }
  }

  // an earlier export of this post under another name or date is replaced (both sizes), not kept twice; the other
  // size of this same export stays
  const rel = `${day}/${base}${exportSuffix(file)}.png`
  const stem = (f: string) => f.replace(/(-4k)?\.png$/, '')
  if (post.exportedFile && stem(post.exportedFile) !== `${day}/${base}`) {
    const prev = resolve(out, stem(post.exportedFile))
    if (prev.startsWith(out + sep)) {
      for (const ext of ['.png', '-4k.png', '.txt']) await unlink(`${prev}${ext}`).catch(() => undefined)
    }
  }

  const saved = await updatePost(id, p => ({ ...p, exportedFile: rel, status: p.status === 'diunggah' ? 'diunggah' : 'diekspor' }))
  return { post: saved, file: pngPath, captionFile: txtPath, relative: rel, renderedBy, caption, size: file, bytes: png.length }
})
