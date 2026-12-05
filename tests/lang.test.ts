// The ID/EN switch: a post shows one language, the other waits in `alt` with the user's edits.
import { describe, expect, it } from 'vitest'
import { defaultBrand, defaultTextStyle } from '../shared/brand'
import { applyCopy, postLang, swapLang } from '../shared/copy/lang'
import type { CopyResult, PostDoc } from '../shared/types'

const AI: CopyResult = {
  headlines: ['Gemes Banget! Kucing Oren Ini Langsung *Pasang Pose*', 'Kucing Oren Ini Auto Gaya Pas Lihat Kamera'],
  caption: 'Kucing oren ini langsung pose pas lihat kamera.\n\nKucing kamu gimana?',
  hashtags: ['#neotivee', '#kucing'],
  category: 'hewan',
  label: 'KUCING',
  mode: 'ai',
  lang: 'id',
  other: { lang: 'en', headlines: ['This Orange Cat Strikes a *Perfect Pose*'], caption: 'This cat posed right away.', hashtags: ['#neotivee', '#cat'], label: 'CAT' },
}

function blank(): PostDoc {
  return {
    id: 'p1', createdAt: '', updatedAt: '', source: { kind: 'paste' }, photo: null, templateId: 'klasik', seed: 1,
    knobs: { accent: '#FFC800', logo: 'tr', side: 'left', panel: 0.5, tone: 'light', strip: false, highlight: true },
    headline: '', headlineOptions: [], caption: '', hashtags: [], category: 'umum', label: 'INFO', copyMode: 'offline',
    text: defaultTextStyle(defaultBrand()), credit: '', status: 'draft', notes: [],
  }
}

describe('post language', () => {
  it('a new post shows the first language and keeps the other aside', () => {
    const p = applyCopy(blank(), AI)
    expect(postLang(p)).toBe('id')
    expect(p.headline).toBe(AI.headlines[0])
    expect(p.copyMode).toBe('ai')
    expect(p.alt).toEqual({ lang: 'en', headline: 'This Orange Cat Strikes a *Perfect Pose*', headlineOptions: ['This Orange Cat Strikes a *Perfect Pose*'], caption: 'This cat posed right away.', hashtags: ['#neotivee', '#cat'], label: 'CAT' })
  })

  it('switching back and forth keeps edits in both languages', () => {
    const p = { ...applyCopy(blank(), AI), headline: 'Judul *Editan* Sendiri' }
    const en = swapLang(p)
    expect(postLang(en)).toBe('en')
    expect(en.label).toBe('CAT')
    const en2 = { ...en, caption: 'My own English caption.' }
    const back = swapLang(en2)
    expect(postLang(back)).toBe('id')
    expect(back.headline).toBe('Judul *Editan* Sendiri')
    expect(back.alt?.caption).toBe('My own English caption.')
    expect(swapLang(back).caption).toBe('My own English caption.')
  })

  it('old posts without a language read as Indonesian; `keep` saves their copy as the other language', () => {
    const old = { ...blank(), headline: 'Judul Lama', headlineOptions: ['Judul Lama'], copyMode: 'ai' as const }
    expect(postLang(old)).toBe('id')
    const enFirst: CopyResult = { ...AI, lang: 'en', headlines: AI.other!.headlines, caption: AI.other!.caption, label: 'CAT', other: { ...AI, lang: 'id' } }
    const p = applyCopy(old, enFirst, true)
    expect(postLang(p)).toBe('en')
    expect(p.alt?.headline).toBe('Judul Lama')
    // without keep, the writer's own Indonesian version goes aside
    expect(applyCopy(old, enFirst).alt?.headline).toBe(AI.headlines[0])
  })
})
