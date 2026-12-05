// Server-side render of a post (export without the browser, GET /api/posts/:id/render).
import { stripMarks } from '../../shared/render/text'
import type { Brand, PostDoc } from '../../shared/types'

export async function renderPostPng(post: PostDoc, width = 1080, brandIn?: Brand): Promise<Buffer> {
  registerFonts(studioPaths().fonts)
  const brand = brandIn ?? (await readBrand())
  const photoBuf = post.photo ? await readMedia(post.photo.mediaId) : null
  const photo = photoBuf ? await decodeImage(photoBuf) : null
  const logoBuf = brand.logo.mode === 'image' && brand.logo.mediaId ? await readMedia(brand.logo.mediaId) : null
  const logo = logoBuf ? await decodeImage(logoBuf) : null
  return renderPng(post, brand, photo, logo, width)
}

export function postOr404(post: PostDoc | undefined): PostDoc {
  if (!post) throw createError({ statusCode: 404, message: 'Post tidak ditemukan (mungkin sudah dihapus).' })
  return post
}

/** One line for lists and logs. */
export function postTitle(post: PostDoc): string {
  return stripMarks(post.headline).replace(/\s+/g, ' ').trim() || '(tanpa judul)'
}
