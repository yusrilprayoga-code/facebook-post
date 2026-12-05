// The AI services that can write headlines & captions, and the models offered for each in Pengaturan.
// Model IDs checked on 5 Dec 2026: Gemini on aistudio.google.com/docs/models, NVIDIA on
// integrate.api.nvidia.com/v1/models + build.nvidia.com. Any other ID can be set with NUXT_GEMINI_MODEL /
// NUXT_NVIDIA_MODEL or in data/brand.json (aiModels).
import type { AiProvider } from './types'

export const AI_PROVIDERS: { id: AiProvider; label: string; by: string }[] = [
  { id: 'claude', label: 'Claude', by: 'Anthropic' },
  { id: 'gemini', label: 'Gemini', by: 'Google' },
  { id: 'nvidia', label: 'NVIDIA', by: 'build.nvidia.com' },
]

/** "auto" tries the services in this order and uses the first one that has a key. */
export const AUTO_ORDER: AiProvider[] = ['claude', 'gemini', 'nvidia']

export interface AiModelOption { id: string; label: string; note?: string }

export const AI_MODELS: Record<AiProvider, AiModelOption[]> = {
  claude: [
    { id: 'claude-opus-5-5', label: 'Claude Opus 5.5' },
  ],
  // speeds measured on 5 Dec 2026 with one picture + OCR text (free-tier key)
  gemini: [
    { id: 'gemini-3.6-flash', label: 'Gemini 3.6 Flash', note: '±4 detik per post' },
    { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite', note: 'paling cepat, ±3 detik' },
    { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash', note: 'terbaru, tapi ±50 detik per post' },
  ],
  nvidia: [
    { id: 'mistralai/mistral-large-4-1t-a52b', label: 'Mistral Large 4', note: '160+ bahasa' },
    { id: 'nvidia/nemotron-3.5-super-vl-120b-a12b', label: 'Nemotron 3.5 Super VL', note: 'JSON paling rapi, terkuat di bahasa Inggris' },
    { id: 'moonshotai/kimi-k3.1-pro', label: 'Kimi K3.1 Pro', note: 'selalu berpikir dulu, lebih lambat' },
    { id: 'z-ai/glm-5.3-flash', label: 'GLM-5.3 Flash' },
  ],
}

export function providerLabel(p: AiProvider | null | undefined): string {
  return AI_PROVIDERS.find(x => x.id === p)?.label ?? 'AI'
}

export function isAiProvider(v: unknown): v is AiProvider {
  return v === 'claude' || v === 'gemini' || v === 'nvidia'
}

/** Model IDs are letters, digits and . _ - : / (NVIDIA uses vendor/model). */
export function cleanModelId(v: unknown): string {
  const s = typeof v === 'string' ? v.trim() : ''
  return /^[\w.:/-]{1,120}$/.test(s) && !s.includes('..') ? s : ''
}
