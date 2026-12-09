// The cart video's editor, as a video editor on a computer has it: what plays where (the timeline), what is chosen,
// the tools (select or blade), undo and redo, the lanes switched off, the markers, the keys. VideoKeranjangTab
// creates it and provides it; the media panel, the properties panel, the tool bar and the timeline use it.
import type { InjectionKey } from 'vue'
import { cardsFromShots } from '~~/shared/video/plan'
import {
  captionsOn, duplicateSegment, insertClip as insertClipAt, moveSegment, normalizeMarks, removeSegment, segmentAt, segmentStarts,
  segmentsOf, splitAt, timelineLength, toggleMark, trimAtPlayhead, trimSegment, tuneSegment,
} from '~~/shared/video/timeline'
import type { TimelinePick } from '~~/shared/video/timeline'
import type { CartTracks, Clip, OverlayCard, Segment } from '~~/shared/video/types'

export const FPS = 30
export type CartTool = 'select' | 'blade'
export type LaneName = 'video' | 'text' | 'subs' | 'music'

/** One shortcut: the keys as shown, and what they do. */
export const CART_KEYS: Array<{ keys: string; what: string; group: string }> = [
  { keys: 'Spasi', what: 'Putar / jeda', group: 'Putar' },
  { keys: '←  →', what: 'Mundur / maju 1 frame', group: 'Putar' },
  { keys: 'Shift+←  →', what: 'Mundur / maju 1 detik', group: 'Putar' },
  { keys: '↑  ↓', what: 'Ke potongan sebelumnya / berikutnya', group: 'Putar' },
  { keys: 'Home  End', what: 'Ke awal / akhir', group: 'Putar' },
  { keys: 'A', what: 'Alat pilih', group: 'Alat' },
  { keys: 'B', what: 'Alat pisau (klik potongan untuk membelah)', group: 'Alat' },
  { keys: 'N', what: 'Snap on/off', group: 'Alat' },
  { keys: 'Ctrl+B', what: 'Belah di playhead (juga S)', group: 'Edit' },
  { keys: 'Q', what: 'Hapus kiri: buang bagian sebelum playhead', group: 'Edit' },
  { keys: 'W', what: 'Hapus kanan: buang bagian setelah playhead', group: 'Edit' },
  { keys: 'Delete', what: 'Hapus yang dipilih', group: 'Edit' },
  { keys: 'Ctrl+D', what: 'Gandakan yang dipilih', group: 'Edit' },
  { keys: 'M', what: 'Penanda di playhead (tekan lagi untuk menghapus)', group: 'Edit' },
  { keys: 'Ctrl+Z', what: 'Urungkan', group: 'Edit' },
  { keys: 'Ctrl+Shift+Z', what: 'Ulangi (juga Ctrl+Y)', group: 'Edit' },
  { keys: 'Ctrl+=  Ctrl+-', what: 'Perbesar / perkecil timeline', group: 'Tampilan' },
  { keys: 'Ctrl+0', what: 'Timeline pas di layar', group: 'Tampilan' },
  { keys: 'Esc', what: 'Lepas pilihan, kembali ke alat pilih', group: 'Tampilan' },
  { keys: '?', what: 'Daftar pintasan ini', group: 'Tampilan' },
]

interface Snapshot {
  edit: unknown
  cards: OverlayCard[]
  tracks: CartTracks | undefined
  marks: number[]
  musicVolume: number | null
  auto: { trim: boolean; loud: boolean; subs: boolean }
}

