// PUT /api/video/:id/music?name=lagu.mp3: music under the creator's voice in the cart video (the body is the file,
// streamed to data/clips/<id>/). Replaces the music there was. For cart videos TikTok wants music from its
// commercial library; the creator brings the file.
import { createWriteStream } from 'node:fs'
import { mkdir, rename, rm } from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
import { extname, join } from 'node:path'
import { Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { MUSIC_EXTS } from '../../../../shared/video/plan'
import type { CartMusic, VideoDoc } from '../../../../shared/video/types'

const MAX = 60 * 1024 * 1024

export default defineEventHandler(async (event): Promise<VideoDoc> => {
  const id = getRouterParam(event, 'id') ?? ''
  const ffmpeg = findFfmpeg()
  if (!ffmpeg) throw createError({ statusCode: 501, message: 'ffmpeg belum terpasang. Pasang dengan `winget install ffmpeg`, lalu jalankan ulang studio.' })
  await loadVideo(id)
  const name = String(getQuery(event).name ?? 'musik.mp3').replace(/[\\/]/g, '_').slice(0, 120)
  const ext = extname(name).slice(1).toLowerCase()
  if (!MUSIC_EXTS.includes(ext)) throw createError({ statusCode: 415, message: 'Musik harus MP3, M4A, AAC, WAV, atau OGG.' })
  if (Number(getRequestHeader(event, 'content-length') || 0) > MAX) throw createError({ statusCode: 413, message: 'File musik lebih dari 60 MB.' })

  const dir = clipsDir(id)
  await mkdir(dir, { recursive: true })
  const musicId = randomBytes(8).toString('hex')
  const part = join(dir, `${musicId}.${ext}.part`)
  let size = 0
  const limit = new Transform({
    transform(chunk: Buffer, _enc, cb) {
      size += chunk.length
      cb(size > MAX ? new Error('terlalu besar') : null, chunk)
    },
  })
  try {
    await pipeline(event.node.req, limit, createWriteStream(part))
  } catch {
    await rm(part, { force: true })
    throw createError({ statusCode: size > MAX ? 413 : 400, message: size > MAX ? 'File musik lebih dari 60 MB.' : 'Upload terputus. Coba lagi.' })
  }
  const music: CartMusic = { id: musicId, ext, name, seconds: 0, volume: 0.25 }
  const file = musicPath(id, music)
  await rename(part, file)
  const info = probeClip(ffmpeg, file)
  if (!info.audio || info.seconds <= 0) {
    await rm(file, { force: true })
    throw createError({ statusCode: 415, message: 'File ini bukan musik yang bisa dibaca.' })
  }
  music.seconds = info.seconds
  return withVideoLock(async () => {
    const { doc: cur } = await loadVideo(id)
    const old = cur.cart.music
    if (old) await rm(musicPath(id, old), { force: true })
    return writeVideo({ ...cur, cart: { ...cur.cart, music: { ...music, volume: old?.volume ?? music.volume } } })
  })
})
