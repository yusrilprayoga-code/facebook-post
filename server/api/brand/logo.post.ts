// POST /api/brand/logo (multipart file=<png/jpg/webp>): use a picture as the logo.
// A PNG with a transparent background looks best.
export default defineEventHandler(async (event) => {
  const parts = (await readMultipartFormData(event)) ?? []
  const file = parts.find(p => p.name === 'file' && p.data?.length)
  if (!file) throw createError({ statusCode: 400, message: 'Pilih file logo.' })
  const ext = sniffImage(file.data)
  if (!ext || ext === 'gif') throw createError({ statusCode: 415, message: 'Logo harus PNG, JPG, atau WEBP.' })
  if (file.data.length > 8 * 1024 * 1024) throw createError({ statusCode: 413, message: 'File logo lebih dari 8 MB.' })
  try {
    await decodeImage(file.data)
  } catch {
    throw createError({ statusCode: 415, message: 'File logo tidak bisa dibaca.' })
  }
  const mediaId = await saveMedia(file.data, ext)
  const cur = await readBrand()
  const old = cur.logo.mediaId
  const saved = await writeBrand({ ...cur, logo: { mode: 'image', text: cur.logo.text, mediaId } })
  if (old && old !== mediaId) await removeMedia(old)
  return saved
})
