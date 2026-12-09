<script setup lang="ts">
// The bar above the canvas in free editing: with nothing chosen, what can be added; with a layer chosen, the
// tools for its kind (letters and colours for text, crop/replace/round/border/flip for pictures, colour and
// shape for boxes, thickness for lines), then transparency, position and order, undo and redo, and "Selesai".
import { FONT_FAMILIES, nearestWeight } from '~~/shared/fonts'
import type { DesignLayer } from '~~/shared/render/design'
import type { TextBoxStyle } from '~~/shared/render/text'

const ed = useDesignEditor()
const toast = useToasts()
const l = computed(() => ed.layer.value)
const posOpen = ref(false)
watch(() => ed.selected.value, () => (posOpen.value = false))

// colours and sliders change the canvas as they move and count as one change when let go
let liveOn = false
function liveSet(fn: (x: DesignLayer) => DesignLayer) {
  const id = ed.selected.value
  if (!id) return
  if (!liveOn) {
    ed.begin()
    liveOn = true
  }
  ed.update(id, fn, 'live')
}
function liveEnd() {
  if (!liveOn) return
  liveOn = false
  ed.end()
}
function set(fn: (x: DesignLayer) => DesignLayer) {
  if (ed.selected.value) ed.update(ed.selected.value, fn)
}
const val = (e: Event) => (e.target as HTMLInputElement).value

// ---------- text ----------

function textStyle(p: Partial<TextBoxStyle>, how: 'set' | 'live' = 'set') {
  const fn = (x: DesignLayer) => (x.kind === 'text' ? ({ ...x, style: { ...x.style, ...p } } as DesignLayer) : x)
  if (how === 'live') liveSet(fn)
  else set(fn)
}
function setFont(font: string) {
  const x = l.value
  if (x?.kind === 'text') textStyle({ font, weight: nearestWeight(font, x.style.weight) })
  else if (x && (x.kind === 'label' || x.kind === 'vlabel')) set(y => ({ ...y, font, weight: nearestWeight(font, (y as { weight: number }).weight) }) as DesignLayer)
}
function textSize(by: number) {
  const x = l.value
  if (x?.kind === 'text') {
    const max = Math.max(8, Math.min(400, x.style.maxSize + by))
    textStyle({ maxSize: max, minSize: Math.min(x.style.minSize, max) })
  } else if (x && (x.kind === 'label' || x.kind === 'vlabel')) set(y => ({ ...y, size: Math.max(6, Math.min(400, (y as { size: number }).size + by / 2)) }) as DesignLayer)
}
const ALIGNS: Array<TextBoxStyle['align']> = ['left', 'center', 'right']
const ALIGN_NAME = { left: 'Kiri', center: 'Tengah', right: 'Kanan' }
function cycleAlign() {
  const x = l.value
  if (x?.kind !== 'text') return
  textStyle({ align: ALIGNS[(ALIGNS.indexOf(x.style.align) + 1) % 3] as TextBoxStyle['align'] })
}
function setHighlight(color: string) {
  textStyle({ highlight: { mode: l.value?.kind === 'text' ? l.value.style.highlight?.mode ?? 'color' : 'color', color } }, 'live')
}

// ---------- pictures and boxes ----------

const isFrame = computed(() => l.value?.kind === 'photo' || l.value?.kind === 'image')
const round = computed(() => {
  const x = l.value
  if (!x || !('rect' in x)) return false
  if (x.kind === 'fill' && x.ellipse) return true
  const r = (x as { radius?: number }).radius ?? 0
  return r >= Math.min(x.rect.w, x.rect.h) / 2 - 0.5
})
function setRound(on: boolean) {
  set((x) => {
    if (!('rect' in x)) return x
    if (x.kind === 'fill') return { ...x, ellipse: on || undefined, radius: on ? undefined : 16 } as DesignLayer
    return { ...x, radius: on ? Math.min(x.rect.w, x.rect.h) / 2 : 0 } as DesignLayer
  })
}
function setBorder(on: boolean) {
  set((x) => {
    if (x.kind === 'fill') return { ...x, stroke: on ? { width: 6, color: '#FFFFFF' } : undefined } as DesignLayer
    if (x.kind === 'photo' || x.kind === 'image') return { ...x, border: on ? { width: 10, color: '#FFFFFF' } : undefined } as DesignLayer
    return x
  })
}
const border = computed(() => {
  const x = l.value
  return x?.kind === 'fill' ? x.stroke : x?.kind === 'photo' || x?.kind === 'image' ? x.border : undefined
})
function borderColor(color: string) {
  liveSet((x) => {
    if (x.kind === 'fill' && x.stroke) return { ...x, stroke: { ...x.stroke, color } }
    if ((x.kind === 'photo' || x.kind === 'image') && x.border) return { ...x, border: { ...x.border, color } }
    return x
  })
}
function lineWidth(by: number) {
  set(x => (x.kind === 'line' ? { ...x, width: Math.max(1, Math.min(200, x.width + by)) } : x))
}