export function createCartEditor() {
  const ed = useVideoEditor()
  const confirm = useConfirmDialog()
  const { doc, changed } = ed

  // ---------- what is shown and chosen ----------
  const t = ref(0) // the playhead
  const playing = ref(false)
  const pick = ref<TimelinePick>(null)
  const tool = ref<CartTool>('select')
  const snap = ref(true)
  const zoom = ref(1)
  const locks = reactive<Record<LaneName, boolean>>({ video: false, text: false, subs: false, music: false })
  const showKeys = ref(false)

  const segs = computed(() => (doc.value ? segmentsOf(doc.value.cart) : []))
  const total = computed(() => timelineLength(segs.value))
  const tracks = computed<CartTracks>(() => doc.value?.cart.tracks ?? { videoMuted: false, musicMuted: false, textHidden: false })
  const marks = computed(() => doc.value?.cart.marks ?? [])
  const subsOn = computed(() => doc.value?.cart.auto.subs ?? false)
  const captions = computed(() => (subsOn.value && doc.value ? captionsOn(segs.value, doc.value.cart.clips) : []))
  const pickedSeg = computed(() => (pick.value?.kind === 'seg' ? segs.value[pick.value.i] ?? null : null))
  const pickedCard = computed(() => (pick.value?.kind === 'card' ? doc.value?.cart.cards[pick.value.i] ?? null : null))
  const clipOf = (id: string) => doc.value?.cart.clips.find(c => c.id === id)

  // ---------- undo, redo ----------
  const past = ref<string[]>([])
  const future = ref<string[]>([])
  const canUndo = computed(() => past.value.length > 0)
  const canRedo = computed(() => future.value.length > 0)

  function snapshot(): string {
    const c = doc.value?.cart
    if (!c) return ''
    const s: Snapshot = { edit: c.edit ?? null, cards: c.cards, tracks: c.tracks, marks: c.marks ?? [], musicVolume: c.music?.volume ?? null, auto: c.auto }
    return JSON.stringify(s)
  }
  /** Before a change: remember the state it changes. */
  function record() {
    const s = snapshot()
    if (!s || past.value[past.value.length - 1] === s) return
    past.value = [...past.value.slice(-99), s]
    future.value = []
  }
  function restore(raw: string) {
    const d = doc.value
    if (!d) return
    const s = JSON.parse(raw) as Snapshot
    d.cart.edit = (s.edit ?? null) as typeof d.cart.edit
    d.cart.cards = s.cards
    d.cart.tracks = s.tracks
    d.cart.marks = s.marks
    d.cart.auto = { ...d.cart.auto, ...s.auto }
    if (d.cart.music && s.musicVolume !== null) d.cart.music.volume = s.musicVolume
    pick.value = null
    changed()
  }
  function undo() {
    const prev = past.value[past.value.length - 1]
    if (!prev) return
    future.value = [...future.value, snapshot()]
    past.value = past.value.slice(0, -1)
    restore(prev)
  }
  function redo() {
    const next = future.value[future.value.length - 1]
    if (!next) return
    past.value = [...past.value, snapshot()]
    future.value = future.value.slice(0, -1)
    restore(next)
  }
  /** A change that is one step of undo: remembered, made, saved. */
  function commit(fn: () => void) {
    record()
    fn()
    changed()
  }
  // drags change things live; one undo step per drag
  let gesture = false
  function live(fn: () => void, done: boolean) {
    if (!gesture) {
      record()
      gesture = true
    }
    fn()
    if (done) {
      gesture = false
      changed()
    }
  }

  // ---------- the timeline ----------

  /** The timeline written down (from now on it no longer follows the clips). */
  function writeSegs(next: Segment[]) {
    const d = doc.value
    if (d) d.cart.edit = { segments: next }
  }
  const setSegs = (next: Segment[]) => commit(() => writeSegs(next))

  function split(at = t.value) {
    if (locks.video) return lockedNote('Video')
    const before = segs.value
    const next = splitAt(before, at)
    if (next.length === before.length) {
      ed.toast.info('Taruh playhead di tengah potongan dulu (terlalu dekat ujungnya).')
      return
    }
    setSegs(next)
    const i = next.findIndex((s, k) => s.id !== before[k]?.id)
    pick.value = { kind: 'seg', i: Math.max(0, i) }
  }
  function trimHere(side: 'left' | 'right') {
    if (locks.video) return lockedNote('Video')
    const r = trimAtPlayhead(segs.value, t.value, side)
    if (!r) {
      ed.toast.info('Taruh playhead di dalam potongan, tidak di ujungnya.')
      return
    }
    setSegs(r.segs)
    t.value = r.t
  }
  async function removePicked() {
    const p = pick.value
    const d = doc.value
    if (!p || !d) return
    if (p.kind === 'seg') {
      if (locks.video) return lockedNote('Video')
      if (segs.value.length <= 1 && !await confirm('Ini potongan terakhir. Hapus juga? Videonya jadi kosong sampai kamu menambah rekaman.', { confirmText: 'Hapus potongan', destructive: true })) return
      setSegs(removeSegment(segs.value, p.i))
    } else if (p.kind === 'card') {
      if (locks.text) return lockedNote('Teks')
      commit(() => d.cart.cards.splice(p.i, 1))
    } else {
      if (!await confirm('Hapus musik dari video ini?', { confirmText: 'Hapus musik', destructive: true })) return
      ed.removeMusic()
    }
    pick.value = null
  }
  function duplicate() {
    const p = pick.value
    const d = doc.value
    if (!p || !d) return
    if (p.kind === 'seg') {
      if (locks.video) return lockedNote('Video')
      setSegs(duplicateSegment(segs.value, p.i))
      pick.value = { kind: 'seg', i: p.i + 1 }
    } else if (p.kind === 'card') {
      const c = d.cart.cards[p.i]
      if (!c || d.cart.cards.length >= 12 || locks.text) return
      commit(() => d.cart.cards.splice(p.i + 1, 0, { ...c, start: Math.round((c.start + c.seconds) * 10) / 10 }))
      pick.value = { kind: 'card', i: p.i + 1 }
    }
  }
  function tune(p: Partial<Pick<Segment, 'speed' | 'volume' | 'flip'>>, save = true) {
    if (pick.value?.kind !== 'seg') return
    if (locks.video) return lockedNote('Video')
    const i = pick.value.i
    if (save) commit(() => writeSegs(tuneSegment(segs.value, i, p)))
    else live(() => writeSegs(tuneSegment(segs.value, i, p)), false)
  }
  function tuneDone() {
    if (gesture) live(() => undefined, true)
  }
  function onTrim(i: number, edge: 'start' | 'end', clipTime: number, done: boolean) {
    const s = segs.value[i]
    const clip = s ? clipOf(s.clip) : undefined
    if (!clip) return
    live(() => writeSegs(trimSegment(segs.value, i, edge, clipTime, clip.seconds)), done)
  }
  function onMoveSeg(from: number, to: number) {
    setSegs(moveSegment(segs.value, from, to))
    pick.value = { kind: 'seg', i: to }
  }
  function cutAt(time: number) {
    split(time)
  }
  /** A clip from the media panel into the timeline: at a boundary, or after the segment under the playhead. */
  function insertClip(clipId: string, index?: number) {
    const d = doc.value
    const clip = clipOf(clipId)
    if (!d || !clip) return
    if (locks.video) return lockedNote('Video')
    let at = index
    if (at === undefined) {
      const hit = segmentAt(segs.value, t.value)
      at = hit ? hit.index + 1 : segs.value.length
    }
    setSegs(insertClipAt(segs.value, at, clip, d.cart.auto.trim))
    t.value = segmentStarts(segs.value)[at] ?? t.value
    pick.value = { kind: 'seg', i: at }
  }
  async function resetTimeline() {
    const d = doc.value
    if (!d?.cart.edit) return
    if (!await confirm('Atur ulang timeline? Belahan, pangkasan, urutan, kecepatan, dan cermin dibuang; timeline kembali mengikuti rekaman.', { confirmText: 'Atur ulang timeline' })) return
    commit(() => (d.cart.edit = null))
    pick.value = null
  }
  /** "Potong jeda" rebuilds the timeline from the clips' speech parts: an edited timeline is rebuilt (after asking). */
  async function setTrim(on: boolean) {
    const d = doc.value
    if (!d) return
    if (d.cart.edit && !await confirm('Timeline sudah kamu edit. Mengubah "Potong jeda" menyusun ulang timeline dari rekaman (editan timeline dibuang). Lanjut?')) return
    commit(() => {
      d.cart.auto.trim = on
      d.cart.edit = null
    })
  }
  function setLoud(on: boolean) {
    const d = doc.value
    if (d) commit(() => (d.cart.auto.loud = on))
  }

  // ---------- cards ----------
  function addCard(place: OverlayCard['place'] = 'atas', text = 'Teks baru') {
    const d = doc.value
    if (!d || d.cart.cards.length >= 12) return
    if (locks.text) return lockedNote('Teks')
    const start = Math.round(Math.min(t.value, Math.max(0, total.value - 1)) * 10) / 10
    commit(() => {
      d.cart.cards.push({ text, start, seconds: 3, place })
      d.cart.cards.sort((a, b) => a.start - b.start)
    })
    pick.value = { kind: 'card', i: d.cart.cards.findIndex(c => c.start === start && c.text === text) }
  }
  function onCardEdit(i: number, patch: Partial<Pick<OverlayCard, 'start' | 'seconds'>>, done: boolean) {
    const c = doc.value?.cart.cards[i]
    if (!c) return
    live(() => Object.assign(c, patch), done)
  }
  function setCard(i: number, patch: Partial<OverlayCard>) {
    const c = doc.value?.cart.cards[i]
    if (c) commit(() => Object.assign(c, patch))
  }
  async function refillCards() {
    const d = doc.value
    if (!d) return
    if (d.cart.cards.length && !await confirm('Kartu teks diisi ulang dari teks di naskah rekam. Lanjut?')) return
    commit(() => (d.cart.cards = cardsFromShots(d.shoot.shots, total.value)))
  }

  // ---------- lanes, markers ----------
  function toggleTrack(name: keyof CartTracks) {
    const d = doc.value
    if (!d) return
    commit(() => (d.cart.tracks = { ...tracks.value, [name]: !tracks.value[name] }))
  }
  function toggleSubs() {
    const d = doc.value
    if (d) commit(() => (d.cart.auto.subs = !d.cart.auto.subs))
  }
  function toggleLock(lane: LaneName) {
    locks[lane] = !locks[lane]
  }
  function lockedNote(lane: string) {
    ed.toast.info(`Track ${lane} terkunci. Buka gemboknya di kepala track dulu.`)
  }
  function mark() {
    const d = doc.value
    if (d) commit(() => (d.cart.marks = toggleMark(marks.value, t.value)))
  }
  function setMarks(list: number[]) {
    const d = doc.value
    if (d) commit(() => (d.cart.marks = normalizeMarks(list)))
  }

  // ---------- music ----------
  const musicUpload = ref<number | null>(null)
  async function pickMusic(file: File) {
    musicUpload.value = 0
    await ed.uploadMusic(file, (p) => {
      musicUpload.value = p
    })
    musicUpload.value = null
    pick.value = doc.value?.cart.music ? { kind: 'music', i: 0 } : null
  }
  function setMusicVolume(pct: number, save: boolean) {
    const m = doc.value?.cart.music
    if (!m) return
    const v = Math.max(0, Math.min(1.5, pct / 100))
    if (save) live(() => (m.volume = v), true)
    else live(() => (m.volume = v), false)
  }

  // ---------- footage ----------
  const uploads = ref<Record<string, number>>({})
  async function importFiles(list: FileList | File[] | null) {
    const files = [...(list ?? [])].filter(f => f.type.startsWith('video/') || /\.(mp4|mov|m4v|webm|mkv)$/i.test(f.name))
    if (!files.length) {
      ed.toast.err('Pilih file video: MP4, MOV, M4V, WEBM, atau MKV.')
      return
    }
    uploads.value = Object.fromEntries(files.map(f => [f.name, 0]))
    await ed.uploadClips(files, (name, p) => {
      uploads.value = { ...uploads.value, [name]: p }
    })
    uploads.value = {}
  }
  async function removeClip(c: Clip) {
    if (!await confirm(`Hapus rekaman "${c.name}" dari studio? Potongannya di timeline ikut hilang. File aslinya di HP tidak ikut terhapus.`, { confirmText: 'Hapus rekaman', destructive: true })) return
    await ed.removeClip(c.id)
    pick.value = null
  }

  // ---------- moving the playhead ----------
  function seek(to: number) {
    playing.value = false
    t.value = Math.max(0, Math.min(total.value, Math.round(to * FPS) / FPS))
  }
  const step = (frames: number) => seek(t.value + frames / FPS)
  /** The previous or next edit point (a segment's start), as ↑ ↓ do in video editors. */
  function jumpEdit(dir: -1 | 1) {
    const points = [...segmentStarts(segs.value), total.value]
    const now = t.value
    const target = dir > 0 ? points.find(p => p > now + 0.01) : [...points].reverse().find(p => p < now - 0.01)
    if (target !== undefined) seek(target)
  }

  // ---------- keys ----------
  function onKey(e: KeyboardEvent) {
    const el = e.target as HTMLElement | null
    if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return
    const ctrl = e.ctrlKey || e.metaKey
    const k = e.key.toLowerCase()
    const hit = (fn: () => void) => {
      e.preventDefault()
      fn()
    }
    if (ctrl && !e.altKey) {
      if (k === 'z' && !e.shiftKey) return hit(undo)
      if ((k === 'z' && e.shiftKey) || k === 'y') return hit(redo)
      if (k === 'b') return hit(() => split())
      if (k === 'd') return hit(duplicate)
      if (k === '=' || k === '+') return hit(() => (zoom.value = Math.min(12, zoom.value * 1.5)))
      if (k === '-' || k === '_') return hit(() => (zoom.value = Math.max(0.5, zoom.value / 1.5)))
      if (k === '0') return hit(() => (zoom.value = 1))
      return
    }
    if (e.altKey) return
    if (e.key === ' ') return hit(() => segs.value.length && (playing.value = !playing.value))
    if (e.key === '?') return hit(() => (showKeys.value = !showKeys.value))
    if (e.key === 'Escape') {
      pick.value = null
      tool.value = 'select'
      showKeys.value = false
      return
    }
    if (k === 's') return hit(() => split())
    if (k === 'q') return hit(() => trimHere('left'))
    if (k === 'w') return hit(() => trimHere('right'))
    if (k === 'a') return hit(() => (tool.value = 'select'))
    if (k === 'b') return hit(() => (tool.value = 'blade'))
    if (k === 'n') return hit(() => (snap.value = !snap.value))
    if (k === 'm') return hit(mark)
    if (e.key === 'Delete' || e.key === 'Backspace') return pick.value ? hit(removePicked) : undefined
    if (e.key === 'ArrowLeft') return hit(() => (e.shiftKey ? seek(t.value - 1) : step(-1)))
    if (e.key === 'ArrowRight') return hit(() => (e.shiftKey ? seek(t.value + 1) : step(1)))
    if (e.key === 'ArrowUp') return hit(() => jumpEdit(-1))
    if (e.key === 'ArrowDown') return hit(() => jumpEdit(1))
    if (e.key === 'Home') return hit(() => seek(0))
    if (e.key === 'End') return hit(() => seek(total.value))
  }

  return {
    ed, doc, t, playing, pick, tool, snap, zoom, locks, showKeys,
    segs, total, tracks, marks, subsOn, captions, pickedSeg, pickedCard, clipOf,
    canUndo, canRedo, undo, redo,
    split, cutAt, trimHere, removePicked, duplicate, tune, tuneDone, onTrim, onMoveSeg, insertClip, resetTimeline, setTrim, setLoud,
    addCard, onCardEdit, setCard, refillCards,
    toggleTrack, toggleSubs, toggleLock, mark, setMarks,
    musicUpload, pickMusic, setMusicVolume,
    uploads, importFiles, removeClip,
    seek, step, jumpEdit, onKey,
  }
}

export type CartEditor = ReturnType<typeof createCartEditor>
export const CART_EDITOR: InjectionKey<CartEditor> = Symbol('cart-editor')

export function useCartEditor(): CartEditor {
  const c = inject(CART_EDITOR)
  if (!c) throw new Error('useCartEditor() di luar editor video keranjang')
  return c
}
