// GET /api/video: the posts, the sky events still ahead, which of them already have a plan or finished videos,
// and whether ffmpeg is there.
import type { VideoList } from '../../../shared/api'

export default defineEventHandler(async (): Promise<VideoList> => {
  const posts = await readPosts()
  return { posts, videos: await videoSummaries(posts), moments: upcomingMoments(), tools: { ffmpeg: !!findFfmpeg() } }
})
