<script setup lang="ts">
// Free editing on the canvas. Click a layer to choose it; drag to move it (it snaps to the page's middle and edges
// and to other layers); pull a handle to resize (corners keep the shape and grow text with it, sides stretch,
// Shift frees a corner); the round handle turns it (45° steps snap, Shift for 15°). Double-click a text to type
// in it, a photo or picture to move what it shows. Keys: Delete, arrows (Shift = 10 px), Ctrl+Z / Ctrl+Y,
// Ctrl+D, Enter to type, Esc.
import { clamp } from '~~/shared/render/ctx'
import { keepsShape, moveLayer, resizeLayer } from '~~/shared/render/design'
import type { DesignLayer } from '~~/shared/render/design'
import { photoSourceRect } from '~~/shared/render/draw'
import type { Rect } from '~~/shared/types'

const props = defineProps<{ scale: number }>()
const ed = useDesignEditor()
const root = ref<HTMLDivElement | null>(null)

interface Pt { x: number; y: number }
interface Item { l: DesignLayer; box: Rect; rot: number }

const items = computed<Item[]>(() => (ed.design.value?.layers ?? []).filter(l => !l.hidden).map(l => ({ l, box: ed.boxOf(l), rot: l.rot ?? 0 })))
const sel = computed(() => items.value.find(i => i.l.id === ed.selected.value) ?? null)
const hover = ref<string | null>(null)
const hoverItem = computed(() => (hover.value && hover.value !== ed.selected.value ? items.value.find(i => i.l.id === hover.value) ?? null : null))
const guides = ref<Array<{ x?: number; y?: number }>>([])

const rad = (deg: number) => (deg * Math.PI) / 180
const centerOf = (b: Rect): Pt => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 })
const turn = (v: Pt, a: number): Pt => ({ x: v.x * Math.cos(a) - v.y * Math.sin(a), y: v.x * Math.sin(a) + v.y * Math.cos(a) })

function toPage(e: { clientX: number; clientY: number }): Pt {
  const r = (root.value as HTMLDivElement).getBoundingClientRect()
  return { x: (e.clientX - r.left) / props.scale, y: (e.clientY - r.top) / props.scale }
}

/** Is p on the item (its turned box, a few pixels of slack)? */
function inside(i: Item, p: Pt, pad = 0): boolean {
  const c = centerOf(i.box)
  const q = turn({ x: p.x - c.x, y: p.y - c.y }, -rad(i.rot))
  return Math.abs(q.x) <= i.box.w / 2 + pad && Math.abs(q.y) <= i.box.h / 2 + pad
}

/** The topmost layer under p. */
function hitAt(p: Pt): Item | null {
  const pad = 3 / props.scale
  for (let k = items.value.length - 1; k >= 0; k--) {
    const it = items.value[k] as Item
    if (inside(it, p, pad)) return it
  }
  return null
}

// ---------- dragging ----------

type Drag =
  | { kind: 'move'; id: string; start: DesignLayer; box: Rect; p0: Pt; moved: boolean }
  | { kind: 'resize'; id: string; start: DesignLayer; box: Rect; rot: number; h: [number, number]; fixed: Pt }
  | { kind: 'rotate'; id: string; c: Pt }
  | { kind: 'crop'; id: string; start: DesignLayer; p0: Pt; rot: number }
let drag: Drag | null = null
let pointer = -1

function capture(e: PointerEvent) {
  pointer = e.pointerId
  try {
    root.value?.setPointerCapture(e.pointerId)
  } catch {
    // not an active pointer (some touch screens): moves still arrive while over the canvas
  }
  e.preventDefault()
}

function onDown(e: PointerEvent) {
  if (e.button !== 0 || ed.typing.value) return
  const p = toPage(e)
  if (ed.cropping.value) {
    const it = items.value.find(i => i.l.id === ed.cropping.value)
    if (it && inside(it, p)) {
      drag = { kind: 'crop', id: it.l.id, start: it.l, p0: p, rot: rad(it.rot) }
      ed.begin()
      capture(e)
      return
    }
    ed.cropping.value = null
  }
  const hit = hitAt(p)
  if (!hit) {
    ed.selected.value = null
    return
  }
  ed.selected.value = hit.l.id
  if (hit.l.locked) return
  drag = { kind: 'move', id: hit.l.id, start: hit.l, box: hit.box, p0: p, moved: false }
  ed.begin()
  capture(e)
}

