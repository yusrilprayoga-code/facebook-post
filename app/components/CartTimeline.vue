<script setup lang="ts">
// The cart video's timeline, as in a video editor: lane heads (sound, visibility, lock), the ruler with the markers,
// the footage lane (segments with the clips' frames: drag to reorder, pull the edges to trim, the blade cuts where
// it is clicked), the text lane (cards: drag, pull the right edge), the subtitles, the music. Clips dragged from the
// media panel or video files dropped from the computer go in here. Snapping pulls edges to the playhead, the
// segment edges, the other cards and the markers.
import { STRIP_H, STRIP_W, insertIndexAt, segmentLength, segmentStarts, snapTime, stripStep, timecode } from '~~/shared/video/timeline'
import type { Segment } from '~~/shared/video/types'

const c = useCartEditor()
const { doc } = c
const videoId = c.ed.id

const scroller = ref<HTMLDivElement | null>(null)
const root = ref<HTMLDivElement | null>(null)
const width = ref(800)
const boxH = ref(200)
let ro: ResizeObserver | undefined
let rh: ResizeObserver | undefined
onMounted(() => {
  ro = new ResizeObserver(([e]) => {
    if (e) width.value = Math.max(300, e.contentRect.width)
  })
  if (scroller.value) ro.observe(scroller.value)
  rh = new ResizeObserver(([e]) => {
    if (e) boxH.value = e.contentRect.height
  })
  if (root.value) rh.observe(root.value)
})
onBeforeUnmount(() => {
  ro?.disconnect()
  rh?.disconnect()
})

// the footage lane takes the height the timeline was given (the other lanes keep theirs): a taller timeline
// shows bigger frames
const OTHER_LANES = 28 + 48 + 28 + 32
const vh = computed(() => Math.round(Math.min(320, Math.max(44, boxH.value - OTHER_LANES - 12))))

const segs = computed(() => c.segs.value)
const cards = computed(() => doc.value?.cart.cards ?? [])
const music = computed(() => doc.value?.cart.music ?? null)
const total = computed(() => c.total.value)
const span = computed(() => Math.max(total.value, 5))
const pps = computed(() => ((width.value - 40) / span.value) * c.zoom.value) // pixels per second
const innerW = computed(() => Math.max(width.value, span.value * pps.value + 40))
const starts = computed(() => segmentStarts(segs.value))
const clipOf = (id: string) => doc.value?.cart.clips.find(x => x.id === id)

