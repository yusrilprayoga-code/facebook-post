import type { VideoDoc } from '~~/shared/video/types'

/**
 * Adds one piece of the creator's own footage to a video. The file is streamed as the request body (no form
 * encoding, so a big clip never sits in memory), with upload progress from 0 to 1. Resolves with the video plan.
 */
export function uploadClipFile(videoId: string, file: File, onProgress: (p: number) => void): Promise<VideoDoc> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', `/api/video/${encodeURIComponent(videoId)}/clip?name=${encodeURIComponent(file.name)}`)
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded / e.total)
    }
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) return resolve(JSON.parse(xhr.responseText) as VideoDoc)
      let msg = `Upload gagal (HTTP ${xhr.status}).`
      try {
        msg = (JSON.parse(xhr.responseText) as { message?: string }).message || msg
      } catch {}
      reject(new Error(msg))
    }
    xhr.onerror = () => reject(new Error('Upload gagal: koneksi ke studio terputus.'))
    xhr.send(file)
  })
}
