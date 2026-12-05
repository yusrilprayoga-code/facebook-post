<script setup lang="ts">
// The artboard of the editor: a live render of the post, with the photo movable by dragging and
// zoomable with the mouse wheel. Arrow keys nudge, + / - zoom, double click re-centres on the subject.
import { clamp } from '~~/shared/render/ctx'
import { photoFrames, photoSourceRect } from '~~/shared/render/draw'
import type { RenderAssets } from '~~/shared/render/draw'
import type { PhotoLayer } from '~~/shared/render/layers'
import { getTemplate } from '~~/shared/templates'
import type { Brand, PhotoState, PostDoc } from '~~/shared/types'

const props = defineProps<{ post: PostDoc; brand: Brand; assets: RenderAssets; ready: boolean }>()
const emit = defineEmits<{ photo: [patch: { focus: { x: number; y: number }; zoom?: number }]; recenter: [] }>()

const wrap = ref<HTMLDivElement | null>(null)
const canvas = ref<HTMLCanvasElement | null>(null)
const box = reactive({ w: 0, h: 0 })
const tpl = computed(() => getTemplate(props.post.templateId))
const hover = ref<PhotoLayer | null>(null)
const dragging = ref(false)

// ---------- size: fit the artboard in the column, leaving room for the crop marks ----------

let ro: ResizeObserver | null = null
function fit() {
  const el = wrap.value
  if (!el) return
  const padX = 64
  const padY = 70
  const ratio = tpl.value.size.w / tpl.value.size.h
  const w = Math.min(el.clientWidth - padX * 2, (el.clientHeight - padY * 2) * ratio)
  box.w = Math.max(120, Math.floor(w))
  box.h = Math.round(box.w / ratio)
  schedule()
}
onMounted(() => {
  ro = new ResizeObserver(fit)
  if (wrap.value) ro.observe(wrap.value)
  fit()
})
onBeforeUnmount(() => {
  ro?.disconnect()
  cancelAnimationFrame(raf)
})
watch(() => props.post.templateId, () => nextTick(fit))

// ---------- drawing ----------

let raf = 0
function schedule() {
  if (raf) return
  raf = requestAnimationFrame(() => {
    raf = 0
    if (canvas.value && props.ready && box.w) paintPost(canvas.value, props.post, props.brand, props.assets, box.w)
  })
}
watch(() => [props.post, props.brand, props.assets, props.ready], schedule, { deep: true })

// ---------- photo interaction ----------

function toTemplate(e: { clientX: number; clientY: number }) {
  const r = (canvas.value as HTMLCanvasElement).getBoundingClientRect()
  return { x: ((e.clientX - r.left) / r.width) * tpl.value.size.w, y: ((e.clientY - r.top) / r.height) * tpl.value.size.h }
}

/** The biggest movable photo frame under a point (frames with a fixed focus, like the thin strip, follow the main one). */
function frameAt(x: number, y: number): PhotoLayer | null {
  if (!props.post.photo) return null
  const hits = photoFrames(props.post, props.brand).filter(
    f => !f.focus && f.zoom === undefined && x >= f.rect.x && x <= f.rect.x + f.rect.w && y >= f.rect.y && y <= f.rect.y + f.rect.h,
  )
  return hits.sort((a, b) => b.rect.w * b.rect.h - a.rect.w * a.rect.h)[0] ?? null
}

function mainFrame(): PhotoLayer | null {
  const frames = photoFrames(props.post, props.brand).filter(f => !f.focus && f.zoom === undefined)
  return frames.sort((a, b) => b.rect.w * b.rect.h - a.rect.w * a.rect.h)[0] ?? null
}

/** The focus that makes the frame show exactly this source rectangle. */
function focusOf(layer: PhotoLayer, photo: PhotoState, sx: number, sy: number, s: number) {
  const view = layer.view ?? layer.rect
  const R = photo.region
  const fx = sx + (view.x + view.w / 2 - layer.rect.x) / s
  const fy = sy + (view.y + view.h / 2 - layer.rect.y) / s
  return { x: clamp((fx - R.x) / R.w, 0, 1), y: clamp((fy - R.y) / R.h, 0, 1) }
}

/**
 * Snap the focus to what the frame really shows (the picture stops at its edges), but only on an axis
 * that has room to move: the other axis keeps the detected subject position for other templates.
 */
