// POST /api/posts/:id/detect { mode: 'auto' | 'full' | 'focus' }: find the photo area again (see pipeline.redetect).
export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id') ?? ''
  const body = (await readBody<{ mode?: string } | null>(event)) ?? {}
  const mode = body.mode === 'full' || body.mode === 'focus' ? body.mode : 'auto'
  const photo = await redetect(postOr404(await getPost(id)), mode)
  return updatePost(id, p => ({ ...p, photo }))
})
