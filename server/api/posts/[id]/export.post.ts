// POST /api/posts/:id/export { png?: 'data:image/png;base64,...' }
// Saves output/<date>/<page>-<judul>-<id>.png and the caption next to it (.txt), marks the post "diekspor".
// The editor sends the PNG it rendered (exactly what was on screen); without one the server renders it.
import { mkdir, unlink, writeFile } from 'node:fs/promises'
import { join, resolve, sep } from 'node:path'
import { fullCaption } from '../../../../shared/copy'
import { exportBaseName, localDay } from '../../../../shared/files'
import { getTemplate } from '../../../../shared/templates'

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id') ?? ''
  const body = (await readBody<{ png?: string } | null>(event)) ?? {}
  const post = postOr404(await getPost(id))
  const brand = await readBrand()

  let png: Buffer
  let renderedBy: 'editor' | 'server' = 'editor'
  if (body.png) {
    const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(body.png)
    png = m ? Buffer.from(m[1] as string, 'base64') : Buffer.alloc(0)
    if (sniffImage(png) !== 'png') throw createError({ statusCode: 400, message: 'Data PNG dari editor rusak; coba ekspor lagi.' })
  } else {
    png = await renderPostPng(post, getTemplate(post.templateId).size.w, brand)
    renderedBy = 'server'
  }

  const out = resolve(studioPaths().output)
  const day = localDay()
  const base = exportBaseName(brand.pageName, post.headline, post.id)
  const dir = join(out, day)
  await mkdir(dir, { recursive: true })
  const pngPath = join(dir, `${base}.png`)
  const txtPath = join(dir, `${base}.txt`)
  const caption = fullCaption(post)
  await writeFile(pngPath, png)
  await writeFile(txtPath, `${caption}\n`, 'utf8')

  // an earlier export of this post under another name or date is replaced, not kept twice
  const rel = `${day}/${base}.png`
  if (post.exportedFile && post.exportedFile !== rel) {
    const prev = resolve(out, post.exportedFile)
    if (prev.startsWith(out + sep) && prev.endsWith('.png')) {
      await unlink(prev).catch(() => undefined)
      await unlink(prev.replace(/\.png$/, '.txt')).catch(() => undefined)
    }
  }

  const saved = await updatePost(id, p => ({ ...p, exportedFile: rel, status: p.status === 'diunggah' ? 'diunggah' : 'diekspor' }))
  return { post: saved, file: pngPath, captionFile: txtPath, relative: rel, renderedBy, caption }
})
