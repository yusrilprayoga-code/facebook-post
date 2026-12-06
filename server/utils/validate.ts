// What the editor may change on a post (PUT /api/posts/:id). Everything else is owned by the server.
import { z } from 'zod'
import { normalizeTag } from '../../shared/brand'
import { FONT_FAMILIES } from '../../shared/fonts'
import { normalizeDesign } from '../../shared/render/design'
import { TEMPLATES } from '../../shared/templates'
import type { PostDoc } from '../../shared/types'

const Hex = z.string().regex(/^#[0-9a-f]{6}$/i)
const Unit = z.number().min(0).max(1)

export const KnobsSchema = z.object({
  accent: Hex,
  logo: z.enum(['tl', 'tr']),
  side: z.enum(['left', 'right']),
  panel: Unit,
  tone: z.enum(['light', 'dark']),
  strip: z.boolean(),
  highlight: z.boolean(),
})

export const PostPatchSchema = z.object({
  templateId: z.string().refine(id => TEMPLATES.some(t => t.id === id), 'Template tidak dikenal').optional(),
  knobs: KnobsSchema.optional(),
  headline: z.string().max(500).optional(),
  headlineOptions: z.array(z.string().max(500)).max(16).optional(),
  caption: z.string().max(8000).optional(),
  hashtags: z.array(z.string().max(80)).max(30).optional(),
  label: z.string().max(24).optional(),
  category: z.string().max(40).optional(),
  credit: z.string().max(140).optional(),
  status: z.enum(['draft', 'siap', 'diekspor', 'diunggah']).optional(),
  text: z
    .object({
      font: z.string().refine(f => FONT_FAMILIES.some(d => d.family === f), 'Font tidak dikenal'),
      weight: z.number().int().min(100).max(900),
      scale: z.number().min(0.6).max(1.4),
      uppercase: z.boolean().nullable(),
    })
    .optional(),
  photo: z
    .object({
      region: z.object({ x: z.number(), y: z.number(), w: z.number().positive(), h: z.number().positive() }).optional(),
      focus: z.object({ x: Unit, y: Unit }).optional(),
      zoom: z.number().min(1).max(6).optional(),
    })
    .optional(),
  // corrected source text (e.g. when OCR misread the picture), used by "tulis ulang"
  source: z.object({ text: z.string().max(8000).optional(), ocr: z.string().max(8000).optional() }).optional(),
  // free editing: the picture's own layers (cleaned by normalizeDesign), or null for the template again
  design: z.unknown().optional(),
})

export type PostPatch = z.infer<typeof PostPatchSchema>

export function parsePatch(body: unknown): PostPatch {
  const r = PostPatchSchema.safeParse(body)
  if (!r.success) {
    const first = r.error.issues[0]
    throw createError({ statusCode: 400, message: `Data tidak valid${first ? ` (${first.path.join('.')}: ${first.message})` : ''}.` })
  }
  return r.data
}

export function applyPatch(p: PostDoc, patch: PostPatch): PostDoc {
  const next: PostDoc = { ...p }
  if (patch.templateId) next.templateId = patch.templateId
  if (patch.knobs) next.knobs = patch.knobs
  if (patch.headline !== undefined) next.headline = patch.headline
  if (patch.headlineOptions) next.headlineOptions = patch.headlineOptions
  if (patch.caption !== undefined) next.caption = patch.caption
  if (patch.hashtags) next.hashtags = [...new Set(patch.hashtags.map(normalizeTag).filter(Boolean))]
  if (patch.label !== undefined) next.label = patch.label.trim().toUpperCase()
  if (patch.category !== undefined) next.category = patch.category
  if (patch.credit !== undefined) next.credit = patch.credit
  if (patch.status) next.status = patch.status
  if (patch.text) next.text = patch.text
  if (patch.design !== undefined) next.design = patch.design === null ? null : normalizeDesign(patch.design)
  if (patch.source) {
    next.source = { ...p.source }
    if (patch.source.text !== undefined) next.source.text = patch.source.text.trim() || undefined
    if (patch.source.ocr !== undefined) next.source.ocr = patch.source.ocr.trim() || undefined
  }
  if (patch.photo && p.photo) {
    const ph = { ...p.photo }
    if (patch.photo.region) {
      // keep the region inside the picture and at least 32 px
      const x = Math.max(0, Math.min(ph.width - 32, Math.round(patch.photo.region.x)))
      const y = Math.max(0, Math.min(ph.height - 32, Math.round(patch.photo.region.y)))
      ph.region = {
        x,
        y,
        w: Math.max(32, Math.min(ph.width - x, Math.round(patch.photo.region.w))),
        h: Math.max(32, Math.min(ph.height - y, Math.round(patch.photo.region.h))),
      }
    }
    if (patch.photo.focus) ph.focus = patch.photo.focus
    if (patch.photo.zoom !== undefined) ph.zoom = patch.photo.zoom
    next.photo = ph
  }
  return next
}