const HANDLES: Array<{ k: string; v: [number, number] }> = [
  { k: 'nw', v: [-1, -1] }, { k: 'n', v: [0, -1] }, { k: 'ne', v: [1, -1] }, { k: 'e', v: [1, 0] },
  { k: 'se', v: [1, 1] }, { k: 's', v: [0, 1] }, { k: 'sw', v: [-1, 1] }, { k: 'w', v: [-1, 0] },
]
// labels and the logo only grow evenly: corners only
const handles = (l: DesignLayer) => (keepsShape(l) ? HANDLES.filter(h => h.v[0] && h.v[1]) : HANDLES)

function startResize(h: [number, number], e: PointerEvent) {
  const s = sel.value
  if (!s || s.l.locked || e.button !== 0) return
  const a = rad(s.rot)
  const c = centerOf(s.box)
  const off = turn({ x: (-h[0] * s.box.w) / 2, y: (-h[1] * s.box.h) / 2 }, a)
  drag = { kind: 'resize', id: s.l.id, start: s.l, box: s.box, rot: a, h, fixed: { x: c.x + off.x, y: c.y + off.y } }
  ed.begin()
  capture(e)
}

function startRotate(e: PointerEvent) {
  const s = sel.value
  if (!s || s.l.locked || e.button !== 0) return
  drag = { kind: 'rotate', id: s.l.id, c: centerOf(s.box) }
  ed.begin()
  capture(e)
}

/** The closest of `pos` to any of `targets`, when within `tol`. */
function nearest(pos: number[], targets: number[], tol: number) {
  let out: { d: number; at: number } | null = null
  for (const p of pos) {
    for (const t of targets) {
      const d = t - p
      if (Math.abs(d) <= tol && (!out || Math.abs(d) < Math.abs(out.d))) out = { d, at: t }
    }
  }
  return out
}

function snapMove(box: Rect, dx: number, dy: number, id: string, free: boolean) {
  if (free) {
    guides.value = []
    return { dx, dy }
  }
  const tol = 6 / props.scale
  const { w: W, h: H } = ed.size.value
  const others = items.value.filter(i => i.l.id !== id && !i.rot)
  const xs = [0, W / 2, W, ...others.flatMap(i => [i.box.x, i.box.x + i.box.w / 2, i.box.x + i.box.w])]
  const ys = [0, H / 2, H, ...others.flatMap(i => [i.box.y, i.box.y + i.box.h / 2, i.box.y + i.box.h])]
  const x = box.x + dx
  const y = box.y + dy
  const sx = nearest([x, x + box.w / 2, x + box.w], xs, tol)
  const sy = nearest([y, y + box.h / 2, y + box.h], ys, tol)
  guides.value = [...(sx ? [{ x: sx.at }] : []), ...(sy ? [{ y: sy.at }] : [])]
  return { dx: dx + (sx?.d ?? 0), dy: dy + (sy?.d ?? 0) }
}

function onMove(e: PointerEvent) {
  const p = toPage(e)
  if (!drag) {
    hover.value = ed.cropping.value ? null : hitAt(p)?.l.id ?? null
    return
  }
  const d = drag
  if (d.kind === 'move') {
    const dx0 = p.x - d.p0.x
    const dy0 = p.y - d.p0.y
    // a click is not a move
    if (!d.moved && Math.hypot(dx0, dy0) * props.scale < 3) return
    d.moved = true
    const { dx, dy } = snapMove(d.box, dx0, dy0, d.id, e.altKey)
    ed.update(d.id, () => moveLayer(d.start, dx, dy), 'live')
  } else if (d.kind === 'resize') {
    const q = turn({ x: p.x - d.fixed.x, y: p.y - d.fixed.y }, -d.rot)
    const min = 10
    let w = d.h[0] ? Math.max(min, d.h[0] * q.x) : d.box.w
    let h = d.h[1] ? Math.max(min, d.h[1] * q.y) : d.box.h
    const corner = d.h[0] !== 0 && d.h[1] !== 0
    let k: number | null = null
    if (corner && (!e.shiftKey || keepsShape(d.start))) {
      k = Math.max(w / d.box.w, h / d.box.h, min / Math.min(d.box.w, d.box.h))
      w = d.box.w * k
      h = d.box.h * k
    }
    // the new centre, from the fixed point (a side handle's fixed point is the middle of the other side)
    const off = turn({ x: (d.h[0] * w) / 2, y: (d.h[1] * h) / 2 }, d.rot)
    const c = { x: d.fixed.x + off.x, y: d.fixed.y + off.y }
    const to = { x: c.x - w / 2, y: c.y - h / 2, w, h }
    ed.update(d.id, () => resizeLayer(d.start, d.box, to, k), 'live')
  } else if (d.kind === 'rotate') {
    let a = (Math.atan2(p.y - d.c.y, p.x - d.c.x) * 180) / Math.PI + 90
    a = ((a + 540) % 360) - 180
    if (e.shiftKey) a = Math.round(a / 15) * 15
    else {
      const n = Math.round(a / 45) * 45
      if (Math.abs(a - n) < 4) a = n
    }
    ed.patch(d.id, { rot: Math.round(a * 10) / 10 }, 'live')
  } else {
    const info = ed.cropInfo(d.start)
    if (!info) return
    const s = photoSourceRect(info.frame, info.state).scale
    const v = turn({ x: p.x - d.p0.x, y: p.y - d.p0.y }, -d.rot)
    const R = info.state.region
    ed.patch(d.id, { focus: { x: clamp(info.state.focus.x - v.x / s / R.w, 0, 1), y: clamp(info.state.focus.y - v.y / s / R.h, 0, 1) } }, 'live')
  }
}

