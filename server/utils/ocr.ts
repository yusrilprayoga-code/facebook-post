// Reads the caption text printed on a "news card" picture (the panel next to the photo), so the copy
// writer knows what the post is about. Indonesian + English models; downloaded once into data/tessdata.
// OCR is a helper: if it fails or takes too long, the import goes on without it.
import { mkdir } from 'node:fs/promises'
import { createWorker } from 'tesseract.js'
import type { Worker } from 'tesseract.js'

const START_TIMEOUT = 90_000 // the first start downloads the language files
const READ_TIMEOUT = 45_000

let worker: Promise<Worker> | null = null
let idle: ReturnType<typeof setTimeout> | null = null

function withTimeout<T>(p: Promise<T>, ms: number, message: string): Promise<T> {
  let t: ReturnType<typeof setTimeout> | undefined
  return Promise.race([p, new Promise<never>((_, reject) => { t = setTimeout(() => reject(new Error(message)), ms) })]).finally(() => clearTimeout(t))
}

async function reset() {
  const cur = worker
  worker = null
  try {
    await (await cur)?.terminate()
  } catch {
    // already gone
  }
}

function getWorker(cachePath: string): Promise<Worker> {
  if (!worker) {
    worker = (async () => {
      await mkdir(cachePath, { recursive: true })
      return createWorker(['ind', 'eng'], 1, { cachePath, logger: () => undefined, errorHandler: () => undefined })
    })()
    worker.catch(() => {
      worker = null
    })
  }
  return worker
}

export async function readTextFromImage(png: Buffer, cachePath: string): Promise<string> {
  if (idle) clearTimeout(idle)
  try {
    const w = await withTimeout(getWorker(cachePath), START_TIMEOUT, 'mesin OCR tidak bisa dijalankan')
    const { data } = await withTimeout(w.recognize(png), READ_TIMEOUT, 'OCR terlalu lama')
    return data.text ?? ''
  } catch (err) {
    await reset()
    throw err
  } finally {
    // free the memory after a quiet minute
    idle = setTimeout(reset, 60_000)
  }
}
