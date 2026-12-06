// Response shapes of the studio API that the pages use.
import type { AiProvider, Brand, PostDoc, PostStatus } from './types'
import type { VideoDoc, VideoRender } from './video/types'

/** GET /api/video/:id */
export interface VideoState {
  post: PostDoc // for a sky event: a stand-in post
  video: VideoDoc
  saved: boolean // false = a fresh offline plan, not stored yet
  moment: MomentInfo | null // a sky event instead of a post
  tools: { ffmpeg: boolean; toneMap: boolean; ai: boolean; aiLabel: string }
  job: VideoJobInfo | null // a render of this plan that is still running
}

export interface MomentInfo {
  id: string
  title: string
  when: string
  until: string // YYYY-MM-DD
  summary: string
  sources: Array<{ label: string; url: string }>
}

/** A render job (POST /api/video/:id/render, GET /api/video/job/:job). */
export interface VideoJobInfo {
  id: string
  postId: string
  kind: 'fakta' | 'keranjang'
  state: 'antri' | 'render' | 'selesai' | 'gagal'
  progress: number
  error?: string
  result?: VideoRender
}

export interface VideoSummary { mode: VideoDoc['mode']; scenes: number; renders: number; product: string; chosen: number; clips: number; cartRenders: number }

/** GET /api/video */
export interface VideoList {
  posts: PostDoc[]
  videos: Record<string, VideoSummary> // by post or moment id
  moments: MomentInfo[] // sky events still ahead
  tools: { ffmpeg: boolean }
}

export interface StudioStatus {
  ai: {
    credentials: boolean // the chosen service (or, on auto, any service) has a key
    enabled: boolean // brand setting "AI" is on
    choice: Brand['aiProvider']
    provider: AiProvider | null // the service the next AI call will use
    label: string // its display name
    model: string // the model it will use
    effort: string
    ready: Record<AiProvider, boolean> // which services have a key
    defaults: Record<AiProvider, string> // default model per service (nuxt.config / env)
  }
  paths: { data: string; output: string }
  counts: { total: number; draft: number; exported: number; uploaded: number }
}

export interface ExportResult {
  post: PostDoc
  file: string
  captionFile: string
  relative: string
  renderedBy: 'editor' | 'server'
  caption: string
  size: 'hd' | '4k'
  bytes: number
}

export interface RotationInfo {
  total: number
  enabled: string[]
  counts: Record<string, number>
  recent: Array<{ id: string; templateId: string; accent: string; status: PostStatus; createdAt: string }>
  preview: Array<{ templateId: string; accent: string }>
}
