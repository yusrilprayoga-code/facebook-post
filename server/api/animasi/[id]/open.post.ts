// POST /api/animasi/:id/open: show the animation's folder in hasil-render (hasil-render itself while it has none).
import { existsSync } from 'node:fs'

export default defineEventHandler(async (event) => {
  const rec = await animRecord(String(getRouterParam(event, 'id') ?? ''))
  const view = await animView(rec)
  const target = existsSync(view.folder) ? view.folder : animHasilDir()
  openPath(target)
  return { opened: target }
})
