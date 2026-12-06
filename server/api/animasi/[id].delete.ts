// DELETE /api/animasi/:id: take back a request nobody has started (it leaves the queue), or forget one that is gone
// from the queue without a result.
export default defineEventHandler(async (event) => {
  await cancelAnimation(String(getRouterParam(event, 'id') ?? ''))
  return { ok: true }
})
