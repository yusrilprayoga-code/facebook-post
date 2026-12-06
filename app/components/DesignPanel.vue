<script setup lang="ts">
// The inspector side of free editing: every layer of the picture (choose, hide, lock, reorder, the topmost first)
// and the chosen layer's numbers: place and size, turn, transparency, and what its kind has (words, letters,
// colours, corners, border, thickness).
import { FONT_FAMILIES, fontWeights, nearestWeight } from '~~/shared/fonts'
import { moveLayer, resizeLayer } from '~~/shared/render/design'
import type { DesignLayer } from '~~/shared/render/design'
import type { TextBoxStyle } from '~~/shared/render/text'

const ed = useDesignEditor()
const l = computed(() => ed.layer.value)
const list = computed(() => [...(ed.design.value?.layers ?? [])].reverse())
const box = computed(() => (l.value ? ed.boxOf(l.value) : null))
const val = (e: Event) => (e.target as HTMLInputElement).value
const num = (e: Event) => Number((e.target as HTMLInputElement).value)

const KIND_ICON: Record<DesignLayer['kind'], string> = {
  photo: 'image', image: 'image', fill: 'square', shape: 'layers', gradient: 'layers', dots: 'grid', line: 'minus',
  text: 'type', label: 'text', vlabel: 'text', logo: 'image',
}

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

/** Place and size typed in: x/y move the layer, w/h stretch it from its top-left corner. */
function setBox(key: 'x' | 'y' | 'w' | 'h', v: number) {
  const b = box.value
  if (!b || !Number.isFinite(v)) return
  if (key === 'x' || key === 'y') set(x => moveLayer(x, key === 'x' ? v - b.x : 0, key === 'y' ? v - b.y : 0))
  else if (v >= 4) set(x => resizeLayer(x, b, { ...b, [key]: v }))
}

function textStyle(p: Partial<TextBoxStyle>, how: 'set' | 'live' = 'set') {
  const fn = (x: DesignLayer) => (x.kind === 'text' ? ({ ...x, style: { ...x.style, ...p } } as DesignLayer) : x)
  if (how === 'live') liveSet(fn)
  else set(fn)
}

function setFont(font: string) {
  set((x) => {
    if (x.kind === 'text') return { ...x, style: { ...x.style, font, weight: nearestWeight(font, x.style.weight) } }
    if (x.kind === 'label' || x.kind === 'vlabel') return { ...x, font, weight: nearestWeight(font, x.weight) }
    return x
  })
}
function setWeight(w: number) {
  set((x) => {
    if (x.kind === 'text') return { ...x, style: { ...x.style, weight: w } }
    if (x.kind === 'label' || x.kind === 'vlabel') return { ...x, weight: w }
    return x
  })
}
const font = computed(() => (l.value?.kind === 'text' ? l.value.style.font : l.value && 'font' in l.value ? (l.value as { font: string }).font : ''))
const weight = computed(() => (l.value?.kind === 'text' ? l.value.style.weight : l.value && 'weight' in l.value ? (l.value as { weight: number }).weight : 0))

/** The words as they read now, a bound text as the post keeps it. */
const words = computed(() => {
  const x = l.value
  const p = ed.post()
  if (!x || !('text' in x)) return ''
  if (x.bind === 'headline') return p?.headline ?? ''
  if (x.bind === 'label') return p?.label ?? ''
  if (x.bind === 'credit') return p?.credit ?? ''
  return (ed.shown(x) as { text: string }).text
})

const BIND_NOTE = {
  headline: 'Tertaut ke judul post: ikut berubah saat judul ditulis ulang, diterjemahkan, atau diedit di bagian 01.',
  label: 'Tertaut ke label kategori post.',
  credit: 'Tertaut ke kredit foto post.',
  page: 'Tertaut ke alamat halaman di Pengaturan. Mengetik di sini melepas tautannya.',
}

function setColorOf(key: 'color' | 'bg', c: string) {
  liveSet((x) => {
    if (key === 'bg') return x.kind === 'label' ? { ...x, bg: c } : x
    if (x.kind === 'text') return { ...x, style: { ...x.style, color: c } }
    return 'color' in x ? ({ ...x, color: c } as DesignLayer) : x
  })
}
const mainColor = computed(() => {
  const x = l.value
  if (!x) return ''
  if (x.kind === 'text') return x.style.color
  return 'color' in x ? (x as { color: string }).color : ''
})

const ALIGNS: Array<{ id: TextBoxStyle['align']; label: string }> = [{ id: 'left', label: 'Kiri' }, { id: 'center', label: 'Tengah' }, { id: 'right', label: 'Kanan' }]
const VALIGNS: Array<{ id: TextBoxStyle['valign']; label: string }> = [{ id: 'top', label: 'Atas' }, { id: 'middle', label: 'Tengah' }, { id: 'bottom', label: 'Bawah' }]