function onUp() {
  if (pointer >= 0 && root.value?.hasPointerCapture(pointer)) {
    try {
      root.value.releasePointerCapture(pointer)
    } catch {}
  }
  pointer = -1
  if (drag) ed.end()
  drag = null
  guides.value = []
}

// the wheel zooms what a photo or picture shows, while its crop is being moved
let wheelTimer: ReturnType<typeof setTimeout> | undefined
function onWheel(e: WheelEvent) {
  const id = ed.cropping.value
  const l = id ? ed.design.value?.layers.find(x => x.id === id) : null
  if (!l || !id) return
  const info = ed.cropInfo(l)
  if (!info) return
  e.preventDefault()
  if (!wheelTimer) ed.begin()
  clearTimeout(wheelTimer)
  wheelTimer = setTimeout(() => {
    wheelTimer = undefined
    ed.end()
  }, 400)
  const z = clamp((info.state.zoom || 1) * Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0016)), 1, 8)
  ed.patch(id, { zoom: Math.round(z * 1000) / 1000 }, 'live')
}

function onDbl(e: MouseEvent) {
  const hit = hitAt(toPage(e))
  if (!hit || hit.l.locked) return
  ed.selected.value = hit.l.id
  if ('text' in hit.l) startTyping()
  else if (hit.l.kind === 'photo' || hit.l.kind === 'image') ed.cropping.value = hit.l.id
}

// ---------- typing on the canvas ----------

const typer = ref<HTMLTextAreaElement | null>(null)
const typed = ref('')
const typingItem = computed(() => (ed.typing.value ? items.value.find(i => i.l.id === ed.typing.value) ?? null : null))

function startTyping() {
  const s = sel.value
  if (!s || !('text' in s.l) || s.l.locked) return
  const l = s.l
  // a bound text is typed as the post keeps it (the headline with its *marks*)
  const p = ed.post()
  typed.value = l.bind === 'headline' ? p?.headline ?? '' : l.bind === 'label' ? p?.label ?? '' : l.bind === 'credit' ? p?.credit ?? '' : (ed.shown(l) as { text: string }).text
  ed.typing.value = l.id
  nextTick(() => {
    typer.value?.focus()
    typer.value?.select()
  })
}

function finishTyping() {
  const id = ed.typing.value
  if (!id) return
  ed.typing.value = null
  ed.setText(id, typed.value)
}

function cancelTyping() {
  ed.typing.value = null
}

const typerStyle = computed(() => {
  const t = typingItem.value
  if (!t) return {}
  const l = t.l
  const size = l.kind === 'text' ? Math.min(l.style.maxSize, 72) : 'size' in l ? (l as { size: number }).size : 32
  return {
    ...boxStyle(t),
    minHeight: `${Math.max(64, t.box.h * props.scale)}px`,
    minWidth: `${Math.max(160, t.box.w * props.scale)}px`,
    fontSize: `${Math.max(12, size * props.scale * 0.9)}px`,
    fontFamily: `'${l.kind === 'text' ? l.style.font : 'font' in l ? (l as { font: string }).font : 'Montserrat'}'`,
  }
})

// ---------- keys ----------

