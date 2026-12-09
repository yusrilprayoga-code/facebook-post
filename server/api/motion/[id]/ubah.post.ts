// POST /api/motion/:id/ubah { change }: the creator wants a different plan; the first pass goes into the queue again
// with what to change.
import type { MotionView } from '../../../../shared/motion'

export default defineEventHandler(async (event): Promise<MotionView> => {
  const body = (await readBody<{ change?: string } | null>(event)) ?? {}
  return reviseMotion(String(getRouterParam(event, 'id') ?? ''), body.change)
})