/** Sliders: turn (degrees), transparency (%), corner radius, darkening (%). */
function setMeta(key: 'rot' | 'opacity' | 'radius' | 'shade', v: number) {
  liveSet((x) => {
    if (key === 'rot') return { ...x, rot: v || undefined }
    if (key === 'opacity') return { ...x, opacity: v >= 100 ? undefined : v / 100 }
    if (key === 'radius') return 'rect' in x && x.kind !== 'text' ? ({ ...x, radius: Math.max(0, v) } as DesignLayer) : x
    return x.kind === 'photo' ? { ...x, shade: v / 100 || undefined } : x
  })
}

function setHighlightMode(mode: string) {
  const x = l.value
  if (x?.kind !== 'text') return
  const m = mode === 'color' || mode === 'marker' || mode === 'underline' ? mode : null
  textStyle({ highlight: m ? { mode: m, color: x.style.highlight?.color ?? '#FFD400' } : null })
}

function clearBg() {
  set(x => (x.kind === 'label' ? { ...x, bg: undefined } : x))
}
const radius = computed(() => (l.value && 'radius' in l.value ? (l.value as { radius?: number }).radius ?? 0 : 0))
const frameBorder = computed(() => {
  const x = l.value
  return x?.kind === 'fill' ? x.stroke : x?.kind === 'photo' || x?.kind === 'image' ? x.border : undefined
})
function setBorder(width: number, color?: string) {
  set((x) => {
    const s = width > 0 ? { width, color: color ?? frameBorder.value?.color ?? '#FFFFFF' } : undefined
    if (x.kind === 'fill') return { ...x, stroke: s }
    if (x.kind === 'photo' || x.kind === 'image') return { ...x, border: s }
    return x
  })
}
function setBorderColor(c: string) {
  liveSet((x) => {
    if (x.kind === 'fill' && x.stroke) return { ...x, stroke: { ...x.stroke, color: c } }
    if ((x.kind === 'photo' || x.kind === 'image') && x.border) return { ...x, border: { ...x.border, color: c } }
    return x
  })
}
</script>

