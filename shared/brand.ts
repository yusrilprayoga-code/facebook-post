// Brand defaults (neotivee) and the default text style of new posts.
import { AI_PROVIDERS, cleanModelId, isAiProvider } from './ai'
import { DEFAULT_FONT, fontWeights } from './fonts'
import { isExportSize } from './render/export'
import { TEMPLATES } from './templates'
import type { Brand, TemplateSetting, TextStyle } from './types'

export const DEFAULT_PALETTE = ['#FFC800', '#FF3B30', '#1E6BFF', '#00B37A', '#FF7A00']

export function defaultBrand(): Brand {
  return {
    pageName: 'neotivee',
    pageUrl: 'facebook.com/neotivee',
    logo: { mode: 'text', text: 'neotive' },
    palette: [...DEFAULT_PALETTE],
    hashtags: ['#neotivee'],
    emoji: true,
    copyLang: 'id',
    autoTranslate: true,
    exportSize: 'both',
    ctas: [],
    credit: { enabled: false, prefix: 'Foto:' },
    templates: Object.fromEntries(TEMPLATES.map(t => [t.id, { enabled: true, weight: t.defaultWeight }])),
    font: DEFAULT_FONT,
    ai: 'auto',
    aiProvider: 'auto',
    aiModels: {},
  }
}

/** Fill in anything missing (older brand.json, new templates). */
export function normalizeBrand(raw: Partial<Brand> | null | undefined): Brand {
  const d = defaultBrand()
  if (!raw || typeof raw !== 'object') return d
  const templates: Record<string, TemplateSetting> = { ...d.templates }
  for (const t of TEMPLATES) {
    const r = raw.templates?.[t.id]
    if (r) templates[t.id] = { enabled: r.enabled !== false, weight: Math.max(0, Math.min(10, Number(r.weight) || 0)) }
  }
  const palette = Array.isArray(raw.palette) ? raw.palette.filter(c => /^#[0-9a-f]{6}$/i.test(c)) : d.palette
  return {
    pageName: (raw.pageName ?? d.pageName).trim() || d.pageName,
    pageUrl: (raw.pageUrl ?? d.pageUrl).trim() || d.pageUrl,
    logo: {
      mode: raw.logo?.mode === 'image' && raw.logo.mediaId ? 'image' : 'text',
      text: (raw.logo?.text ?? d.logo.text).trim() || d.logo.text,
      mediaId: raw.logo?.mediaId,
    },
    palette: palette.length ? palette : d.palette,
    hashtags: Array.isArray(raw.hashtags) ? raw.hashtags.map(normalizeTag).filter(Boolean) : d.hashtags,
    emoji: raw.emoji ?? d.emoji,
    copyLang: raw.copyLang === 'en' ? 'en' : 'id',
    autoTranslate: raw.autoTranslate !== false,
    exportSize: isExportSize(raw.exportSize) ? raw.exportSize : d.exportSize,
    ctas: Array.isArray(raw.ctas) ? raw.ctas.map(s => String(s).trim()).filter(Boolean) : d.ctas,
    credit: { enabled: raw.credit?.enabled ?? d.credit.enabled, prefix: raw.credit?.prefix ?? d.credit.prefix },
    templates,
    font: raw.font ?? d.font,
    ai: raw.ai === 'off' ? 'off' : 'auto',
    aiProvider: isAiProvider(raw.aiProvider) ? raw.aiProvider : 'auto',
    aiModels: Object.fromEntries(
      AI_PROVIDERS.map(p => [p.id, cleanModelId(raw.aiModels?.[p.id])] as const).filter(([, m]) => m),
    ),
  }
}

export function normalizeTag(tag: string): string {
  const t = String(tag).trim().replace(/^#+/, '').replace(/[^\p{L}\p{N}_]/gu, '')
  return t ? `#${t.toLowerCase()}` : ''
}

/**
 * The headline weight defaults to the heaviest cut: "Montserrat + Bold" in Canva is the older, heavier
 * Montserrat, which matches today's Montserrat Black (900) side by side (tests/render.test.ts, _banding-klasik.png).
 */
export function defaultTextStyle(brand: Brand): TextStyle {
  const font = brand.font || DEFAULT_FONT
  const weights = fontWeights(font)
  return { font, weight: weights[weights.length - 1] ?? 400, scale: 1, uppercase: null }
}