/** The fill colour of anything with one. */
const mainColor = computed(() => {
  const x = l.value
  if (!x) return ''
  if (x.kind === 'text') return x.style.color
  if ('color' in x) return (x as { color: string }).color
  return ''
})
function setColor(color: string) {
  liveSet(x => (x.kind === 'text' ? { ...x, style: { ...x.style, color } } : 'color' in x ? ({ ...x, color } as DesignLayer) : x))
}

async function pick(e: Event, replace: boolean) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  try {
    await ed.addPicture(file, replace)
  } catch (err) {
    toast.err(apiError(err))
  }
}

const confirm = useConfirmDialog()
async function backToTemplate() {
  if (!await confirm('Kembali ke template? Editan bebas di gambar ini dihapus (masih bisa diurungkan selama halaman ini terbuka).')) return
  ed.reset()
}

const opacity = computed(() => Math.round((l.value?.opacity ?? 1) * 100))
function setOpacity(pct: number) {
  liveSet(x => ({ ...x, opacity: pct >= 100 ? undefined : pct / 100 }) as DesignLayer)
}
function setLabelBg(color: string) {
  liveSet(x => (x.kind === 'label' ? { ...x, bg: color } : x))
}
</script>

<template>
  <div class="dtb" @pointerdown.stop>
    <template v-if="!l">
      <span class="lead mono">Tambah</span>
      <button type="button" @click="ed.addText()"><UiIcon name="text" :size="16" /> Teks</button>
      <button type="button" @click="ed.addShape('kotak')"><UiIcon name="square" :size="16" /> Kotak</button>
      <button type="button" @click="ed.addShape('lingkaran')"><UiIcon name="circle" :size="16" /> Lingkaran</button>
      <button type="button" @click="ed.addShape('garis')"><UiIcon name="minus" :size="16" /> Garis</button>
      <label class="file" :class="{ wait: ed.busy.value === 'gambar' }">
        <UiIcon :name="ed.busy.value === 'gambar' ? 'refresh' : 'image'" :size="16" :class="{ spin: ed.busy.value === 'gambar' }" /> Gambar
        <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" class="sr-only" @change="pick($event, false)">
      </label>
      <span class="hint">Klik bagian gambar untuk mengeditnya</span>
    </template>

    <template v-else>
      <span class="lead name" :title="l.name">{{ l.name }}<i v-if="l.bind" class="mono" title="Teksnya ikut post">tertaut</i></span>

      <!-- letters -->
      <template v-if="l.kind === 'text' || l.kind === 'label' || l.kind === 'vlabel'">
        <select class="font" :value="l.kind === 'text' ? l.style.font : l.font" aria-label="Huruf" @change="setFont(val($event))">
          <option v-for="f in FONT_FAMILIES" :key="f.family" :value="f.family">{{ f.label }}</option>
        </select>
        <div class="step" role="group" aria-label="Ukuran huruf">
          <button type="button" title="Perkecil" @click="textSize(-4)">−</button>
          <span class="mono">{{ Math.round(l.kind === 'text' ? l.style.maxSize : l.size) }}</span>
          <button type="button" title="Perbesar" @click="textSize(4)">+</button>
        </div>
      </template>
      <label v-if="mainColor" class="swatch" title="Warna">
        <span :style="{ background: mainColor }" />
        <input type="color" :value="hex6(mainColor)" @input="setColor(val($event))" @change="liveEnd">
      </label>
      <template v-if="l.kind === 'text'">
        <label class="swatch hl" title="Warna kata yang ditandai *bintang*">
          <span :style="{ background: l.style.highlight?.color ?? 'transparent' }"><b>*</b></span>
          <input type="color" :value="hex6(l.style.highlight?.color, '#ffd400')" @input="setHighlight(val($event))" @change="liveEnd">
        </label>
        <button type="button" title="Rata teks" @click="cycleAlign">{{ ALIGN_NAME[l.style.align] }}</button>
        <button type="button" :class="{ on: l.style.uppercase }" title="Huruf kapital semua" @click="textStyle({ uppercase: !l.style.uppercase })">AA</button>
      </template>
      <label v-if="l.kind === 'label'" class="swatch" title="Warna latar label">
        <span :style="{ background: l.bg ?? 'transparent' }" class="bg" />
        <input type="color" :value="hex6(l.bg, '#ffd400')" @input="setLabelBg(val($event))" @change="liveEnd">
      </label>

      <!-- pictures -->
      <template v-if="isFrame">
        <button type="button" :class="{ on: ed.cropping.value === l.id }" title="Geser dan zoom isi foto (klik 2× di foto)" @click="ed.cropping.value = ed.cropping.value === l.id ? null : l.id">
          <UiIcon name="crop" :size="16" /> Atur isi
        </button>
        <label class="file" title="Ganti dengan gambar lain" :class="{ wait: ed.busy.value === 'gambar' }">
          <UiIcon name="image" :size="16" /> Ganti
          <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" class="sr-only" @change="pick($event, true)">
        </label>
        <button type="button" title="Balik kiri-kanan" @click="ed.flip('x')"><UiIcon name="flip" :size="16" /></button>
      </template>

      <!-- shape of frames and boxes -->
      <div v-if="isFrame || l.kind === 'fill'" class="seg2" role="group" aria-label="Bentuk">
        <button type="button" :class="{ on: !round }" title="Kotak" @click="setRound(false)"><UiIcon name="square" :size="15" /></button>
        <button type="button" :class="{ on: round }" title="Bulat" @click="setRound(true)"><UiIcon name="circle" :size="15" /></button>
      </div>
      <template v-if="isFrame || l.kind === 'fill'">
        <button type="button" :class="{ on: !!border }" title="Bingkai / garis tepi" @click="setBorder(!border)">Tepi</button>
        <label v-if="border" class="swatch" title="Warna tepi">
          <span :style="{ background: border.color }" />
          <input type="color" :value="hex6(border.color, '#ffffff')" @input="borderColor(val($event))" @change="liveEnd">
        </label>
      </template>

      <div v-if="l.kind === 'line'" class="step" role="group" aria-label="Tebal garis">
        <button type="button" @click="lineWidth(-2)">−</button>
        <span class="mono">{{ Math.round(l.width) }}</span>
        <button type="button" @click="lineWidth(2)">+</button>
      </div>

      <!-- every layer -->
      <label class="opa" title="Transparansi">
        <UiIcon name="eye" :size="15" />
        <input type="range" min="5" max="100" :value="opacity" @input="setOpacity(Number(val($event)))" @change="liveEnd">
        <span class="mono">{{ opacity }}%</span>
      </label>
      <div class="pos">
        <button type="button" :class="{ on: posOpen }" @click="posOpen = !posOpen">Posisi</button>
        <div v-if="posOpen" class="pop">
          <p class="mono">Ratakan ke halaman</p>
          <div class="grid3">
            <button type="button" @click="ed.align('kiri')">Kiri</button>
            <button type="button" @click="ed.align('tengah')">Tengah</button>
            <button type="button" @click="ed.align('kanan')">Kanan</button>
            <button type="button" @click="ed.align('atas')">Atas</button>
            <button type="button" @click="ed.align('tengah-v')">Tengah</button>
            <button type="button" @click="ed.align('bawah')">Bawah</button>
          </div>
          <p class="mono">Urutan</p>
          <div class="grid2">
            <button type="button" @click="ed.reorder('paling-depan')">Paling depan</button>
            <button type="button" @click="ed.reorder('depan')">Ke depan</button>
            <button type="button" @click="ed.reorder('paling-belakang')">Paling belakang</button>
            <button type="button" @click="ed.reorder('belakang')">Ke belakang</button>
          </div>
        </div>
      </div>
    </template>

    <span class="grow" />
    <button type="button" class="icon" :disabled="!ed.canUndo.value" title="Urungkan (Ctrl+Z)" @click="ed.undo()"><UiIcon name="undo" :size="16" /></button>
    <button type="button" class="icon" :disabled="!ed.canRedo.value" title="Ulangi (Ctrl+Y)" @click="ed.redo()"><UiIcon name="redo" :size="16" /></button>
    <button v-if="!l" type="button" class="ghost" title="Buang editan bebas, pakai template lagi" @click="backToTemplate">Kembali ke template</button>
    <button type="button" class="done" @click="ed.stop()"><UiIcon name="check" :size="16" /> Selesai</button>
  </div>
