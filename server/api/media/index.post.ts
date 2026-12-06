// POST /api/media (multipart file=<png/jpg/webp/gif>): a picture for free editing ("Edit bebas" → Gambar), kept in
// data/media like imported photos. Answers its id and size, so the editor can place it at its own shape.
export default defineEventHandler(async (event): Promise<{ id: string; width: number; height: number }> => {
  const parts = (await readMultipartFormData(event)) ?? []
  const file = parts.find(p => p.name === 'file' && p.data?.length)
  if (!file) throw createError({ statusCode: 400, message: 'Pilih file gambar.' })
  if (file.data.length > 15 * 1024 * 1024) throw createError({ statusCode: 413, message: 'Gambar lebih dari 15 MB.' })
  const ext = sniffImage(file.data)
  if (!ext) throw createError({ statusCode: 415, message: 'Gambar harus PNG, JPG, WEBP, atau GIF.' })
  let size: { width: number; height: number }
  try {
    const img = await decodeImage(file.data)
    size = { width: img.width, height: img.height }
  } catch {
    throw createError({ statusCode: 415, message: 'File gambar tidak bisa dibaca.' })
  }
  const id = await saveMedia(file.data, ext)
  return { id, ...size }
})