<template>
  <div class="dp">
    <p class="hint lead">Klik bagian gambar di kanvas, atau pilih dari daftar. Judul, label, kredit, dan alamat halaman tetap tertaut ke post.</p>

    <ol class="layers" aria-label="Lapisan, paling atas dulu">
      <li v-for="x in list" :key="x.id" :class="{ on: x.id === ed.selected.value, off: x.hidden }">
        <button type="button" class="pick" @click="ed.selected.value = x.id">
          <UiIcon :name="KIND_ICON[x.kind]" :size="14" />
          <span class="nm">{{ x.name }}</span>
          <i v-if="x.bind" class="mono">tertaut</i>
        </button>
        <button type="button" class="ic" :title="x.hidden ? 'Tampilkan' : 'Sembunyikan'" @click="ed.toggle('hidden', x.id)"><UiIcon name="eye" :size="14" :class="{ dim: x.hidden }" /></button>
        <button type="button" class="ic" :title="x.locked ? 'Buka kunci' : 'Kunci'" @click="ed.toggle('locked', x.id)"><UiIcon :name="x.locked ? 'lock' : 'unlock'" :size="14" :class="{ dim: !x.locked }" /></button>
      </li>
    </ol>

    <div v-if="l && box" class="props">
      <div class="row head">
        <b class="grow">{{ l.name }}</b>
        <button class="btn icon sm ghost" title="Ke depan" @click="ed.reorder('depan')"><UiIcon name="layer-up" :size="14" /></button>
        <button class="btn icon sm ghost" title="Ke belakang" @click="ed.reorder('belakang')"><UiIcon name="layer-down" :size="14" /></button>
        <button class="btn icon sm ghost" title="Duplikat" @click="ed.duplicate()"><UiIcon name="copy" :size="14" /></button>
        <button class="btn icon sm ghost" title="Hapus" :disabled="l.locked" @click="ed.remove()"><UiIcon name="trash" :size="14" /></button>
      </div>

      <div class="grid4">
        <label><span class="label">X</span><input class="field mono" type="number" :value="Math.round(box.x)" @change="setBox('x', num($event))"></label>
        <label><span class="label">Y</span><input class="field mono" type="number" :value="Math.round(box.y)" @change="setBox('y', num($event))"></label>
        <label><span class="label">Lebar</span><input class="field mono" type="number" min="4" :value="Math.round(box.w)" :disabled="l.kind === 'label' || l.kind === 'vlabel' || l.kind === 'logo'" @change="setBox('w', num($event))"></label>
        <label><span class="label">Tinggi</span><input class="field mono" type="number" min="4" :value="Math.round(box.h)" :disabled="l.kind === 'label' || l.kind === 'vlabel' || l.kind === 'logo'" @change="setBox('h', num($event))"></label>
      </div>
      <div class="two">
        <label><span class="label">Putar <span class="val">{{ Math.round(l.rot ?? 0) }}°</span></span>
          <input type="range" min="-180" max="180" step="1" :value="l.rot ?? 0" @input="setMeta('rot', num($event))" @change="liveEnd">
        </label>
        <label><span class="label">Transparansi <span class="val">{{ Math.round((l.opacity ?? 1) * 100) }}%</span></span>
          <input type="range" min="5" max="100" :value="Math.round((l.opacity ?? 1) * 100)" @input="setMeta('opacity', num($event))" @change="liveEnd">
        </label>
      </div>

      <!-- words -->
      <template v-if="'text' in l">
        <label class="label" for="dp-words">Teks</label>
        <textarea id="dp-words" class="area small-area" rows="3" :value="words" spellcheck="false" @change="ed.setText(l.id, val($event))" />
        <p v-if="l.bind" class="hint small">{{ BIND_NOTE[l.bind] }}</p>
        <div class="two">
          <label><span class="label">Huruf</span>
            <select class="select" :value="font" @change="setFont(val($event))">
              <option v-for="f in FONT_FAMILIES" :key="f.family" :value="f.family">{{ f.label }}</option>
            </select>
          </label>
          <label><span class="label">Tebal</span>
            <select class="select" :value="weight" @change="setWeight(num($event))">
              <option v-for="w in fontWeights(font)" :key="w" :value="w">{{ w }}</option>
            </select>
          </label>
        </div>
      </template>
      <template v-if="l.kind === 'text'">
        <div class="grid4">
          <label><span class="label">Maks</span><input class="field mono" type="number" min="8" max="400" :value="Math.round(l.style.maxSize)" @change="textStyle({ maxSize: num($event), minSize: Math.min(l.style.minSize, num($event)) })"></label>
          <label><span class="label">Min</span><input class="field mono" type="number" min="6" max="400" :value="Math.round(l.style.minSize)" @change="textStyle({ minSize: Math.min(num($event), l.style.maxSize) })"></label>
          <label><span class="label">Baris</span><input class="field mono" type="number" min="0.7" max="2.5" step="0.02" :value="l.style.lineHeight" @change="textStyle({ lineHeight: num($event) })"></label>
          <label><span class="label">Maks baris</span><input class="field mono" type="number" min="1" max="20" :value="l.style.maxLines" @change="textStyle({ maxLines: num($event) })"></label>
        </div>
        <div class="two">
          <div>
            <span class="label">Rata</span>
            <div class="seg">
              <button v-for="a in ALIGNS" :key="a.id" :class="{ on: l.style.align === a.id }" @click="textStyle({ align: a.id })">{{ a.label }}</button>
            </div>
          </div>
          <div>
            <span class="label">Posisi tegak</span>
            <div class="seg">
              <button v-for="a in VALIGNS" :key="a.id" :class="{ on: l.style.valign === a.id }" @click="textStyle({ valign: a.id })">{{ a.label }}</button>
            </div>
          </div>
        </div>
        <label class="switch row-gap"><input type="checkbox" :checked="l.style.uppercase" @change="textStyle({ uppercase: !l.style.uppercase })"> Huruf kapital semua</label>
        <label class="switch"><input type="checkbox" :checked="!!l.style.shadow" @change="textStyle({ shadow: l.style.shadow ? undefined : { color: 'rgba(0,0,0,0.55)', blur: 10, y: 2 } })"> Bayangan di belakang huruf</label>
      </template>

      <!-- colours -->
      <div class="colors">
        <label v-if="mainColor" class="col"><span class="label">Warna</span>
          <input type="color" :value="hex6(mainColor)" @input="setColorOf('color', val($event))" @change="liveEnd">
        </label>
        <label v-if="l.kind === 'text'" class="col"><span class="label">Sorot *kata*</span>
          <input type="color" :value="hex6(l.style.highlight?.color, '#ffd400')" @input="textStyle({ highlight: { mode: l.style.highlight?.mode ?? 'color', color: val($event) } }, 'live')" @change="liveEnd">
        </label>
        <div v-if="l.kind === 'text'" class="col">
          <span class="label">Gaya sorot</span>
          <select class="select" :value="l.style.highlight?.mode ?? ''" @change="setHighlightMode(val($event))">
            <option value="">Tidak ada</option>
            <option value="color">Warna huruf</option>
            <option value="marker">Stabilo</option>
            <option value="underline">Garis bawah</option>
          </select>
        </div>
        <label v-if="l.kind === 'label'" class="col"><span class="label">Latar</span>
          <input type="color" :value="hex6(l.bg, '#ffd400')" @input="setColorOf('bg', val($event))" @change="liveEnd">
        </label>
      </div>
      <label v-if="l.kind === 'label' && l.bg" class="switch"><input type="checkbox" checked @change="clearBg"> Pakai latar</label>

      <!-- frames and boxes -->
      <template v-if="l.kind === 'photo' || l.kind === 'image' || l.kind === 'fill'">
        <div class="two">
          <label v-if="!(l.kind === 'fill' && l.ellipse)"><span class="label">Sudut <span class="val">{{ Math.round(radius) }}</span></span>
            <input type="range" min="0" :max="Math.round(Math.min(box.w, box.h) / 2)" :value="radius" @input="setMeta('radius', num($event))" @change="liveEnd">
          </label>
          <label><span class="label">Tepi <span class="val">{{ frameBorder?.width ?? 0 }}</span></span>
            <input type="range" min="0" max="60" :value="frameBorder?.width ?? 0" @change="setBorder(num($event))">
          </label>
        </div>
        <label v-if="frameBorder" class="col inline"><span class="label">Warna tepi</span>
          <input type="color" :value="hex6(frameBorder.color, '#ffffff')" @input="setBorderColor(val($event))" @change="liveEnd">
        </label>
        <label v-if="l.kind === 'photo'"><span class="label">Gelapkan <span class="val">{{ Math.round((l.shade ?? 0) * 100) }}%</span></span>
          <input type="range" min="0" max="80" :value="Math.round((l.shade ?? 0) * 100)" @input="setMeta('shade', num($event))" @change="liveEnd">
        </label>
        <div class="row wrap tools">
          <button v-if="l.kind !== 'fill'" class="btn sm" @click="ed.cropping.value = l.id"><UiIcon name="crop" :size="14" /> Atur isi</button>
          <button class="btn sm" @click="ed.flip('x')"><UiIcon name="flip" :size="14" /> Balik</button>
          <button class="btn sm" @click="ed.flip('y')">Balik atas-bawah</button>
        </div>
      </template>

      <label v-if="l.kind === 'line'"><span class="label">Tebal <span class="val">{{ Math.round(l.width) }}</span></span>
        <input type="range" min="1" max="60" :value="l.width" @input="liveSet(x => (x.kind === 'line' ? { ...x, width: num($event) } : x))" @change="liveEnd">
      </label>
    </div>
    <p v-else class="hint">Belum ada yang dipilih.</p>
  </div>
