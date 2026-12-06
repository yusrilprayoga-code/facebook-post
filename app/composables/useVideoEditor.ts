// The video editor's state, shared by the page and its two tabs (the fact video and the cart video): the plan being
// edited, one save at a time, AI and offline writers, footage uploads, and render jobs.
import type { InjectionKey, Ref } from 'vue'
import type { VideoJobInfo, VideoState } from '~~/shared/api'
import { hashString } from '~~/shared/random'
import type { ShootFormat, VideoDoc } from '~~/shared/video/types'

export type EditorBusy = '' | 'ai' | 'offline' | 'render' | 'choose' | 'shoot' | 'shoot-ai' | 'upload' | 'clip' | 'subs' | 'sync' | 'music'

export function createVideoEditor(id: Ref<string>) {
  const toast = useToasts()
  const state = ref<VideoState | null>(null)
  const doc = ref<VideoDoc | null>(null) // the copy being edited
  const saving = ref(false)
  const busy = ref<EditorBusy>('')
  const job = ref<VideoJobInfo | null>(null)
  const finished = ref<{ kind: VideoJobInfo['kind']; n: number }>({ kind: 'fakta', n: 0 }) // a render just ended
  const sigs = ref<string[]>([]) // per fact scene: what the server has saved, so only a changed scene's preview reloads
  const cartSig = ref('') // the cart preview: footage and cards as saved
  const nonce = Date.now().toString(36) // a new visit draws fresh previews (the photo crop may have changed elsewhere)
  let saveTimer: ReturnType<typeof setTimeout> | undefined
  let pollTimer: ReturnType<typeof setInterval> | undefined
  let pending = false
  let inflight: Promise<void> | null = null

  /** What each preview depends on (see buildScene and cartPreview). */
  function stamp(d: VideoDoc) {
    sigs.value = d.scenes.map((s, i) => {
      const extra = s.kind === 'judul' ? [d.tag, d.style.credit] : s.kind === 'tutup' ? [d.style.handle] : []
      return `${nonce}-${hashString(JSON.stringify([i, s, d.style.palette, d.style.photo, ...extra])).toString(36)}`
    })
    cartSig.value = `${nonce}-${hashString(JSON.stringify([d.cart.clips.map(c => [c.id, c.keep?.length ?? 0, c.words?.length ?? 0]), d.cart.cards, d.cart.auto, d.cart.edit ?? null, d.cart.tracks ?? null])).toString(36)}`
  }

  /** A whole plan from the server replaces the one being edited. */
  function adopt(d: VideoDoc) {
    doc.value = structuredClone(d)
    if (state.value) state.value.saved = true
    stamp(d)
  }

  async function fetchState() {
    const s = await $fetch<VideoState>(`/api/video/${id.value}`)
    state.value = s
    doc.value = structuredClone(s.video)
    stamp(s.video)
    if (s.job) watchJob(s.job)
  }

  // ---------- saving ----------

  function changed() {
    pending = true
    clearTimeout(saveTimer)
    saveTimer = setTimeout(save, 650)
  }

  function save(): Promise<void> {
    clearTimeout(saveTimer)
    // one save at a time: edits made meanwhile go out right after the one on the wire
    if (inflight) {
      pending = true
      return inflight.then(() => (pending ? save() : undefined))
    }
    const d = doc.value
    if (!d) return Promise.resolve()
    pending = false
    saving.value = true
    const body = {
      scenes: d.scenes,
      product: { name: d.product.name },
      tag: d.tag,
      caption: d.caption,
      hashtags: d.hashtags,
      style: d.style,
      shoot: { format: d.shoot.format, keyword: d.shoot.keyword, question: d.shoot.question, shots: d.shoot.shots, caption: d.shoot.caption },
      cart: {
        cards: d.cart.cards,
        auto: d.cart.auto,
        words: d.cart.clips.filter(c => c.words).map(c => ({ id: c.id, words: c.words ?? [] })),
        edit: d.cart.edit ?? null,
        ...(d.cart.music ? { musicVolume: d.cart.music.volume } : {}),
        ...(d.cart.tracks ? { tracks: d.cart.tracks } : {}),
        marks: d.cart.marks ?? [],
      },
    }
    inflight = (async () => {
      try {
        const saved = await $fetch<VideoDoc>(`/api/video/${id.value}`, { method: 'PUT', body })
        // keep what is being typed; take what the server owns
        if (doc.value) {
          doc.value.renders = saved.renders
          doc.value.updatedAt = saved.updatedAt
          // the clips are the server's, but subtitles being corrected here stay as typed
          const local = new Map(doc.value.cart.clips.map(c => [c.id, c.words]))
          doc.value.cart.clips = saved.cart.clips.map(c => (local.has(c.id) && local.get(c.id) ? { ...c, words: local.get(c.id) } : c))
          doc.value.cart.renders = saved.cart.renders
        }
        if (state.value) state.value.saved = true
        stamp(saved)
      } catch (err) {
        toast.err(`Gagal menyimpan: ${apiError(err)}`)
      } finally {
        saving.value = false
        inflight = null
      }
    })()
    return inflight
  }

  async function flush() {
    if (pending) await save()
    else if (inflight) await inflight
  }

  /** Runs a server action that answers with the whole plan, with the busy flag and the error toast. */
  async function act(what: EditorBusy, run: () => Promise<VideoDoc>, ok?: string): Promise<boolean> {
    await flush()
    busy.value = what
    try {
      adopt(await run())
      if (ok) toast.ok(ok)
      return true
    } catch (err) {
      toast.err(apiError(err))
      return false
    } finally {
      busy.value = ''
    }
  }

  // ---------- the fact video's plan, the product ----------

  function replan(mode: 'ai' | 'offline') {
    return act(mode, () => $fetch<VideoDoc>(`/api/video/${id.value}/plan`, { method: 'POST', body: { mode } }),
      mode === 'ai' ? 'Naskah video fakta dan ide produk ditulis AI.' : 'Naskah video fakta dibuat ulang.')
  }

  function choose(i: number) {
    if (!doc.value || doc.value.chosen === i) return Promise.resolve(false)
    return act('choose', () => $fetch<VideoDoc>(`/api/video/${id.value}`, { method: 'PUT', body: { chosen: i } }))
  }

  // ---------- the cart video ----------

  function writeShoot(mode: 'ai' | 'offline', format?: ShootFormat, question?: string, keyword?: string) {
    return act(mode === 'ai' ? 'shoot-ai' : 'shoot', () => $fetch<VideoDoc>(`/api/video/${id.value}/shoot`, { method: 'POST', body: { mode, format, question, keyword } }),
      mode === 'ai' ? 'Naskah rekam ditulis AI.' : 'Naskah rekam dibuat.')
  }

  async function uploadClips(files: File[], onProgress: (name: string, p: number) => void) {
    await flush()
    busy.value = 'upload'
    try {
      for (const f of files) {
        adopt(await uploadClipFile(id.value, f, p => onProgress(f.name, p)))
      }
      toast.ok(files.length > 1 ? `${files.length} rekaman ditambahkan.` : 'Rekaman ditambahkan.')
    } catch (err) {
      toast.err(apiError(err))
    } finally {
      busy.value = ''
    }
  }

  /** Gemini writes what is said (subtitles), then the cards move to their words; or only the cards move. */
  function subtitle(transcribe: boolean, force = false) {
    return act(transcribe ? 'subs' : 'sync', () => $fetch<VideoDoc>(`/api/video/${id.value}/subtitle`, { method: 'POST', body: { transcribe, force, sync: true } }),
      transcribe ? 'Subtitle dibuat dari ucapanmu, kartu disamakan.' : 'Kartu disamakan dengan ucapanmu.')
  }

  /** Music under the voice in the cart video (replaces the music there was). */
  async function uploadMusic(file: File, onProgress: (p: number) => void) {
    await flush()
    busy.value = 'music'
    try {
      const saved = await new Promise<VideoDoc>((resolve, reject) => {
        const xhr = new XMLHttpRequest()
        xhr.open('PUT', `/api/video/${encodeURIComponent(id.value)}/music?name=${encodeURIComponent(file.name)}`)
        xhr.upload.onprogress = (e) => {
          if (e.lengthComputable) onProgress(e.loaded / e.total)
        }
        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) return resolve(JSON.parse(xhr.responseText) as VideoDoc)
          let msg = `Upload gagal (HTTP ${xhr.status}).`
          try {
            msg = (JSON.parse(xhr.responseText) as { message?: string }).message || msg
          } catch {}
          reject(new Error(msg))
        }
        xhr.onerror = () => reject(new Error('Upload gagal: koneksi ke studio terputus.'))
        xhr.send(file)
      })
      adopt(saved)
      toast.ok('Musik ditambahkan di bawah suaramu.')
    } catch (err) {
      toast.err(apiError(err))
    } finally {
      busy.value = ''
    }
  }

  function removeMusic() {
    return act('music', () => $fetch<VideoDoc>(`/api/video/${id.value}/music`, { method: 'DELETE' }), 'Musik dihapus.')
  }

  function removeClip(clipId: string) {
    return act('clip', () => $fetch<VideoDoc>(`/api/video/${id.value}/clip/${clipId}`, { method: 'DELETE' }))
  }

  function moveClip(i: number, by: number) {
    const clips = doc.value?.cart.clips
    if (!clips) return Promise.resolve(false)
    const j = i + by
    if (j < 0 || j >= clips.length) return Promise.resolve(false)
    const order = clips.map(c => c.id)
    const [c] = order.splice(i, 1)
    order.splice(j, 0, c as string)
    return act('clip', () => $fetch<VideoDoc>(`/api/video/${id.value}`, { method: 'PUT', body: { cart: { order } } }))
  }

  // ---------- renders ----------

  async function startRender(kind: VideoJobInfo['kind']) {
    await flush()
    busy.value = 'render'
    try {
      watchJob(await $fetch<VideoJobInfo>(`/api/video/${id.value}/${kind === 'fakta' ? 'render' : 'cart-render'}`, { method: 'POST' }))
    } catch (err) {
      busy.value = ''
      toast.err(apiError(err))
    }
  }

  function watchJob(j: VideoJobInfo) {
    job.value = j
    busy.value = 'render'
    clearInterval(pollTimer)
    pollTimer = setInterval(async () => {
      try {
        const cur = await $fetch<VideoJobInfo>(`/api/video/job/${j.id}`)
        job.value = cur
        if (cur.state === 'render' || cur.state === 'antri') return
        clearInterval(pollTimer)
        busy.value = ''
        if (cur.state === 'selesai') {
          const fresh = await $fetch<VideoState>(`/api/video/${id.value}`)
          if (doc.value) {
            doc.value.renders = fresh.video.renders
            doc.value.cart.renders = fresh.video.cart.renders
          }
          finished.value = { kind: cur.kind, n: finished.value.n + 1 }
          toast.ok(`Video ${cur.kind === 'fakta' ? 'fakta' : 'keranjang'} selesai: ${cur.result ? cur.result.seconds.toFixed(1).replace('.', ',') : ''} detik.`)
        } else {
          toast.err(`Render gagal: ${cur.error ?? 'tanpa keterangan'}`)
        }
      } catch (err) {
        clearInterval(pollTimer)
        busy.value = ''
        toast.err(apiError(err))
      }
    }, 700)
  }

  function dispose() {
    clearInterval(pollTimer)
    if (pending) save()
    clearTimeout(saveTimer)
  }

  return {
    id, state, doc, saving, busy, job, finished, sigs, cartSig, nonce, toast,
    fetchState, changed, save, flush, replan, choose, writeShoot, uploadClips, uploadMusic, removeMusic, removeClip, moveClip, subtitle, startRender, dispose,
  }
}

export type VideoEditor = ReturnType<typeof createVideoEditor>

export const VIDEO_EDITOR: InjectionKey<VideoEditor> = Symbol('video-editor')

export function useVideoEditor(): VideoEditor {
  const e = inject(VIDEO_EDITOR)
  if (!e) throw new Error('useVideoEditor() hanya bisa dipakai di halaman video.')
  return e
}

/** Shared bits of the two tabs. */
export const fileUrl = (f: string, dl = false) => `/api/video/file?f=${encodeURIComponent(f)}${dl ? '&dl=1' : ''}`
export const fmtSec = (n: number) => n.toFixed(1).replace('.', ',')
export const fmtMb = (b: number) => `${(b / 1024 / 1024).toFixed(1).replace('.', ',')} MB`
