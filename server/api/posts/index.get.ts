// GET /api/posts[?status=draft,siap]: all posts, newest first.
import type { PostStatus } from '../../../shared/types'

export default defineEventHandler(async (event) => {
  const posts = await readPosts()
  const q = getQuery(event)
  const want = typeof q.status === 'string' && q.status ? new Set(q.status.split(',') as PostStatus[]) : null
  return want ? posts.filter(p => want.has(p.status)) : posts
})
