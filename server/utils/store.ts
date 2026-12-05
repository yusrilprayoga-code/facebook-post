// Plain-file storage: data/media/* (pictures), data/posts.json, data/brand.json; output/<date>/ for finished posts.
import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { normalizeBrand } from '../../shared/brand'
import type { Brand, PostDoc } from '../../shared/types'

export function studioPaths() {
  const cfg = useRuntimeConfig()
  const data = cfg.dataDir as string
  return {
    data,
    media: join(data, 'media'),
    posts: join(data, 'posts.json'),
    brand: join(data, 'brand.json'),
    tessdata: join(data, 'tessdata'),
    output: cfg.outputDir as string,
    fonts: cfg.fontsDir as string,
  }
}

async function writeJsonAtomic(file: string, value: unknown) {
  const tmp = `${file}.${randomBytes(3).toString('hex')}.tmp`
  await writeFile(tmp, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
  await rename(tmp, file)
}

async function readJson<T>(file: string, fallback: T): Promise<T> {
  try {
    return JSON.parse(await readFile(file, 'utf8')) as T
  } catch {
    return fallback
  }
}

// ---------- one writer at a time for posts.json ----------

let chain: Promise<unknown> = Promise.resolve()
export function withPostsLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = chain.then(fn, fn)
  chain = run.catch(() => undefined)
  return run
}

export async function readPosts(): Promise<PostDoc[]> {
  const posts = await readJson<PostDoc[]>(studioPaths().posts, [])
  return Array.isArray(posts) ? posts : []
}

export async function writePosts(posts: PostDoc[]): Promise<void> {
  const p = studioPaths()
  await mkdir(p.data, { recursive: true })
  await writeJsonAtomic(p.posts, posts)
}

export async function getPost(id: string): Promise<PostDoc | undefined> {
  return (await readPosts()).find(p => p.id === id)
}

/** Change one post under the lock; returns the saved post. */
export function updatePost(id: string, change: (p: PostDoc) => PostDoc | void): Promise<PostDoc> {
  return withPostsLock(async () => {
    const posts = await readPosts()
    const i = posts.findIndex(p => p.id === id)
    if (i < 0) throw createError({ statusCode: 404, message: 'Post tidak ditemukan.' })
    const cur = posts[i] as PostDoc
    const next = { ...(change(cur) ?? cur), updatedAt: new Date().toISOString() }
    posts[i] = next
    await writePosts(posts)
    return next
  })
}

// ---------- media ----------

const MEDIA_ID = /^[a-z0-9]+-[a-f0-9]{8}\.(jpg|png|webp|gif)$/

export function newId(): string {
  return `${Date.now().toString(36)}${randomBytes(3).toString('hex')}`
}

export async function saveMedia(data: Buffer, ext: 'jpg' | 'png' | 'webp' | 'gif'): Promise<string> {
  const dir = studioPaths().media
  await mkdir(dir, { recursive: true })
  const id = `${Date.now().toString(36)}-${randomBytes(4).toString('hex')}.${ext}`
  await writeFile(join(dir, id), data)
  return id
}

export function mediaFile(id: string): string | null {
  if (!MEDIA_ID.test(id)) return null
  const f = join(studioPaths().media, id)
  return existsSync(f) ? f : null
}

export async function readMedia(id: string): Promise<Buffer | null> {
  const f = mediaFile(id)
  return f ? readFile(f) : null
}

export async function removeMedia(id: string): Promise<void> {
  const f = mediaFile(id)
  if (f) await unlink(f).catch(() => undefined)
}

/** jpg / png / webp / gif from the first bytes, or null. */
export function sniffImage(b: Buffer): 'jpg' | 'png' | 'webp' | 'gif' | null {
  if (b.length > 3 && b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF) return 'jpg'
  if (b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]))) return 'png'
  if (b.length > 12 && b.subarray(0, 4).toString('ascii') === 'RIFF' && b.subarray(8, 12).toString('ascii') === 'WEBP') return 'webp'
  if (b.length > 6 && b.subarray(0, 3).toString('ascii') === 'GIF') return 'gif'
  return null
}

export const MIME: Record<string, string> = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif' }

// ---------- brand ----------

export async function readBrand(): Promise<Brand> {
  return normalizeBrand(await readJson<Partial<Brand> | null>(studioPaths().brand, null))
}

export async function writeBrand(b: Brand): Promise<Brand> {
  const p = studioPaths()
  await mkdir(p.data, { recursive: true })
  const clean = normalizeBrand(b)
  await writeJsonAtomic(p.brand, clean)
  return clean
}