</template>

<style scoped>
.dtb {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 5px 6px;
  background: #fff;
  color: #1f1b16;
  border-radius: 10px;
  box-shadow: 0 8px 28px rgba(0, 0, 0, 0.5);
  font: 600 13px/1 var(--ui);
  max-width: 100%;
  flex-wrap: wrap;
}
.dtb button,
.dtb .file {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 10px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
  white-space: nowrap;
}
.dtb button:hover:not(:disabled),
.dtb .file:hover {
  background: #f3efe7;
}
.dtb button.on {
  background: #fff1a6;
  color: #1f1b16;
}
.dtb button:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}
.dtb .icon {
  padding: 0 8px;
}
.dtb .file.wait {
  opacity: 0.6;
  pointer-events: none;
}
.lead {
  padding: 0 8px;
  font-size: 12px;
  color: #7b7266;
}
.lead.name {
  font: 600 13px var(--ui);
  color: #1f1b16;
  text-transform: none;
  letter-spacing: 0;
  max-width: 150px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  border-right: 1px solid #e9e3d8;
  margin-right: 4px;
}
.lead.name i {
  font-style: normal;
  font-size: 11px;
  color: #7b7266;
  margin-left: 6px;
}
.hint {
  font: 500 12px var(--ui);
  color: #7b7266;
  padding: 0 8px;
}
.font {
  height: 32px;
  border: 1px solid #e9e3d8;
  border-radius: 7px;
  padding: 0 8px;
  font: 600 13px var(--ui);
  color: #1f1b16;
  background: #fff;
  max-width: 150px;
}
.step {
  display: inline-flex;
  align-items: center;
  border: 1px solid #e9e3d8;
  border-radius: 7px;
  height: 32px;
}
.step button {
  height: 30px;
  padding: 0 9px;
  font-size: 15px;
}
.step span {
  min-width: 30px;
  text-align: center;
  font-size: 12px;
}
.swatch {
  position: relative;
  display: inline-grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: 7px;
  cursor: pointer;
}
.swatch:hover {
  background: #f3efe7;
}
.swatch span {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  border: 1px solid rgba(0, 0, 0, 0.25);
  display: grid;
  place-items: center;
  background-image: linear-gradient(45deg, #ddd 25%, transparent 25%, transparent 75%, #ddd 75%), linear-gradient(45deg, #ddd 25%, transparent 25%, transparent 75%, #ddd 75%);
  background-size: 8px 8px;
  background-position: 0 0, 4px 4px;
}
.swatch span[style] {
  background-image: none;
}
.swatch span.bg {
  border-radius: 4px;
}
.swatch.hl b {
  color: #fff;
  font-size: 13px;
  text-shadow: 0 0 2px #000;
}
.swatch input {
  position: absolute;
  inset: 0;
  opacity: 0;
  cursor: pointer;
}
.seg2 {
  display: inline-flex;
  border: 1px solid #e9e3d8;
  border-radius: 7px;
  overflow: hidden;
}
.seg2 button {
  border-radius: 0;
  height: 30px;
  padding: 0 8px;
}
.opa {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 0 6px;
  color: #7b7266;
}
.opa input {
  width: 74px;
  accent-color: #1f1b16;
}
.opa span {
  font-size: 11px;
  min-width: 32px;
}
.pos {
  position: relative;
}
.pop {
  position: absolute;
  top: 38px;
  right: 0;
  z-index: 20;
  width: 250px;
  padding: 10px;
  background: #fff;
  border-radius: 10px;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.45);
}
.pop p {
  margin: 4px 4px 8px;
  font-size: 12px;
  color: #7b7266;
}
.grid3,
.grid2 {
  display: grid;
  gap: 4px;
  margin-bottom: 8px;
}
.grid3 {
  grid-template-columns: repeat(3, 1fr);
}
.grid2 {
  grid-template-columns: repeat(2, 1fr);
}
.pop button {
  justify-content: center;
  background: #f3efe7;
  font-size: 12px;
}
.ghost {
  color: #5e554a !important;
}
/* the one primary action here, in the brand yellow */
.done {
  background: var(--hl) !important;
  color: var(--hl-ink) !important;
}
.done:hover {
  background: var(--hl-2) !important;
}
</style>