function onKey(e: KeyboardEvent) {
  if (!ed.active.value || ed.typing.value) return
  const t = e.target as HTMLElement | null
  if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return
  const mod = e.ctrlKey || e.metaKey
  if (mod && (e.key === 'z' || e.key === 'Z')) {
    e.preventDefault()
    if (e.shiftKey) ed.redo()
    else ed.undo()
    return
  }
  if (mod && (e.key === 'y' || e.key === 'Y')) {
    e.preventDefault()
    ed.redo()
    return
  }
  if (mod && (e.key === 'd' || e.key === 'D')) {
    e.preventDefault()
    ed.duplicate()
    return
  }
  if (e.key === 'Escape') {
    if (ed.cropping.value) ed.cropping.value = null
    else ed.selected.value = null
    return
  }
  const l = ed.layer.value
  if (!l || mod || e.altKey) return
  if (e.key === 'Delete' || e.key === 'Backspace') {
    e.preventDefault()
    if (!l.locked) ed.remove()
  } else if (e.key === 'Enter' && 'text' in l) {
    e.preventDefault()
    startTyping()
  } else {
    const step = e.shiftKey ? 10 : 1
    const mv: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }
    const m = mv[e.key]
    if (m) {
      e.preventDefault()
      ed.nudge(m[0], m[1])
    }
  }
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey)
  clearTimeout(wheelTimer)
})

// ---------- drawing the overlay ----------

function boxStyle(i: Item) {
  const k = props.scale
  return {
    left: `${i.box.x * k}px`,
    top: `${i.box.y * k}px`,
    width: `${Math.max(2, i.box.w * k)}px`,
    height: `${Math.max(2, i.box.h * k)}px`,
    transform: i.rot ? `rotate(${i.rot}deg)` : undefined,
  }
}

/**
 * The small bar under the choice; above it when there is no room below, then clear of the turn handle (which
 * sits 34 px over the box); inside the box's bottom edge when there is no room either way.
 */
const miniStyle = computed(() => {
  const s = sel.value
  if (!s) return {}
  const k = props.scale
  const a = rad(s.rot)
  const hh = (Math.abs(s.box.w * Math.sin(a)) + Math.abs(s.box.h * Math.cos(a))) / 2
  const c = centerOf(s.box)
  const below = (c.y + hh) * k + 14
  const above = (c.y - hh) * k - 34 - 50
  const room = ed.size.value.h * k + 56
  const top = below + 34 < room ? below : above > -60 ? above : (c.y + hh) * k - 44
  return { left: `${c.x * k}px`, top: `${top}px` }
})
</script>

<template>
  <div
    ref="root"
    class="dov"
    :class="{ cropping: !!ed.cropping.value }"
    @pointerdown="onDown"
    @pointermove="onMove"
    @pointerup="onUp"
    @pointercancel="onUp"
    @pointerleave="hover = null"
    @dblclick="onDbl"
    @wheel="onWheel"
  >
    <div v-if="hoverItem" class="hov" :style="boxStyle(hoverItem)" />
    <span v-for="(g, n) in guides" :key="n" class="guide" :class="g.x !== undefined ? 'gx' : 'gy'" :style="g.x !== undefined ? { left: `${g.x * scale}px` } : { top: `${(g.y ?? 0) * scale}px` }" />

    <div v-if="sel && !typingItem" class="sel" :class="{ locked: sel.l.locked, crop: ed.cropping.value === sel.l.id }" :style="boxStyle(sel)">
      <template v-if="!sel.l.locked && ed.cropping.value !== sel.l.id">
        <span v-for="h in handles(sel.l)" :key="h.k" class="hd" :class="h.k" @pointerdown.stop="startResize(h.v, $event)" />
        <span class="rot" title="Putar" @pointerdown.stop="startRotate($event)"><UiIcon name="refresh" :size="12" /></span>
      </template>
    </div>

    <div v-if="sel && !typingItem && !ed.cropping.value" class="mini" :style="miniStyle" @pointerdown.stop @dblclick.stop>
      <span class="mini-name mono">{{ sel.l.name }}</span>
      <button v-if="'text' in sel.l && !sel.l.locked" type="button" title="Ketik (Enter)" @click="startTyping"><UiIcon name="pen" :size="15" /></button>
      <button v-if="(sel.l.kind === 'photo' || sel.l.kind === 'image') && !sel.l.locked" type="button" title="Geser isi foto (klik 2×)" @click="ed.cropping.value = sel.l.id"><UiIcon name="crop" :size="15" /></button>
      <button type="button" :title="sel.l.locked ? 'Buka kunci' : 'Kunci'" @click="ed.toggle('locked')"><UiIcon :name="sel.l.locked ? 'unlock' : 'lock'" :size="15" /></button>
      <button type="button" title="Duplikat (Ctrl+D)" @click="ed.duplicate()"><UiIcon name="copy" :size="15" /></button>
      <button type="button" title="Ke depan" @click="ed.reorder('depan')"><UiIcon name="layer-up" :size="15" /></button>
      <button type="button" title="Ke belakang" @click="ed.reorder('belakang')"><UiIcon name="layer-down" :size="15" /></button>
      <button type="button" title="Hapus (Delete)" :disabled="sel.l.locked" @click="ed.remove()"><UiIcon name="trash" :size="15" /></button>
    </div>

    <textarea
      v-if="typingItem"
      ref="typer"
      v-model="typed"
      class="typer"
      :style="typerStyle"
      spellcheck="false"
      @pointerdown.stop
      @dblclick.stop
      @keydown.esc.prevent.stop="cancelTyping"
      @keydown.ctrl.enter.prevent.stop="finishTyping"
      @keydown.meta.enter.prevent.stop="finishTyping"
      @blur="finishTyping"
    />
    <p v-if="ed.cropping.value" class="tip mono">seret untuk menggeser isi · scroll zoom · Esc selesai</p>
  </div>
