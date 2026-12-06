// Shapes shared by the editor (browser), the server (import, storage) and the tests.
import type { DesignDoc } from './render/design'
import type { ExportSize } from './render/export'

export interface Rect { x: number; y: number; w: number; h: number }

export type Corner = 'tl' | 'tr'
export type Side = 'left' | 'right'
export type Tone = 'light' | 'dark'

/** Per-post design knobs. The rotation engine picks them (seeded) and the post keeps them, so it re-renders identically. */
export interface VariantKnobs {
  accent: string // highlight / accent colour
  logo: Corner // which top corner carries the logo
  side: Side // side of the vertical page address
  panel: number // 0..1, each template maps it to its own panel size range
  tone: Tone // light or dark panel (templates that offer both)
  strip: boolean // thin photo strip under the panel (the classic look)
  highlight: boolean // colour the *marked* words
}

export interface PhotoState {
  mediaId: string
  width: number
  height: number
  region: Rect // usable photo area in source pixels (caption panel and borders cut off)
  focus: { x: number; y: number } // centre of interest, 0..1 inside region
  zoom: number // 1 = just covers the frame; > 1 = closer
}

export interface TextStyle {
  font: string // font family (shared/fonts.ts)
  weight: number
  scale: number // multiplies the template's text size, 0.7..1.3
  uppercase: boolean | null // null = template default
}

export type PostStatus = 'draft' | 'siap' | 'diekspor' | 'diunggah'

export interface PostSource {
  kind: 'link' | 'upload' | 'paste'
  url?: string
  site?: string // og:site_name or host
  author?: string // page / account name when known
  text?: string // post text (og:description)
  ocr?: string // text read from the caption panel of the picture
}

export interface PostDoc {
  id: string
  createdAt: string
  updatedAt: string
  source: PostSource
  photo: PhotoState | null
  templateId: string
  seed: number
  knobs: VariantKnobs
  headline: string // *word* = highlighted, a line break = forced break
  headlineOptions: string[]
  caption: string
  hashtags: string[]
  category: string
  label: string // small tag some templates show (UNIK, INFO, ...)
  copyMode: 'offline' | 'ai'
  translatedFrom?: string // the copy is a translation of the source text, from this language (Inggris, Jepang…)
  lang?: CopyLang // language of headline, options, caption, hashtags and label (missing = 'id')
  alt?: CopyAlt | null // the same copy in the other language, for the ID/EN switch
  text: TextStyle
  credit: string // '' = no credit line
  status: PostStatus
  exportedFile?: string
  notes: string[] // what the pipeline did or could not do
  design?: DesignDoc | null // free editing ("Edit bebas"): the picture's own layers instead of the template's
}

export type CopyLang = 'id' | 'en'

/** Headline options, caption, hashtags and label in one language. */
export interface LangCopy {
  lang: CopyLang
  headlines: string[]
  caption: string
  hashtags: string[]
  label: string
}

/** A post's copy in its other language, kept so the editor can switch back and forth without losing edits. */
export interface CopyAlt {
  lang: CopyLang
  headline: string
  headlineOptions: string[]
  caption: string
  hashtags: string[]
  label: string
}

export interface LogoSetting { mode: 'text' | 'image'; text: string; mediaId?: string }
export interface TemplateSetting { enabled: boolean; weight: number }

export interface Brand {
  pageName: string // neotivee
  pageUrl: string // facebook.com/neotivee
  logo: LogoSetting
  palette: string[] // accent colours the rotation may use
  hashtags: string[] // always added (#neotivee)
  emoji: boolean
  copyLang: CopyLang // the language new posts start in (with AI the other one is written too)
  autoTranslate: boolean // a description in another language is translated on import (needs AI)
  exportSize: ExportSize // the files an export makes: HD (1080×1350), 4K (3072×3840) or both
  ctas: string[] // own call-to-action lines, mixed with the built-in ones
  credit: { enabled: boolean; prefix: string }
  templates: Record<string, TemplateSetting>
  font: string // default headline font
  ai: 'auto' | 'off' // write copy with AI when a service has a key
  aiProvider: 'auto' | AiProvider // which service; auto = the first one with a key (Claude, Gemini, NVIDIA)
  aiModels: Partial<Record<AiProvider, string>> // model per service; missing = the default from nuxt.config / env
}

export type AiProvider = 'claude' | 'gemini' | 'nvidia'

/** What the copy writer returns (offline engine or Claude). */
export interface CopyResult {
  headlines: string[]
  caption: string
  hashtags: string[]
  category: string
  label: string
  mode: 'offline' | 'ai'
  lang: CopyLang // the language of the fields above
  other?: LangCopy // the same copy in the other language (the AI writes both)
}

/** RGBA pixels, as from getImageData. */
export interface PixelData {
  width: number
  height: number
  data: Uint8ClampedArray | Uint8Array
}

export interface Detection {
  region: Rect // photo area (source pixels)
  panel: Rect | null // caption panel, if one was found
  panelColor: string | null
  panelSide: 'top' | 'bottom' | null
}
