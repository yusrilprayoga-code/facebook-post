// The AI writers for Gemini and NVIDIA against a local mock of their APIs: what the studio sends (key header,
// picture, JSON schema, per-model settings) and how it reads the answers (thought parts, <think>, ``` fences,
// errors). Real keys are not needed; the request shapes follow the docs read on 5 Dec 2026.
import { createServer } from 'node:http'
import type { IncomingMessage, Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { loadImage } from '@napi-rs/canvas'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { AiHttpError, aiCopy, aiCopyWithFallback, aiErrorText, fallbackPlan, isPassingError, parseCopyJson, planAi } from '../server/utils/ai'
import type { AiConfig, AiPlan } from '../server/utils/ai'
import { defaultBrand, normalizeBrand } from '../shared/brand'
import { fixture } from './helpers'

const ANSWER = {
  headlines: ['Sadar Kamera, Kucing Oren Ini Langsung Pasang Pose Terbaik', 'Gemes Banget! Kucing Oren Ini Udah Tahu Cara Gaya di Depan Kamera'],
  caption: 'Kucing oren ini langsung pose begitu lihat kamera.\n\nKucing kamu suka difoto juga nggak? #kucing #lucu',
  hashtags: ['#kucing', 'lucu'],
  label: 'kucing',
  headlines_en: ['This Orange Cat Strikes a *Perfect Pose* the Moment It Sees the Camera', 'Camera-Ready! This Orange Cat Knows Exactly How to Pose'],
  caption_en: 'This orange cat struck a pose the second it noticed the camera.\n\nDoes your cat love photos too? #cat',
  hashtags_en: ['#cat', '#cute'],
  label_en: 'cat',
  category: 'hewan',
}

interface Seen { url: string; headers: IncomingMessage['headers']; body: any }
const seen: Seen[] = []
let server: Server
let base = ''

function reply(res: import('node:http').ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'content-type': 'application/json' })
  res.end(typeof body === 'string' ? body : JSON.stringify(body))
}

beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = ''
    req.on('data', c => (raw += c))
    req.on('end', () => {
      const body = raw ? JSON.parse(raw) : null
      seen.push({ url: req.url ?? '', headers: req.headers, body })
      const url = req.url ?? ''
      if (url === '/gemini/models/gemini-test:generateContent') {
        return reply(res, 200, {
          candidates: [{ content: { parts: [{ text: 'menimbang judul…', thought: true }, { text: JSON.stringify(ANSWER) }] }, finishReason: 'STOP' }],
        })
      }
      if (url === '/gemini/models/gemini-overloaded:generateContent') {
        return reply(res, 503, { error: { code: 503, message: 'The model is overloaded. Please try again later.', status: 'UNAVAILABLE' } })
      }
      if (url === '/gemini/models/gemini-badkey:generateContent') {
        return reply(res, 400, { error: { code: 400, message: 'API key not valid. Please pass a valid API key.', status: 'INVALID_ARGUMENT', details: [{ '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason: 'API_KEY_INVALID' }] } })
      }
      if (url === '/nvidia/chat/completions') {
        const withImage = Array.isArray(body.messages?.[1]?.content)
        if (body.model === 'text-only/model' && withImage) return reply(res, 400, { detail: 'image input is not supported by this model' })
        if (body.model === 'busy/model') return reply(res, 429, 'Too Many Requests')
        const content = body.model === 'mistralai/mistral-large-4-1t-a52b'
          ? `<think>pilih kata</think>\nIni hasilnya:\n\`\`\`json\n${JSON.stringify(ANSWER)}\n\`\`\``
          : JSON.stringify({ ...ANSWER, hashtags: '#kucing #lucu' })
        return reply(res, 200, { choices: [{ message: { role: 'assistant', content }, finish_reason: 'stop' }] })
      }
      reply(res, 404, { error: { message: `no route ${url}` } })
    })
  })
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  process.env.GEMINI_API_KEY = 'test-gemini-key'
  process.env.NVIDIA_API_KEY = 'test-nvidia-key'
})

afterAll(async () => {
  delete process.env.GEMINI_API_KEY
  delete process.env.NVIDIA_API_KEY
  await new Promise(r => server.close(r))
})

const source = { ocr: 'SADAR KAMERA, KUCING OREN INI LANGSUNG NYARI SPOT DAN AMBIL POSE', text: '' }
const plan = (p: Partial<AiPlan>): AiPlan => ({ provider: 'gemini', model: 'gemini-test', effort: 'medium', baseUrl: `${base}/gemini`, ...p })

describe('AI writer: Gemini', () => {
  it('sends the key, the picture and a JSON schema, and skips thought parts', async () => {
    seen.length = 0
    const img = await loadImage(fixture('contoh-neotivee.png'))
    const copy = await aiCopy(source, defaultBrand(), img, plan({}))
    const req = seen[0]!
    expect(req.headers['x-goog-api-key']).toBe('test-gemini-key')
    expect(req.body.systemInstruction.parts[0].text).toContain('neotivee')
    expect(req.body.systemInstruction.parts[0].text).toContain('JSON')
    const parts = req.body.contents[0].parts
    expect(parts[0].inlineData.mimeType).toBe('image/jpeg')
    expect(parts[0].inlineData.data.length).toBeGreaterThan(5000)
    expect(parts[1].text).toContain('KUCING OREN')
    expect(req.body.generationConfig.responseMimeType).toBe('application/json')
    expect(req.body.generationConfig.responseJsonSchema.required).toEqual(expect.arrayContaining(['headlines', 'headlines_en', 'caption_en']))

    expect(copy.mode).toBe('ai')
    expect(copy.lang).toBe('id')
    expect(copy.headlines).toHaveLength(2)
    expect(copy.caption).not.toMatch(/#kucing/) // hashtags stay in their own field
    expect(copy.hashtags).toEqual(['#neotivee', '#kucing', '#lucu'])
    expect(copy.label).toBe('KUCING')
    // the English version comes along in the same answer
    expect(copy.other?.lang).toBe('en')
    expect(copy.other?.headlines[0]).toContain('*Perfect Pose*')
    expect(copy.other?.caption).not.toMatch(/#cat/)
    expect(copy.other?.hashtags).toEqual(['#neotivee', '#cat', '#cute'])
    expect(copy.other?.label).toBe('CAT')
  })

  it('asks for casual Indonesian and natural English', () => {
    const sys: string = seen[0]!.body.systemInstruction.parts[0].text
    expect(sys).toContain('tidak baku')
    expect(sys).toContain('headlines_en')
    expect(sys).toMatch(/tag temanmu/) // no engagement bait
  })

  it('puts English in front when asked', async () => {
    const copy = await aiCopy(source, defaultBrand(), null, plan({}), 'en')
    expect(copy.lang).toBe('en')
    expect(copy.headlines[0]).toContain('Orange Cat')
    expect(copy.other?.lang).toBe('id')
    expect(copy.other?.headlines[0]).toContain('Kucing Oren')
  })

  it('tries the default model once when the chosen one is busy', async () => {
    seen.length = 0
    const cfg = { aiModel: 'claude-opus-5-5', aiEffort: 'medium', geminiModel: 'gemini-test', geminiBaseUrl: `${base}/gemini`, nvidiaModel: 'x', nvidiaBaseUrl: `${base}/nvidia` }
    const w = await aiCopyWithFallback(source, defaultBrand(), null, plan({ model: 'gemini-overloaded' }), cfg)
    expect(seen.map(r => r.url)).toEqual(['/gemini/models/gemini-overloaded:generateContent', '/gemini/models/gemini-test:generateContent'])
    expect(w.plan.model).toBe('gemini-test')
    expect(w.firstError).toBe('server Gemini sedang bermasalah (HTTP 503)')
    expect(w.copy.headlines[0]).toContain('Kucing Oren')
  })

  it('explains an invalid key', async () => {
    const err = await aiCopy(source, defaultBrand(), null, plan({ model: 'gemini-badkey' })).catch(e => e)
    expect(err).toBeInstanceOf(AiHttpError)
    expect(aiErrorText(err)).toBe('kunci GEMINI_API_KEY tidak valid')
  })
})

describe('AI writer: NVIDIA', () => {
  const nv = (model: string) => plan({ provider: 'nvidia', model, baseUrl: `${base}/nvidia` })

  it('sends a bearer key, the picture as a data URL and the model\'s own settings; reads a fenced answer', async () => {
    seen.length = 0
    const img = await loadImage(fixture('contoh-neotivee.png'))
    const copy = await aiCopy(source, defaultBrand(), img, nv('mistralai/mistral-large-4-1t-a52b'))
    const req = seen[0]!
    expect(req.headers.authorization).toBe('Bearer test-nvidia-key')
    expect(req.body.model).toBe('mistralai/mistral-large-4-1t-a52b')
    expect(req.body.reasoning_effort).toBe('none')
    expect(req.body.response_format).toBeUndefined()
    expect(req.body.messages[0].role).toBe('system')
    expect(req.body.messages[1].content[0].image_url.url).toMatch(/^data:image\/jpeg;base64,/)
    expect(copy.headlines[0]).toContain('Kucing Oren')
    expect(copy.category).toBe('hewan')
  })

  it('retries without the picture when a model refuses images', async () => {
    seen.length = 0
    const img = await loadImage(fixture('contoh-neotivee.png'))
    const copy = await aiCopy(source, defaultBrand(), img, nv('text-only/model'))
    expect(seen).toHaveLength(2)
    expect(typeof seen[1]!.body.messages[1].content).toBe('string')
    expect(copy.hashtags).toEqual(['#neotivee', '#kucing', '#lucu']) // "#a #b" as one string
  })

  it('explains a rate limit', async () => {
    const err = await aiCopy(source, defaultBrand(), null, nv('busy/model')).catch(e => e)
    expect(aiErrorText(err)).toBe('batas pemakaian NVIDIA tercapai, coba lagi nanti')
  })
})

describe('AI service choice', () => {
  const cfg: AiConfig = {
    aiModel: 'claude-opus-5-5',
    aiEffort: 'medium',
    geminiModel: 'gemini-3.8-flash',
    geminiBaseUrl: 'https://generativelanguage.googleapis.com/v1beta/',
    nvidiaModel: 'mistralai/mistral-large-4-1t-a52b',
    nvidiaBaseUrl: 'https://integrate.api.nvidia.com/v1',
  }

  it('auto takes the first service with a key, an explicit choice only that one', () => {
    const brand = defaultBrand()
    const onlyGemini = (p: string) => p === 'gemini'
    expect(planAi(brand, cfg, onlyGemini)).toEqual({ provider: 'gemini', model: 'gemini-3.8-flash', effort: 'medium', baseUrl: 'https://generativelanguage.googleapis.com/v1beta' })
    expect(planAi(brand, cfg, () => false)).toBeNull()
    expect(planAi({ ...brand, aiProvider: 'claude' }, cfg, onlyGemini)).toBeNull()
    const nv = planAi({ ...brand, aiProvider: 'nvidia', aiModels: { nvidia: 'z-ai/glm-5.3-flash' } }, cfg, () => true)
    expect(nv?.model).toBe('z-ai/glm-5.3-flash')
  })

  it('keeps only valid service names and model IDs in brand.json', () => {
    const b = normalizeBrand({ aiProvider: 'openai' as never, aiModels: { gemini: ' gemini-3.6-flash ', nvidia: '../../etc', claude: '' } })
    expect(b.aiProvider).toBe('auto')
    expect(b.aiModels).toEqual({ gemini: 'gemini-3.6-flash' })
  })

  it('reads JSON wrapped in thinking and prose; the English part may be missing', () => {
    expect(parseCopyJson(`<think>{"x":1}</think> Oke: {"headlines":["A"],"caption":"c","hashtags":"#a,#b","category":"umum","label":"x"} selesai`)).toEqual({
      headlines: ['A'], caption: 'c', hashtags: ['#a', '#b'], category: 'umum', label: 'x', headlines_en: [], caption_en: '', hashtags_en: [], label_en: '',
    })
    expect(() => parseCopyJson('maaf, tidak bisa')).toThrow('bukan JSON')
  })

  it('falls back on a busy service only: its default model first, then (on auto) the next service', () => {
    const brand = defaultBrand()
    const chosen = planAi({ ...brand, aiModels: { gemini: 'gemini-3.9-preview' } }, cfg, p => p === 'gemini')!
    expect(fallbackPlan(chosen, brand, cfg, () => true)?.model).toBe('gemini-3.8-flash')
    const onDefault = planAi(brand, cfg, p => p !== 'claude')!
    expect(onDefault.provider).toBe('gemini')
    expect(fallbackPlan(onDefault, brand, cfg, p => p !== 'claude')?.provider).toBe('nvidia')
    expect(fallbackPlan(onDefault, { ...brand, aiProvider: 'gemini' }, cfg, () => true)).toBeNull()
    expect(isPassingError(new AiHttpError('gemini', 503, 'overloaded'))).toBe(true)
    expect(isPassingError(new AiHttpError('nvidia', 429, ''))).toBe(true)
    expect(isPassingError(new AiHttpError('gemini', 400, 'API_KEY_INVALID'))).toBe(false)
  })
})
