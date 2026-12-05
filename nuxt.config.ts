// https://nuxt.com/docs/api/configuration/nuxt-config
// TypeScript stays on 6.x (package.json): Vue's SFC compiler needs the classic TypeScript API,
// which TypeScript 7 (native) no longer ships.
import { copyFileSync, existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

export default defineNuxtConfig({
  compatibilityDate: '2025-12-01',
  devtools: { enabled: false },
  // a local tool that draws on <canvas>: no server-side rendering of pages needed
  ssr: false,
  css: [
    '@fontsource-variable/schibsted-grotesk',
    '@fontsource/ibm-plex-mono/400.css',
    '@fontsource/ibm-plex-mono/500.css',
    '@fontsource/ibm-plex-mono/600.css',
    '~/assets/css/fonts.css',
    '~/assets/css/main.css',
  ],

  // Everything the studio keeps lives in data/ (photos, posts.json, brand.json) and output/ (finished PNG + caption).
  // Override with NUXT_DATA_DIR / NUXT_OUTPUT_DIR.
  // AI captions (optional) use whichever service has a key: Claude (`ant auth login` or ANTHROPIC_API_KEY),
  // Gemini (GEMINI_API_KEY) or NVIDIA (NVIDIA_API_KEY). Default models below; NUXT_AI_MODEL, NUXT_GEMINI_MODEL,
  // NUXT_NVIDIA_MODEL override them, and Pengaturan can pick another model per service.
  runtimeConfig: {
    dataDir: fileURLToPath(new URL('./data', import.meta.url)),
    outputDir: fileURLToPath(new URL('./output', import.meta.url)),
    // the template fonts (TTF) for server-side renders; the browser loads the same files from /fonts
    fontsDir: fileURLToPath(new URL('./public/fonts', import.meta.url)),
    aiModel: 'claude-opus-5-5',
    aiEffort: 'medium',
    geminiModel: 'gemini-3.6-flash',
    geminiBaseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    nvidiaModel: 'mistralai/mistral-large-4-1t-a52b',
    nvidiaBaseUrl: 'https://integrate.api.nvidia.com/v1',
  },

  // the studio writes into these folders while running: never rescan or reload because of them
  ignore: ['data/**', 'output/**', 'test-output/**'],

  nitro: {
    hooks: {
      // `npm run build`: tesseract.js loads its OCR engine (.wasm) at run time, which the file tracer
      // cannot see, so copy the engine files next to the traced package
      compiled(nitro) {
        const from = fileURLToPath(new URL('./node_modules/tesseract.js-core', import.meta.url))
        const to = join(nitro.options.output.serverDir, 'node_modules', 'tesseract.js-core')
        if (!existsSync(from) || !existsSync(to)) return
        for (const f of readdirSync(from)) if (f.endsWith('.wasm')) copyFileSync(join(from, f), join(to, f))
      },
    },
  },

  app: {
    head: {
      htmlAttrs: { lang: 'id' },
      title: 'Studio Post · neotivee',
      meta: [
        { name: 'description', content: 'Impor foto dari link, masuk ke template neotivee, judul dan caption langsung jadi.' },
        { name: 'theme-color', content: '#111110' },
      ],
      link: [{ rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' }],
    },
  },
})