</template>

<style scoped>
.dov {
  position: absolute;
  inset: 0;
  z-index: 3;
  cursor: default;
  touch-action: none;
}
.dov.cropping {
  cursor: move;
}
.hov,
.sel {
  position: absolute;
  transform-origin: center;
  pointer-events: none;
}
.hov {
  outline: 1.5px solid rgba(255, 212, 0, 0.75);
}
.sel {
  outline: 2px solid var(--hl);
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.35);
}
.sel.locked {
  outline-style: dashed;
  outline-color: var(--paper-2);
}
.sel.crop {
  outline: 2px dashed var(--hl);
}
.hd {
  position: absolute;
  width: 12px;
  height: 12px;
  margin: -6px 0 0 -6px;
  background: #fff;
  border: 1.5px solid #161300;
  border-radius: 50%;
  pointer-events: auto;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.4);
}
.hd.n,
.hd.s {
  width: 22px;
  height: 8px;
  margin: -4px 0 0 -11px;
  border-radius: 4px;
}
.hd.e,
.hd.w {
  width: 8px;
  height: 22px;
  margin: -11px 0 0 -4px;
  border-radius: 4px;
}
.hd.nw { left: 0; top: 0; cursor: nwse-resize; }
.hd.n { left: 50%; top: 0; cursor: ns-resize; }
.hd.ne { left: 100%; top: 0; cursor: nesw-resize; }
.hd.e { left: 100%; top: 50%; cursor: ew-resize; }
.hd.se { left: 100%; top: 100%; cursor: nwse-resize; }
.hd.s { left: 50%; top: 100%; cursor: ns-resize; }
.hd.sw { left: 0; top: 100%; cursor: nesw-resize; }
.hd.w { left: 0; top: 50%; cursor: ew-resize; }
.rot {
  position: absolute;
  left: 50%;
  top: -34px;
  width: 22px;
  height: 22px;
  margin-left: -11px;
  display: grid;
  place-items: center;
  border-radius: 50%;
  background: #fff;
  color: #161300;
  border: 1.5px solid #161300;
  cursor: grab;
  pointer-events: auto;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.4);
}
.guide {
  position: absolute;
  pointer-events: none;
  background: var(--red);
}
.guide.gx {
  top: -12px;
  bottom: -12px;
  width: 1px;
}
.guide.gy {
  left: -12px;
  right: -12px;
  height: 1px;
}
.mini {
  position: absolute;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 3px;
  background: #fff;
  color: #1f1b16;
  border-radius: 8px;
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.45);
  white-space: nowrap;
  z-index: 4;
}
.mini-name {
  font-size: 11px;
  color: #5e554a;
  padding: 0 8px 0 6px;
  max-width: 130px;
  overflow: hidden;
  text-overflow: ellipsis;
}
.mini button {
  width: 30px;
  height: 28px;
  display: grid;
  place-items: center;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: #1f1b16;
  cursor: pointer;
}
.mini button:hover:not(:disabled) {
  background: #f3efe7;
}
.mini button:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}
.typer {
  position: absolute;
  transform-origin: center;
  z-index: 5;
  resize: none;
  padding: 6px 8px;
  border: 2px solid var(--hl);
  border-radius: 3px;
  background: rgba(17, 17, 15, 0.92);
  color: #fff;
  font-weight: 600;
  line-height: 1.15;
  outline: none;
}
.tip {
  position: absolute;
  left: 50%;
  bottom: -30px;
  transform: translateX(-50%);
  margin: 0;
  padding: 4px 8px;
  font-size: 11px;
  white-space: nowrap;
  background: rgba(10, 10, 9, 0.85);
  color: var(--paper);
  border-radius: 3px;
}
</style>
