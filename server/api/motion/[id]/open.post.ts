// POST /api/motion/:id/open: show the motion video's folder in hasil-render (hasil-render itself while it has none).
import { existsSync } from 'node:fs'

export default defineEventHandler(async (event) => {
  const rec = await motionRecord(String(getRouterParam(event, 'id') ?? ''))
  const view = await motionView(rec)
  const target = existsSync(view.folder) ? view.folder : animHasilDir()
  openPath(target)
  return { opened: target }
})
