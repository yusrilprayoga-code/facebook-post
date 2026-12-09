// DELETE /api/motion/:id: take back a request nobody works on (waiting in the queue, or a plan waiting for approval),
// or forget one that is gone from the queue without a result.
export default defineEventHandler(async (event) => {
  await cancelMotion(String(getRouterParam(event, 'id') ?? ''))
  return { ok: true }
})
