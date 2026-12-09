// DELETE /api/animasi/vo?post=<id>: take the voice-over out of the post's form.
export default defineEventHandler(async (event) => {
  await removeDraftVo(String(getQuery(event).post ?? ''))
  return { ok: true }
})
