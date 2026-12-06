<script setup lang="ts">
// The fact video's timeline: its scenes as blocks as long as they last, each with its picture. Click to choose,
// drag to put it elsewhere, pull the right edge to make it last longer or shorter.
import type { VideoScene } from '~~/shared/video/types'

const props = defineProps<{
  scenes: VideoScene[]
  seconds: number[] // how long each scene lasts (its own length, or the automatic one)
  frame: (i: number, w: number) => string
  label: (s: VideoScene) => string
}>()
const emit = defineEmits<{
  seconds: [index: number, seconds: number, done: boolean]
  move: [from: number, to: number]
}>()
const sel = defineModel<number>('sel', { required: true })

const scroller = ref<HTMLDivElement | null>(null)
const width = ref(800)
let ro: ResizeObserver | undefined
onMounted(() => {
  ro = new ResizeObserver(([e]) => {
    if (e) width.value = Math.max(300, e.contentRect.width)
  })
  if (scroller.value) ro.observe(scroller.value)
})
onBeforeUnmount(() => ro?.disconnect())

const total = computed(() => props.seconds.reduce((a, b) => a + b, 0))
const pps = computed(() => Math.max(18, (width.value - 40) / Math.max(total.value, 5)))
// the pictures are drawn as wide as the widest block needs (steps of 120 px, so a drag does not refetch each pixel)
const thumbW = computed(() => {
  const widest = Math.max(120, ...props.seconds.map(s => s * pps.value))
  return Math.min(720, Math.ceil(widest / 120) * 120)
})
const starts = computed(() => {
  let t = 0
  return props.seconds.map((s) => {
    const at = t
    t += s
    return at
  })
})

type Drag = { kind: 'move'; i: number; x0: number; moved: boolean } | { kind: 'len'; i: number; x0: number; s0: number; last: number }
let drag: Drag | null = null
const dropAt = ref<number | null>(null)

function xOf(e: PointerEvent): number {
  const el = scroller.value as HTMLDivElement
  return e.clientX - el.getBoundingClientRect().left + el.scrollLeft - 20
}
function begin(d: Drag, e: PointerEvent) {
  drag = d
  try {
    scroller.value?.setPointerCapture(e.pointerId)
  } catch {}
  e.preventDefault()
}
function onBlock(i: number, e: PointerEvent) {
  if (e.button !== 0) return
  sel.value = i
  begin({ kind: 'move', i, x0: e.clientX, moved: false }, e)
}
function onEdge(i: number, e: PointerEvent) {
  if (e.button !== 0) return
  sel.value = i
  begin({ kind: 'len', i, x0: e.clientX, s0: props.seconds[i] ?? 3, last: props.seconds[i] ?? 3 }, e)
}
function onMove(e: PointerEvent) {
  const d = drag
  if (!d) return
  if (d.kind === 'move') {
    if (!d.moved && Math.abs(e.clientX - d.x0) < 5) return
    d.moved = true
    const x = xOf(e)
    const k = props.seconds.findIndex((s, j) => x < ((starts.value[j] ?? 0) + s / 2) * pps.value)
    dropAt.value = k < 0 ? props.scenes.length : k
  } else {
    const s = Math.max(1, Math.min(20, Math.round((d.s0 + (e.clientX - d.x0) / pps.value) * 10) / 10))
    d.last = s
    emit('seconds', d.i, s, false)
  }
}
function onUp() {
  const d = drag
  drag = null
  if (!d) return
  if (d.kind === 'move') {
    const to = dropAt.value
    dropAt.value = null
    if (d.moved && to !== null) {
      const dest = to > d.i ? to - 1 : to
      if (dest !== d.i) emit('move', d.i, dest)
    }
  } else {
    emit('seconds', d.i, d.last, true)
  }
}
</script>

<template>
  <div class="stl">
    <div ref="scroller" class="scroll" @pointermove="onMove" @pointerup="onUp" @pointercancel="onUp">
      <div class="inner" :style="{ width: `${Math.max(width, total * pps + 40)}px` }">
        <div
          v-for="(s, i) in scenes"
          :key="`${i}-${s.kind}`"
          class="blk"
          :class="{ on: i === sel }"
          :style="{ left: `${20 + (starts[i] ?? 0) * pps}px`, width: `${Math.max(24, (seconds[i] ?? 3) * pps - 3)}px` }"
          :title="`Adegan ${i + 1}: ${label(s)} · ${(seconds[i] ?? 0).toFixed(1)} dtk`"
          @pointerdown="onBlock(i, $event)"
        >
          <img :src="frame(i, thumbW)" alt="" loading="lazy" draggable="false">
          <span class="k mono">{{ i + 1 }} · {{ label(s) }}</span>
          <span class="d mono">{{ (seconds[i] ?? 0).toFixed(1) }}s</span>
          <span class="grip" title="Tarik untuk mengubah lamanya" @pointerdown.stop="onEdge(i, $event)" />
        </div>
        <span v-if="dropAt !== null" class="drop" :style="{ left: `${20 + (dropAt < scenes.length ? starts[dropAt] ?? 0 : total) * pps - 2}px` }" />
      </div>
    </div>
  </div>
</template>

<style scoped>
/* as tall as the timeline area was dragged: the scene frames grow and shrink with it */
.stl {
  display: flex;
  flex-direction: column;
  min-height: 0;
  border-top: 1px solid var(--line);
  background: var(--bg-deep);
  user-select: none;
}
.scroll {
  flex: 1;
  min-height: 0;
  overflow-x: auto;
  overflow-y: hidden;
}
.inner {
  position: relative;
  height: 100%;
  min-height: 72px;
}
.blk {
  position: absolute;
  top: 8px;
  bottom: 12px;
  border: 2px solid #3d3c35;
  border-radius: 6px;
  overflow: hidden;
  background: #22211d;
  cursor: grab;
  box-sizing: border-box;
}
.blk.on {
  border-color: var(--hl);
}
.blk img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  opacity: 0.75;
  pointer-events: none;
}
.blk .k,
.blk .d {
  position: absolute;
  left: 4px;
  padding: 2px 6px;
  font-size: 11px;
  border-radius: 3px;
  background: rgba(0, 0, 0, 0.72);
  color: var(--paper);
  white-space: nowrap;
  max-width: calc(100% - 18px);
  overflow: hidden;
  text-overflow: ellipsis;
}
.blk .k {
  top: 4px;
}
.blk .d {
  bottom: 4px;
}
.grip {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  width: 10px;
  cursor: ew-resize;
  background: rgba(255, 255, 255, 0);
}
.blk:hover .grip,
.blk.on .grip {
  background: rgba(255, 255, 255, 0.85);
}
.drop {
  position: absolute;
  top: 6px;
  bottom: 6px;
  width: 4px;
  border-radius: 2px;
  background: var(--hl);
  pointer-events: none;
}
</style>
