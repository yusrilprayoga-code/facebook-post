// GET /api/posts/:id/render[?w=540]: the post rendered on the server (PNG). The editor renders in the
// browser; this is for scripts, checks and exports without a browser.
export default defineEventHandler(async (event) => {
  const post = postOr404(await getPost(getRouterParam(event, 'id') ?? ''))
  const w = Math.max(120, Math.min(2160, Math.round(Number(getQuery(event).w) || 1080)))
  const png = await renderPostPng(post, w)
  setResponseHeaders(event, { 'content-type': 'image/png', 'cache-control': 'no-store' })
  return png
})
