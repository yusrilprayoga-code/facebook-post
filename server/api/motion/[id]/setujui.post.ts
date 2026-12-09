// POST /api/motion/:id/setujui { change? }: the creator approves the state list on the beat grid (with an optional
// last change); the second pass (code, one frame per beat, render) goes into the queue.
import type { MotionView } from '../../../../shared/motion'

export default defineEventHandler(async (event): Promise<MotionView> => {
  const body = (await readBody<{ change?: string } | null>(event)) ?? {}
  return approveMotion(String(getRouterParam(event, 'id') ?? ''), body.change)
})
