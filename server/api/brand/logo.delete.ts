// DELETE /api/brand/logo: back to the text logo.
export default defineEventHandler(async () => {
  const cur = await readBrand()
  const old = cur.logo.mediaId
  const saved = await writeBrand({ ...cur, logo: { mode: 'text', text: cur.logo.text } })
  if (old) await removeMedia(old)
  return saved
})
