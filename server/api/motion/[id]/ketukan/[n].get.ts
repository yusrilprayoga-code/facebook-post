// GET /api/motion/:id/ketukan/:n: the picture Claude Code checked for beat n before the full render
// (hasil-render/<id>/data/pratinjau/ketukan-NN.jpg).
import { readFile } from 'node:fs/promises'

export default defineEventHandler(async (event) => {
  const f = await motionBeatFrame(String(getRouterParam(event, 'id') ?? ''), Number(getRouterParam(event, 'n')))
  setResponseHeader(event, 'content-type', 'image/jpeg')
  setResponseHeader(event, 'cache-control', 'no-store')
  return readFile(f)
})
