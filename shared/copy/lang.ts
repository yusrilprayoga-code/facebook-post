// Which language a post's copy is in, and switching between Indonesian and English.
// The editor shows one language at a time; the other one waits in `alt`, edits included.
import type { CopyAlt, CopyLang, CopyResult, LangCopy, PostDoc } from '../types'

export const LANGS: { id: CopyLang; short: string; label: string }[] = [
  { id: 'id', short: 'ID', label: 'Indonesia (santai)' },
  { id: 'en', short: 'EN', label: 'English' },
]

export const postLang = (p: Pick<PostDoc, 'lang'>): CopyLang => p.lang ?? 'id'
export const langName = (l: CopyLang): string => (l === 'en' ? 'Inggris' : 'Indonesia')

/** The post's current copy, packed to wait in `alt`. */
export function currentAlt(p: PostDoc): CopyAlt {
  return { lang: postLang(p), headline: p.headline, headlineOptions: p.headlineOptions, caption: p.caption, hashtags: p.hashtags, label: p.label }
}

function altOf(c: LangCopy): CopyAlt {
  return { lang: c.lang, headline: c.headlines[0] ?? '', headlineOptions: c.headlines, caption: c.caption, hashtags: c.hashtags, label: c.label }
}

/** Show the copy waiting in `alt`; the current one takes its place. */
export function swapLang(p: PostDoc): PostDoc {
  const a = p.alt
  if (!a) return p
  return { ...p, lang: a.lang, headline: a.headline, headlineOptions: a.headlineOptions, caption: a.caption, hashtags: a.hashtags, label: a.label, alt: currentAlt(p) }
}

/**
 * Put freshly written copy on the post (headlines, caption, hashtags, label). The other language comes from the
 * writer when it wrote one; with `keep`, the post's current copy stays as the other language instead (it may
 * hold the user's edits).
 */
export function applyCopy(p: PostDoc, copy: CopyResult, keep = false): PostDoc {
  const cur = currentAlt(p)
  const alt = keep && cur.lang !== copy.lang ? cur : copy.other && copy.other.lang !== copy.lang ? altOf(copy.other) : null
  return {
    ...p,
    copyMode: copy.mode,
    lang: copy.lang,
    headlineOptions: copy.headlines,
    headline: copy.headlines[0] ?? p.headline,
    caption: copy.caption,
    hashtags: copy.hashtags,
    category: copy.category,
    label: copy.label,
    alt,
  }
}
