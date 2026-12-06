<script setup lang="ts">
// The line between the player and the timeline, to drag up or down: the timeline gets taller (bigger frames) or
// shorter (a bigger player). Arrow keys move it too; a double click puts it back.
const props = defineProps<{ min: number; max: number; fallback: number; label?: string }>()
const size = defineModel<number>({ required: true }) // the height of what is below the line
const dragging = ref(false)
let drag: { y0: number; s0: number } | null = null

const clamp = (v: number) => Math.round(Math.max(props.min, Math.min(Math.max(props.min, props.max), v)))

function down(e: PointerEvent) {
  if (e.button !== 0) return
  drag = { y0: e.clientY, s0: size.value }
  dragging.value = true
  try {
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  } catch {}
  e.preventDefault()
}
function move(e: PointerEvent) {
  if (drag) size.value = clamp(drag.s0 - (e.clientY - drag.y0))
}
function up() {
  drag = null
  dragging.value = false
}
function key(e: KeyboardEvent) {
  const step = e.shiftKey ? 64 : 16
  if (e.key === 'ArrowUp') size.value = clamp(size.value + step)
  else if (e.key === 'ArrowDown') size.value = clamp(size.value - step)
  else if (e.key === 'Home') size.value = clamp(props.max)
  else if (e.key === 'End') size.value = clamp(props.min)
  else return
  e.preventDefault()
}
// the window got smaller: the line stays inside it
watch(() => [props.min, props.max], () => {
  const c = clamp(size.value)
  if (c !== size.value) size.value = c
})
</script>

<template>
  <div
    v-tip="'Tarik ke atas atau bawah untuk mengubah tinggi timeline · klik dua kali untuk ukuran awal'"
    class="split"
    :class="{ on: dragging }"
    role="separator"
    aria-orientation="horizontal"
    tabindex="0"
    :aria-label="label ?? 'Tinggi timeline'"
    :aria-valuenow="size"
    :aria-valuemin="min"
    :aria-valuemax="max"
    @pointerdown="down"
    @pointermove="move"
    @pointerup="up"
    @pointercancel="up"
    @dblclick="size = clamp(fallback)"
    @keydown="key"
  >
    <span class="line" />
    <span class="grip" />
  </div>
</template>

<style scoped>
.split {
  position: relative;
  z-index: 6;
  flex: none;
  height: 8px;
  margin: -4px 0;
  cursor: row-resize;
  touch-action: none;
  outline: none;
}
.line {
  position: absolute;
  left: 0;
  right: 0;
  top: 3px;
  height: 2px;
  background: transparent;
  transition: background-color 0.12s var(--ease);
}
.grip {
  position: absolute;
  left: 50%;
  top: 1px;
  width: 40px;
  height: 6px;
  margin-left: -20px;
  border-radius: 3px;
  background: var(--line-2);
  transition: background-color 0.12s var(--ease);
}
.split:hover .line,
.split.on .line,
.split:focus-visible .line {
  background: var(--paper-2);
}
.split:hover .grip,
.split.on .grip,
.split:focus-visible .grip {
  background: var(--paper);
}
</style>
