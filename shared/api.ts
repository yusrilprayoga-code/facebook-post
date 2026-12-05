// Response shapes of the studio API that the pages use.
import type { AiProvider, Brand, PostDoc, PostStatus } from './types'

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
}

export interface RotationInfo {
  total: number
  enabled: string[]
  counts: Record<string, number>
  recent: Array<{ id: string; templateId: string; accent: string; status: PostStatus; createdAt: string }>
  preview: Array<{ templateId: string; accent: string }>
}