const ticks = computed(() => {
  const step = [0.5, 1, 2, 5, 10, 15, 30, 60].find(s => s * pps.value >= 64) ?? 60
  return Array.from({ length: Math.floor(span.value / step) + 1 }, (_, k) => k * step)
})
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}${s % 1 ? `.${Math.round((s % 1) * 10)}` : ''}`

function stripStyle(s: Segment) {
  const clip = clipOf(s.clip)
  if (!clip) return {}
  const h = vh.value - 12
  const fw = (STRIP_W * h) / STRIP_H
  return {
    // the frame size in the address: a strip the browser kept from another size is not used
    backgroundImage: `url(/api/video/${encodeURIComponent(videoId.value)}/clip/${encodeURIComponent(clip.id)}/strip?s=${STRIP_W}x${STRIP_H})`,
    backgroundSize: `auto ${h}px`,
    backgroundPositionX: `${-(s.from / stripStep(clip.seconds)) * fw}px`,
  }
}

// ---------- snapping ----------

/** The points an edge can be pulled to: playhead, segment edges, cards, markers (but not the thing dragged). */
function snapPoints(skipCard = -1): number[] {
  const pts = [c.t.value, 0, total.value, ...starts.value, ...c.marks.value]
  cards.value.forEach((k, i) => {
    if (i !== skipCard) pts.push(k.start, k.start + k.seconds)
  })
  return pts
}
const snapped = (t: number, skipCard = -1) => (c.snap.value ? snapTime(t, snapPoints(skipCard), 8 / pps.value) : t)

// ---------- dragging ----------

type Drag =
  | { kind: 'scrub' }
  | { kind: 'seg'; i: number; x0: number; moved: boolean }
  | { kind: 'trim'; i: number; edge: 'start' | 'end'; x0: number; base: number; speed: number; last: number }
  | { kind: 'card'; i: number; x0: number; start0: number; moved: boolean; last: number }
  | { kind: 'cardEnd'; i: number; x0: number; s0: number; last: number }
let drag: Drag | null = null
let pointer = -1
const dropAt = ref<number | null>(null)
const filesOver = ref(false)
const bladeX = ref<number | null>(null)

function xOf(e: { clientX: number }): number {
  const el = scroller.value as HTMLDivElement
  const r = el.getBoundingClientRect()
  return e.clientX - r.left + el.scrollLeft - 20
}
const timeAt = (e: { clientX: number }) => Math.max(0, Math.min(total.value, xOf(e) / pps.value))

function begin(d: Drag, e: PointerEvent) {
  drag = d
  pointer = e.pointerId
  try {
    scroller.value?.setPointerCapture(e.pointerId)
  } catch {}
  e.preventDefault()
}

function onScrub(e: PointerEvent) {
  if (e.button !== 0) return
  c.playing.value = false
  c.t.value = timeAt(e)
  begin({ kind: 'scrub' }, e)
}
function onSeg(i: number, e: PointerEvent) {
  if (e.button !== 0) return
  // the blade cuts where it is pressed
  if (c.tool.value === 'blade') {
    e.preventDefault()
    c.cutAt(timeAt(e))
    return
  }
  c.pick.value = { kind: 'seg', i }
  if (c.locks.video) {
    c.t.value = timeAt(e)
    return
  }
  begin({ kind: 'seg', i, x0: e.clientX, moved: false }, e)
}
function onTrim(i: number, edge: 'start' | 'end', e: PointerEvent) {
  const s = segs.value[i]
  if (!s || e.button !== 0 || c.tool.value === 'blade') return
  c.pick.value = { kind: 'seg', i }
  if (c.locks.video) return
  const base = edge === 'start' ? s.from : s.to
  begin({ kind: 'trim', i, edge, x0: e.clientX, base, speed: s.speed, last: base }, e)
}
function onCard(i: number, e: PointerEvent) {
  const k = cards.value[i]
  if (!k || e.button !== 0) return
  c.pick.value = { kind: 'card', i }
  if (c.locks.text) {
    c.t.value = Math.min(total.value, k.start + 0.05)
    return
  }
  begin({ kind: 'card', i, x0: e.clientX, start0: k.start, moved: false, last: k.start }, e)
}
function onCardEnd(i: number, e: PointerEvent) {
  const k = cards.value[i]
  if (!k || e.button !== 0) return
  c.pick.value = { kind: 'card', i }
  if (c.locks.text) return
  begin({ kind: 'cardEnd', i, x0: e.clientX, s0: k.seconds, last: k.seconds }, e)
}

/** Where a dragged segment would land: before the first segment whose middle is right of the pointer. */
function landing(x: number): number {
  const mids = segs.value.map((s, k) => ((starts.value[k] ?? 0) + segmentLength(s) / 2) * pps.value)
  const k = mids.findIndex(m => x < m)
  return k < 0 ? segs.value.length : k
}

function onMove(e: PointerEvent) {
  const d = drag
  if (!d) {
    // the blade shows where it would cut
    const onVideo = !!(e.target as HTMLElement).closest('.track.v .seg')
    bladeX.value = c.tool.value === 'blade' && onVideo ? xOf(e) : null
    return
  }
  if (d.kind === 'scrub') {
    c.t.value = timeAt(e)
  } else if (d.kind === 'seg') {
    if (!d.moved && Math.abs(e.clientX - d.x0) < 5) return
    d.moved = true
    dropAt.value = landing(xOf(e))
  } else if (d.kind === 'trim') {
    let clipTime = d.base + ((e.clientX - d.x0) / pps.value) * d.speed
    const s = segs.value[d.i]
    if (s && d.edge === 'end') {
      // the end edge sits on the timeline at start + (to - from) / speed: snap it there
      const start = starts.value[d.i] ?? 0
      const T = snapped(start + (clipTime - s.from) / s.speed)
      clipTime = s.from + (T - start) * s.speed
    }
    d.last = clipTime
    c.onTrim(d.i, d.edge, clipTime, false)
  } else if (d.kind === 'card') {
    if (!d.moved && Math.abs(e.clientX - d.x0) < 4) return
    d.moved = true
    const k = cards.value[d.i]
    let start = d.start0 + (e.clientX - d.x0) / pps.value
    if (k) {
      // the card's start or its end, whichever is nearer a point
      const a = snapped(start, d.i)
      const b = snapped(start + k.seconds, d.i) - k.seconds
      start = Math.abs(a - start) <= Math.abs(b - start) && a !== start ? a : b !== start ? b : start
    }
    start = Math.max(0, Math.min(Math.max(0, total.value - 0.2), Math.round(start * 10) / 10))
    d.last = start
    c.onCardEdit(d.i, { start }, false)
  } else {
    const k = cards.value[d.i]
    let seconds = d.s0 + (e.clientX - d.x0) / pps.value
    if (k) seconds = snapped(k.start + seconds, d.i) - k.start
    seconds = Math.max(0.5, Math.min(30, Math.round(seconds * 10) / 10))
    d.last = seconds
    c.onCardEdit(d.i, { seconds }, false)
  }
}

function onUp(e: PointerEvent) {
  const d = drag
  drag = null
  try {
    if (pointer >= 0 && scroller.value?.hasPointerCapture(pointer)) scroller.value.releasePointerCapture(pointer)
  } catch {}
  pointer = -1
  if (!d) return
  if (d.kind === 'seg') {
    const to = dropAt.value
    dropAt.value = null
    if (d.moved && to !== null) {
      const dest = to > d.i ? to - 1 : to
      if (dest !== d.i) c.onMoveSeg(d.i, dest)
    } else {
      c.t.value = timeAt(e)
    }
  } else if (d.kind === 'trim') {
    c.onTrim(d.i, d.edge, d.last, true)
  } else if (d.kind === 'card') {
    if (d.moved) c.onCardEdit(d.i, { start: d.last }, true)
    else c.t.value = Math.min(total.value, (cards.value[d.i]?.start ?? 0) + 0.05)
  } else if (d.kind === 'cardEnd') {
    c.onCardEdit(d.i, { seconds: d.last }, true)
  }
}

function onWheel(e: WheelEvent) {
  if (!e.ctrlKey && !e.metaKey) return
  e.preventDefault()
  c.zoom.value = Math.max(0.5, Math.min(12, c.zoom.value * Math.exp(-e.deltaY * 0.0025)))
}

// ---------- dropping: a clip from the media panel, or video files from the computer ----------

const CLIP_TYPE = 'application/x-studio-clip'
const carries = (e: DragEvent, type: string) => [...(e.dataTransfer?.types ?? [])].includes(type)

function onDragOver(e: DragEvent) {
  if (carries(e, CLIP_TYPE)) {
    e.preventDefault()
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'
    dropAt.value = insertIndexAt(segs.value, timeAt(e))
  } else if (carries(e, 'Files')) {
    e.preventDefault()
    filesOver.value = true
  }
}
function onDragLeave(e: DragEvent) {
  if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node | null)) {
    dropAt.value = null
    filesOver.value = false
  }
}
function onDrop(e: DragEvent) {
  const id = e.dataTransfer?.getData(CLIP_TYPE)
  const at = dropAt.value
  dropAt.value = null
  filesOver.value = false
  if (id) {
    e.preventDefault()
    c.insertClip(id, at ?? segs.value.length)
  } else if (e.dataTransfer?.files?.length) {
    e.preventDefault()
    c.importFiles(e.dataTransfer.files)
  }
}

// the playhead stays in sight while playing
watch(c.t, (v) => {
  const el = scroller.value
  if (!el || drag) return
  const x = v * pps.value + 20
  if (x < el.scrollLeft + 30 || x > el.scrollLeft + el.clientWidth - 30) el.scrollLeft = Math.max(0, x - el.clientWidth / 3)
})

const segPicked = (i: number) => c.pick.value?.kind === 'seg' && c.pick.value.i === i
const cardPicked = (i: number) => c.pick.value?.kind === 'card' && c.pick.value.i === i
const fileInput = ref<HTMLInputElement | null>(null)
function onPick(e: Event) {
  const input = e.target as HTMLInputElement
  c.importFiles(input.files)
  input.value = ''
}
</script>

<template>
  <div ref="root" class="tl" :class="{ blade: c.tool.value === 'blade' }" :style="{ '--vh': `${vh}px` }">
    <div class="heads">
      <span class="head ruler-head mono">{{ timecode(c.t.value) }}</span>
      <div class="head v" :class="{ off: c.tracks.value.videoMuted }">
        <UiIcon name="film" :size="16" /><span class="nm">Video</span>
        <button v-tip="c.tracks.value.videoMuted ? 'Suara rekaman dimatikan: nyalakan' : 'Matikan suara rekaman'" type="button" :aria-label="c.tracks.value.videoMuted ? 'Nyalakan suara rekaman' : 'Matikan suara rekaman'" :aria-pressed="c.tracks.value.videoMuted" @click="c.toggleTrack('videoMuted')"><UiIcon :name="c.tracks.value.videoMuted ? 'mute' : 'volume'" :size="16" /></button>
        <button v-tip="c.locks.video ? 'Buka kunci track' : 'Kunci track (tidak bisa diedit)'" type="button" :aria-label="c.locks.video ? 'Buka kunci video' : 'Kunci video'" :aria-pressed="c.locks.video" @click="c.toggleLock('video')"><UiIcon :name="c.locks.video ? 'lock' : 'unlock'" :size="16" /></button>
      </div>
      <div class="head x" :class="{ off: c.tracks.value.textHidden }">
        <UiIcon name="text" :size="16" /><span class="nm">Teks</span>
        <button v-tip="c.tracks.value.textHidden ? 'Kartu disembunyikan: tampilkan' : 'Sembunyikan kartu di video'" type="button" :aria-label="c.tracks.value.textHidden ? 'Tampilkan kartu' : 'Sembunyikan kartu'" :aria-pressed="c.tracks.value.textHidden" @click="c.toggleTrack('textHidden')"><UiIcon :name="c.tracks.value.textHidden ? 'eye-off' : 'eye'" :size="16" /></button>
        <button v-tip="c.locks.text ? 'Buka kunci track' : 'Kunci track (tidak bisa diedit)'" type="button" :aria-label="c.locks.text ? 'Buka kunci teks' : 'Kunci teks'" :aria-pressed="c.locks.text" @click="c.toggleLock('text')"><UiIcon :name="c.locks.text ? 'lock' : 'unlock'" :size="16" /></button>
      </div>
      <div class="head s" :class="{ off: !c.subsOn.value }">
        <UiIcon name="subtitle" :size="16" /><span class="nm">Subtitle</span>
        <button v-tip="c.subsOn.value ? 'Sembunyikan subtitle di video' : 'Subtitle disembunyikan: tampilkan'" type="button" :aria-label="c.subsOn.value ? 'Sembunyikan subtitle' : 'Tampilkan subtitle'" :aria-pressed="!c.subsOn.value" @click="c.toggleSubs()"><UiIcon :name="c.subsOn.value ? 'eye' : 'eye-off'" :size="16" /></button>
      </div>
      <div class="head m" :class="{ off: c.tracks.value.musicMuted }">
        <UiIcon name="music" :size="16" /><span class="nm">Musik</span>
        <button v-tip="c.tracks.value.musicMuted ? 'Musik dimatikan: nyalakan' : 'Matikan musik'" type="button" :aria-label="c.tracks.value.musicMuted ? 'Nyalakan musik' : 'Matikan musik'" :aria-pressed="c.tracks.value.musicMuted" @click="c.toggleTrack('musicMuted')"><UiIcon :name="c.tracks.value.musicMuted ? 'mute' : 'volume'" :size="16" /></button>
      </div>
    </div>
    <div
      ref="scroller"
      class="scroll"
      :class="{ 'files-over': filesOver }"
      @pointermove="onMove"
      @pointerup="onUp"
      @pointercancel="onUp"
      @pointerleave="bladeX = null"
      @wheel="onWheel"
      @dragover="onDragOver"
      @dragleave="onDragLeave"
      @drop="onDrop"
    >
      <div class="inner" :style="{ width: `${innerW}px` }">
        <div class="ruler" @pointerdown="onScrub">
          <span v-for="s in ticks" :key="s" class="tick mono" :style="{ left: `${20 + s * pps}px` }">{{ clock(s) }}</span>
          <button
            v-for="m in c.marks.value"
            :key="`m${m}`"
            v-tip="'Penanda: klik untuk ke sini, klik dua kali untuk menghapus'"
            type="button"
            class="mk"
            :style="{ left: `${20 + m * pps}px` }"
            :aria-label="`Penanda di ${m.toFixed(1)} detik`"
            @pointerdown.stop
            @click="c.seek(m)"
            @dblclick="c.setMarks(c.marks.value.filter(x => x !== m))"
          >
            <UiIcon name="flag" :size="12" />
          </button>
        </div>

        <div class="track v" :class="{ muted: c.tracks.value.videoMuted, locked: c.locks.video }" @pointerdown.self="onScrub">
          <div
            v-for="(s, i) in segs"
            :key="s.id"
            class="seg"
            :class="{ on: segPicked(i), quiet: s.volume === 0 }"
            :style="{ left: `${20 + (starts[i] ?? 0) * pps}px`, width: `${Math.max(6, segmentLength(s) * pps - 2)}px`, ...stripStyle(s) }"
            :title="`${clipOf(s.clip)?.name ?? ''} · ${s.from.toFixed(1)}–${s.to.toFixed(1)} dtk${s.speed !== 1 ? ` · ${s.speed}×` : ''}${s.volume !== 1 ? ` · suara ${Math.round(s.volume * 100)}%` : ''}${s.flip ? ' · dicerminkan' : ''}`"
            @pointerdown="onSeg(i, $event)"
          >
            <span class="grip l" @pointerdown.stop="onTrim(i, 'start', $event)" />
            <span v-if="s.speed !== 1 || s.volume !== 1 || s.flip" class="badge mono">{{ s.speed !== 1 ? `${s.speed}×` : '' }}{{ s.volume === 0 ? ' bisu' : s.volume !== 1 ? ` ${Math.round(s.volume * 100)}%` : '' }}{{ s.flip ? ' cermin' : '' }}</span>
            <span class="grip r" @pointerdown.stop="onTrim(i, 'end', $event)" />
          </div>
          <span v-if="dropAt !== null" class="drop" :style="{ left: `${20 + (dropAt < segs.length ? starts[dropAt] ?? 0 : total) * pps - 2}px` }" />
          <div v-if="!segs.length" class="empty-track">
            <span class="mono">Seret video ke sini dari komputer atau dari panel Media, atau</span>
            <button type="button" class="btn sm" @click="fileInput?.click()"><UiIcon name="upload" :size="16" /> Impor video</button>
            <input ref="fileInput" type="file" accept="video/*,.mp4,.mov,.m4v,.webm,.mkv" multiple class="sr-only" @change="onPick">
          </div>
        </div>

        <div class="track x" :class="{ muted: c.tracks.value.textHidden, locked: c.locks.text }" @pointerdown.self="onScrub">
          <div
            v-for="(k, i) in cards"
            :key="i"
            class="card"
            :class="[k.place, { on: cardPicked(i) }]"
            :style="{ left: `${20 + k.start * pps}px`, width: `${Math.max(10, k.seconds * pps - 2)}px` }"
            :title="k.text.replace(/\*/g, '')"
            @pointerdown="onCard(i, $event)"
          >
            <span class="txt">{{ k.text.replace(/\*/g, '') }}</span>
            <span class="grip r" @pointerdown.stop="onCardEnd(i, $event)" />
          </div>
        </div>

        <div class="track s" :class="{ muted: !c.subsOn.value }" @pointerdown.self="onScrub">
          <button
            v-for="(k, i) in c.captions.value"
            :key="i"
            type="button"
            class="cap"
            :style="{ left: `${20 + k.start * pps}px`, width: `${Math.max(4, (k.end - k.start) * pps - 1)}px` }"
            :title="k.text"
            @pointerdown.stop
            @click="c.seek(k.start + 0.01)"
          >
            {{ k.text }}
          </button>
        </div>

        <div class="track m" :class="{ muted: c.tracks.value.musicMuted }" @pointerdown.self="onScrub">
          <button v-if="music" type="button" class="mus" :class="{ on: c.pick.value?.kind === 'music' }" :style="{ left: '20px', width: `${Math.max(20, total * pps - 2)}px` }" @pointerdown.stop @click="c.pick.value = { kind: 'music', i: 0 }">
            <UiIcon name="music" :size="12" /> {{ music.name }} · {{ Math.round(music.volume * 100) }}%
          </button>
        </div>

        <span v-for="m in c.marks.value" :key="`l${m}`" class="markline" :style="{ left: `${20 + m * pps}px` }" />
        <div class="playhead" :style="{ left: `${20 + c.t.value * pps}px` }"><span /></div>
        <span v-if="bladeX !== null" class="bladeline" :style="{ left: `${20 + bladeX}px` }" />
        <div v-if="filesOver" class="files-note mono">Lepas untuk mengimpor video ke ujung timeline</div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.tl {
  display: grid;
  grid-template-columns: 148px minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr);
  overflow: hidden;
  border-top: 1px solid var(--line);
  background: var(--bg-deep);
  user-select: none;
}
.heads {
  display: grid;
  grid-template-rows: 28px var(--vh, 56px) 48px 28px 32px;
  align-content: start;
  border-right: 1px solid var(--line);
}
.head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 8px 0 12px;
  font: 500 12px var(--ui);
  color: var(--paper-2);
  border-bottom: 1px solid var(--line);
}
.head .nm {
  flex: 1;
  min-width: 0;
}
.head button {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--muted);
  cursor: pointer;
  transition: background-color 0.12s var(--ease), color 0.12s var(--ease);
}
.head button:hover {
  background: var(--raise);
  color: var(--paper);
}
.head button[aria-pressed='true'] {
  color: var(--paper);
}
.head.off .nm,
.head.off > .ui-icon {
  color: var(--muted);
}
.ruler-head {
  font-size: 11px;
  color: var(--paper);
  font-variant-numeric: tabular-nums;
}
.scroll {
  overflow-x: auto;
  overflow-y: hidden;
  position: relative;
}
.scroll.files-over {
  outline: 2px dashed var(--paper-2);
  outline-offset: -4px;
}
.inner {
  position: relative;
  display: grid;
  grid-template-rows: 28px var(--vh, 56px) 48px 28px 32px;
}
.ruler {
  position: relative;
  border-bottom: 1px solid var(--line);
  cursor: ew-resize;
}
.tick {
  position: absolute;
  top: 0;
  height: 100%;
  padding-left: 4px;
  font-size: 11px;
  color: var(--muted);
  border-left: 1px solid var(--line-2);
  line-height: 26px;
  pointer-events: none;
}
.mk {
  position: absolute;
  top: 2px;
  margin-left: -6px;
  display: grid;
  place-items: center;
  width: 14px;
  height: 22px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--paper);
  cursor: pointer;
}
.markline {
  position: absolute;
  top: 28px;
  bottom: 0;
  width: 1px;
  background: rgba(239, 234, 223, 0.28);
  pointer-events: none;
}
.track {
  position: relative;
  border-bottom: 1px solid var(--line);
}
.track.muted .seg,
.track.muted .card,
.track.muted .cap,
.track.muted .mus {
  opacity: 0.45;
}
.track.locked {
  background-image: repeating-linear-gradient(135deg, rgba(239, 234, 223, 0.03) 0 6px, transparent 6px 12px);
}
.seg {
  position: absolute;
  top: 5px;
  height: calc(var(--vh, 56px) - 10px);
  border-radius: 5px;
  background-color: #2b2a25;
  background-repeat: repeat-x;
  border: 2px solid #3d3c35;
  box-sizing: border-box;
  cursor: grab;
  overflow: hidden;
}
.blade .seg {
  cursor: crosshair;
}
.track.locked .seg,
.track.locked .card {
  cursor: default;
}
.seg.on {
  border-color: #fff;
  box-shadow: 0 0 0 1px #000;
}
.seg.quiet::after {
  content: '';
  position: absolute;
  inset: 0;
  background: rgba(0, 0, 0, 0.35);
}
.seg .badge {
  position: absolute;
  left: 12px;
  bottom: 3px;
  padding: 1px 5px;
  font-size: 10px;
  border-radius: 3px;
  background: rgba(0, 0, 0, 0.75);
  color: var(--paper);
  z-index: 1;
}
.grip {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 9px;
  cursor: ew-resize;
  z-index: 2;
  background: rgba(255, 255, 255, 0);
  transition: background-color 0.12s var(--ease);
}
.blade .grip,
.track.locked .grip {
  display: none;
}
.grip.l {
  left: 0;
}
.grip.r {
  right: 0;
}
.seg:hover .grip,
.seg.on .grip {
  background: rgba(255, 255, 255, 0.85);
}
.seg.on .grip.l {
  border-radius: 3px 0 0 3px;
}
.seg.on .grip.r {
  border-radius: 0 3px 3px 0;
}
.drop {
  position: absolute;
  top: 2px;
  bottom: 2px;
  width: 4px;
  border-radius: 2px;
  background: var(--hl);
  pointer-events: none;
}
.empty-track {
  position: absolute;
  left: 28px;
  top: 12px;
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 11px;
  color: var(--muted);
}
/* two lanes, as on the screen: top cards above, bottom cards below (they often show at the same time) */
.card {
  position: absolute;
  top: 3px;
  height: 19px;
  border-radius: 4px;
  background: #3a3418;
  border: 1px solid #77661c;
  color: #ffe98a;
  font: 600 11px/17px var(--ui);
  cursor: grab;
  overflow: hidden;
  box-sizing: border-box;
}
.card.bawah {
  top: 25px;
  background: #18303a;
  border-color: #23677d;
  color: #a6e4f7;
}
.card.on {
  border-color: #fff;
}
.card .txt {
  display: block;
  padding: 0 12px 0 6px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  pointer-events: none;
}
.card .grip {
  width: 7px;
}
.card:hover .grip,
.card.on .grip {
  background: rgba(255, 255, 255, 0.7);
}
.cap {
  position: absolute;
  top: 4px;
  height: 20px;
  padding: 0 3px;
  border: 0;
  border-radius: 3px;
  background: #262b31;
  color: #c3ccd6;
  font: 500 10px/20px var(--ui);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  cursor: pointer;
  text-align: left;
}
.mus {
  position: absolute;
  top: 4px;
  height: 24px;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 8px;
  border: 1px solid #2e5a3b;
  border-radius: 4px;
  background: #16301f;
  color: #8fe0a9;
  font: 600 11px var(--ui);
  white-space: nowrap;
  overflow: hidden;
  cursor: pointer;
}
.mus.on {
  border-color: #fff;
}
.playhead {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 2px;
  margin-left: -1px;
  background: #fff;
  pointer-events: none;
  z-index: 3;
}
.playhead span {
  position: absolute;
  top: 0;
  left: -5px;
  width: 12px;
  height: 12px;
  border-radius: 2px 2px 6px 6px;
  background: #fff;
}
.bladeline {
  position: absolute;
  top: 28px;
  height: var(--vh, 56px);
  width: 1px;
  margin-left: -0.5px;
  background: var(--red);
  pointer-events: none;
  z-index: 4;
}
.files-note {
  position: absolute;
  left: 50%;
  top: 40px;
  transform: translateX(-50%);
  padding: 4px 8px;
  border-radius: 4px;
  background: rgba(11, 11, 10, 0.9);
  color: var(--paper);
  font-size: 11px;
  pointer-events: none;
  z-index: 5;
}
</style>
