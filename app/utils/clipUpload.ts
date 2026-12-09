import type { VideoDoc } from '~~/shared/video/types'

/**
 * Adds one piece of the creator's own footage to a video. The file is streamed as the request body (no form
 * encoding, so a big clip never sits in memory), with upload progress from 0 to 1. Resolves with the video plan.
 */
export function uploadClipFile(videoId: string, file: File, onProgress: (p: number) => void): Promise<VideoDoc> {
  return putFile<VideoDoc>(`/api/video/${encodeURIComponent(videoId)}/clip?name=${encodeURIComponent(file.name)}`, file, onProgress)
}
