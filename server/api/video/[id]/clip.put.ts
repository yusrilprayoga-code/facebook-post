// PUT /api/video/:id/clip?name=IMG_1234.MOV: one piece of the creator's own footage. The body is the file itself,
// streamed to data/clips/<id>/ (never held in memory), then read by ffmpeg for its length, size and sound.
import { createWriteStream } from 'node:fs'
import { mkdir, rename, rm } from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
import { extname, join } from 'node:path'
import { Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { CLIP_EXTS, LIMITS, cardsFromShots, cartSeconds } from '../../../../shared/video/plan'
import { autoSegments } from '../../../../shared/video/timeline'
import type { Clip, VideoDoc } from '../../../../shared/video/types'

const MAX = 1024 * 1024 * 1024 // 1 GB: a minute of 4K from a phone is about 400 MB

export default defineEventHandler(async (event): Promise<VideoDoc> => {
  const id = getRouterParam(event, 'id') ?? ''
  const ffmpeg = findFfmpeg()
  if (!ffmpeg) throw createError({ statusCode: 501, message: 'ffmpeg belum terpasang. Pasang dengan `winget install ffmpeg`, lalu jalankan ulang studio.' })
  const { doc } = await loadVideo(id)
  if (doc.cart.clips.length >= LIMITS.clips) throw createError({ statusCode: 400, message: `Maksimal ${LIMITS.clips} rekaman per video.` })
  const name = String(getQuery(event).name ?? 'rekaman.mp4').replace(/[\\/]/g, '_').slice(0, 120)
  const ext = extname(name).slice(1).toLowerCase()
  if (!CLIP_EXTS.includes(ext)) throw createError({ statusCode: 415, message: 'Rekaman harus berupa video MP4, MOV, M4V, WEBM, atau MKV.' })
  if (Number(getRequestHeader(event, 'content-length') || 0) > MAX) throw createError({ statusCode: 413, message: 'Rekaman lebih dari 1 GB. Potong dulu di HP.' })

  const dir = clipsDir(id)
  await mkdir(dir, { recursive: true })
  const clipId = randomBytes(8).toString('hex')
  const part = join(dir, `${clipId}.${ext}.part`)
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
    throw createError({ statusCode: size > MAX ? 413 : 400, message: size > MAX ? 'Rekaman lebih dari 1 GB. Potong dulu di HP.' : 'Upload terputus. Coba lagi.' })
  }
  const file = join(dir, `${clipId}.${ext}`)
  if (!size) {
    await rm(part, { force: true })
    throw createError({ statusCode: 400, message: 'File rekamannya kosong.' })
  }
  await rename(part, file)
  const info = probeClip(ffmpeg, file)
  if (!info.video || info.seconds <= 0) {
    await rm(file, { force: true })
    throw createError({ statusCode: 415, message: 'File ini bukan video yang bisa dibaca.' })
  }
  // where the creator speaks, so the automatic edit can cut the silences
  const keep = await detectSpeech(ffmpeg, file, info.seconds, info.audio).catch(() => [[0, info.seconds]] as Array<[number, number]>)
  const clip: Clip = { id: clipId, ext, name, seconds: info.seconds, width: info.width, height: info.height, audio: info.audio, hdr: info.hdr, bytes: size, keep }
  // the editor's light copy and frame strip, made while the creator carries on
  ensureProxy(ffmpeg, file, proxyPath(id, clip), clip).catch(() => undefined)
  ensureStrip(ffmpeg, file, stripPath(id, clip), clip).catch(() => undefined)
  return withVideoLock(async () => {
    const { doc: cur } = await loadVideo(id)
    const cart = { ...cur.cart, clips: [...cur.cart.clips, clip] }
    // a timeline edited by hand gets the new clip at its end (its speech parts, when trimming is on)
    if (cur.cart.edit) cart.edit = { segments: [...cur.cart.edit.segments, ...autoSegments([clip], cur.cart.auto.trim)] }
    // cards still exactly as the script made them follow the footage's real length
    const asMade = JSON.stringify(cur.cart.cards) === JSON.stringify(cardsFromShots(cur.shoot.shots, cartSeconds(cur.cart)))
    if (asMade) cart.cards = cardsFromShots(cur.shoot.shots, cartSeconds(cart))
    return writeVideo({ ...cur, cart })
  })
})
