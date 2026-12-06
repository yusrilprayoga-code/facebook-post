// GET /api/animasi/:id/file/:name[?dl=1]: a file of a finished animation in hasil-render/<id>/ (the video with byte
// ranges, so the player can seek), only one its folder lists.
const TYPES: Record<string, string> = {
  mp4: 'video/mp4',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  srt: 'text/plain; charset=utf-8',
  md: 'text/markdown; charset=utf-8',
  txt: 'text/plain; charset=utf-8',
}

export default defineEventHandler(async (event) => {
  const { abs, file } = await animFile(String(getRouterParam(event, 'id') ?? ''), decodeURIComponent(String(getRouterParam(event, 'name') ?? '')))
  const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
  if (getQuery(event).dl) setResponseHeader(event, 'content-disposition', `attachment; filename="${file.name.replace(/"/g, '')}"`)
  return sendFileRanged(event, abs, TYPES[ext] ?? 'application/octet-stream')
})