function settle(layer: PhotoLayer, photo: PhotoState, focus: { x: number; y: number }, zoom: number) {
  const tmp = { ...photo, focus: { x: clamp(focus.x, 0, 1), y: clamp(focus.y, 0, 1) }, zoom }
  const r = photoSourceRect(layer, tmp)
  const f = focusOf(layer, tmp, r.sx, r.sy, r.scale)
  const R = photo.region
  return { x: r.sw < R.w - 0.5 ? f.x : photo.focus.x, y: r.sh < R.h - 0.5 ? f.y : photo.focus.y }
}

let drag: { layer: PhotoLayer; x: number; y: number; id: number } | null = null

function onDown(e: PointerEvent) {
  if (e.button !== 0 || !props.post.photo || !canvas.value) return
  const p = toTemplate(e)
  const layer = frameAt(p.x, p.y)
  if (!layer) return
  drag = { layer, x: p.x, y: p.y, id: e.pointerId }
  dragging.value = true
  canvas.value.setPointerCapture(e.pointerId)
  e.preventDefault()
}

function onMove(e: PointerEvent) {
  if (!canvas.value) return
  const p = toTemplate(e)
  const photo = props.post.photo
  if (!drag || !photo) {
    hover.value = frameAt(p.x, p.y)
    return
  }
  const s = photoSourceRect(drag.layer, photo).scale
  const R = photo.region
  const want = { x: photo.focus.x - (p.x - drag.x) / s / R.w, y: photo.focus.y - (p.y - drag.y) / s / R.h }
  drag.x = p.x
  drag.y = p.y
  emit('photo', { focus: settle(drag.layer, photo, want, photo.zoom || 1) })
}

function onUp(e: PointerEvent) {
  if (drag && canvas.value?.hasPointerCapture(e.pointerId)) canvas.value.releasePointerCapture(e.pointerId)
  drag = null
  dragging.value = false
}

function zoomAt(layer: PhotoLayer, factor: number, at?: { x: number; y: number }) {
  const photo = props.post.photo
  if (!photo) return
  const z0 = photo.zoom || 1
  const z1 = clamp(z0 * factor, 1, 5)
  if (Math.abs(z1 - z0) < 1e-4) return
  const r0 = photoSourceRect(layer, photo)
  const view = layer.view ?? layer.rect
  const pt = at ?? { x: view.x + view.w / 2, y: view.y + view.h / 2 }
  // keep the point of the picture under the pointer where it is
  const px = r0.sx + (pt.x - layer.rect.x) / r0.scale
  const py = r0.sy + (pt.y - layer.rect.y) / r0.scale
  const tmp = { ...photo, zoom: z1 }
  const s1 = photoSourceRect(layer, tmp).scale
  const f = focusOf(layer, tmp, px - (pt.x - layer.rect.x) / s1, py - (pt.y - layer.rect.y) / s1, s1)
  emit('photo', { zoom: Math.round(z1 * 1000) / 1000, focus: settle(layer, photo, f, z1) })
}

function onWheel(e: WheelEvent) {
  if (!props.post.photo) return
  const p = toTemplate(e)
  const layer = frameAt(p.x, p.y)
  if (!layer) return
  e.preventDefault()
  zoomAt(layer, Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0016)), p)
}

function onKey(e: KeyboardEvent) {
  const photo = props.post.photo
  const layer = mainFrame()
  if (!photo || !layer) return
  const step = e.shiftKey ? 0.05 : 0.01
  const moves: Record<string, [number, number]> = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }
  const mv = moves[e.key]
  if (mv) {
    e.preventDefault()
    emit('photo', { focus: settle(layer, photo, { x: photo.focus.x + mv[0], y: photo.focus.y + mv[1] }, photo.zoom || 1) })
  } else if (e.key === '+' || e.key === '=') {
    e.preventDefault()
    zoomAt(layer, 1.1)
  } else if (e.key === '-' || e.key === '_') {
    e.preventDefault()
    zoomAt(layer, 1 / 1.1)
  }
}

/** Zoom from the slider in the inspector (around the frame centre). */
function setZoom(z: number) {
  const layer = mainFrame()
  const photo = props.post.photo
  if (layer && photo) zoomAt(layer, z / (photo.zoom || 1))
}
defineExpose({ setZoom })

// hover outline in CSS pixels
const outline = computed(() => {
  const f = dragging.value ? drag?.layer : hover.value
  if (!f || !box.w) return null
  const k = box.w / tpl.value.size.w
  return { left: `${f.rect.x * k}px`, top: `${f.rect.y * k}px`, width: `${f.rect.w * k}px`, height: `${f.rect.h * k}px` }
})
</script>

