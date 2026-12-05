// DELETE /api/posts/:id: remove the post and its stored photo. Files already exported to output/ stay.
export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id') ?? ''
  const { post, rest } = await withPostsLock(async () => {
    const posts = await readPosts()
    const post = postOr404(posts.find(p => p.id === id))
    const rest = posts.filter(p => p.id !== id)
    await writePosts(rest)
    return { post, rest }
  })
  const mediaId = post.photo?.mediaId
  if (mediaId && !rest.some(p => p.photo?.mediaId === mediaId)) await removeMedia(mediaId)
  return { ok: true, id }
})