</template>

<style scoped>
.dp {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.lead {
  margin: 0;
}
.layers {
  list-style: none;
  margin: 0;
  padding: 4px;
  border: 1px solid var(--line);
  border-radius: 4px;
  background: var(--bg-deep);
  max-height: 230px;
  overflow-y: auto;
}
.layers li {
  display: flex;
  align-items: center;
  gap: 2px;
  border-radius: 3px;
}
.layers li.on {
  background: rgba(124, 108, 255, 0.18);
  outline: 1px solid rgba(124, 108, 255, 0.6);
}
.layers li.off .nm {
  opacity: 0.45;
  text-decoration: line-through;
}
.pick {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  height: 28px;
  padding: 0 8px;
  border: 0;
  background: transparent;
  color: var(--paper);
  font: 500 13px var(--ui);
  cursor: pointer;
  text-align: left;
}
.pick .nm {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.pick i {
  font-style: normal;
  font-size: 10px;
  color: #a59bff;
}
.ic {
  width: 26px;
  height: 26px;
  display: grid;
  place-items: center;
  border: 0;
  background: transparent;
  color: var(--paper-2);
  cursor: pointer;
  border-radius: 3px;
}
.ic:hover {
  background: var(--raise);
}
.ic .dim {
  opacity: 0.35;
}
.props {
  display: flex;
  flex-direction: column;
  gap: 8px;
  border-top: 1px solid var(--line);
  padding-top: 10px;
}
.props .head {
  gap: 4px;
  align-items: center;
}
.props .head b {
  font: 600 13px var(--ui);
}
.grid4 {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 6px;
}
.grid4 .field {
  height: 30px;
  padding: 0 6px;
  font-size: 12px;
}
.two {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}
.label {
  margin: 0 0 4px;
}
.colors {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: flex-end;
}
.col {
  display: flex;
  flex-direction: column;
}
.col.inline {
  flex-direction: row;
  align-items: center;
  gap: 10px;
}
.col input[type='color'] {
  width: 46px;
  height: 30px;
  padding: 0;
  border: 1px solid var(--line-2);
  border-radius: 3px;
  background: none;
  cursor: pointer;
}
.small {
  font-size: 12px;
  margin: 0;
}
</style>