<template>
  <div ref="wrap" class="stage lighttable">
    <div class="artboard" :style="{ width: `${box.w}px`, height: `${box.h}px` }">
      <span class="cm tl" /><span class="cm tr" /><span class="cm bl" /><span class="cm br" />
      <span class="reg" aria-hidden="true" />
      <canvas
        ref="canvas"
        :style="{ width: `${box.w}px`, height: `${box.h}px` }"
        :class="{ grab: !!hover && !dragging, grabbing: dragging }"
        tabindex="0"
        aria-label="Pratinjau post. Seret foto untuk menggeser, scroll untuk zoom, panah untuk menggeser sedikit."
        @pointerdown="onDown"
        @pointermove="onMove"
        @pointerup="onUp"
        @pointercancel="onUp"
        @pointerleave="hover = dragging ? hover : null"
        @wheel="onWheel"
        @dblclick="emit('recenter')"
        @keydown="onKey"
      />
      <div v-if="outline" class="frame" :style="outline">
        <span v-if="!dragging" class="frame-tip mono"><UiIcon name="hand" :size="13" /> seret · scroll zoom · klik 2× pusatkan</span>
      </div>
      <div v-if="!ready" class="loading"><span class="busy-line" /></div>
    </div>
    <p class="slugline mono">
      {{ tpl.size.w }}×{{ tpl.size.h }} · {{ tpl.name }} · <span class="dot" :style="{ background: post.knobs.accent }" /> {{ post.knobs.accent }}
      <template v-if="post.photo"> · zoom {{ (post.photo.zoom || 1).toFixed(2) }}×</template>
    </p>
  </div>
</template>

<style scoped>
.stage {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  height: 100%;
  min-height: 420px;
  overflow: hidden;
}
.artboard {
  position: relative;
  box-shadow: 0 30px 80px rgba(0, 0, 0, 0.55), 0 0 0 1px rgba(255, 255, 255, 0.04);
}
canvas {
  display: block;
  background: #22211d;
  touch-action: none;
  outline: none;
}
canvas:focus-visible {
  box-shadow: 0 0 0 2px var(--hl);
}
canvas.grab {
  cursor: grab;
}
canvas.grabbing {
  cursor: grabbing;
}
/* printer's crop marks just outside the trim */
.cm {
  position: absolute;
  width: 22px;
  height: 22px;
  pointer-events: none;
}
.cm::before,
.cm::after {
  content: '';
  position: absolute;
  background: #6c675b;
}
.cm::before {
  width: 16px;
  height: 1px;
}
.cm::after {
  width: 1px;
  height: 16px;
}
.cm.tl {
  left: -22px;
  top: -22px;
}
.cm.tl::before {
  left: 0;
  bottom: 0;
}
.cm.tl::after {
  right: 0;
  top: 0;
}
.cm.tr {
  right: -22px;
  top: -22px;
}
.cm.tr::before {
  right: 0;
  bottom: 0;
}
.cm.tr::after {
  left: 0;
  top: 0;
}
.cm.bl {
  left: -22px;
  bottom: -22px;
}
.cm.bl::before {
  left: 0;
  top: 0;
}
.cm.bl::after {
  right: 0;
  bottom: 0;
}
.cm.br {
  right: -22px;
  bottom: -22px;
}
.cm.br::before {
  right: 0;
  top: 0;
}
.cm.br::after {
  left: 0;
  bottom: 0;
}
/* registration target above the sheet */
.reg {
  position: absolute;
  left: 50%;
  top: -40px;
  width: 18px;
  height: 18px;
  margin-left: -9px;
  border: 1px solid #6c675b;
  border-radius: 50%;
  pointer-events: none;
  background: linear-gradient(#6c675b, #6c675b) center / 1px 100% no-repeat, linear-gradient(#6c675b, #6c675b) center / 100% 1px no-repeat;
}
.frame {
  position: absolute;
  pointer-events: none;
  outline: 1.5px dashed rgba(255, 212, 0, 0.9);
  outline-offset: -1.5px;
}
.frame-tip {
  position: absolute;
  left: 8px;
  top: 8px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 7px;
  font-size: 10.5px;
  background: rgba(10, 10, 9, 0.82);
  color: var(--paper);
  border-radius: 2px;
}
.loading {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: flex-end;
  background: rgba(17, 17, 15, 0.5);
}
.loading .busy-line {
  width: 100%;
}
.slugline {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 26px 0 0;
  font-size: 10.5px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--muted);
}
</style>
