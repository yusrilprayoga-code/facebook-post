<script setup lang="ts">
// The properties of what is chosen on the timeline, as in a video editor's details panel: a segment (speed, voice
// volume, mirror), a text card (words, band, timing), the music (volume); with nothing chosen, the project and its
// automatic edit.
import { SPEEDS, segmentLength, segmentStarts } from '~~/shared/video/timeline'
import type { OverlayCard } from '~~/shared/video/types'

const c = useCartEditor()
const { doc } = c

const segIndex = computed(() => (c.pick.value?.kind === 'seg' ? c.pick.value.i : -1))
const cardIndex = computed(() => (c.pick.value?.kind === 'card' ? c.pick.value.i : -1))
const seg = c.pickedSeg
const card = c.pickedCard
const music = computed(() => (c.pick.value?.kind === 'music' ? doc.value?.cart.music ?? null : null))
const clip = computed(() => (seg.value ? c.clipOf(seg.value.clip) : undefined))
const segStart = computed(() => (segIndex.value >= 0 ? segmentStarts(c.segs.value)[segIndex.value] ?? 0 : 0))
const sec = (n: number) => `${(Math.round(n * 10) / 10).toLocaleString('id-ID')} dtk`
const num = (e: Event) => Number((e.target as HTMLInputElement).value.replace(',', '.'))

function setCardNum(key: 'start' | 'seconds', e: Event) {
  const n = num(e)
  if (!Number.isFinite(n) || cardIndex.value < 0) return
  const v = key === 'start' ? Math.max(0, Math.round(n * 10) / 10) : Math.min(30, Math.max(0.5, Math.round(n * 10) / 10))
  c.setCard(cardIndex.value, { [key]: v } as Partial<OverlayCard>)
}
</script>

<template>
  <div class="props">
    <!-- a segment of footage -->
    <template v-if="seg">
      <header>
        <p class="slug">Potongan {{ segIndex + 1 }} dari {{ c.segs.value.length }}</p>
        <h3>{{ clip?.name ?? 'Rekaman' }}</h3>
        <p class="meta mono">{{ sec(segStart) }} di video · {{ sec(segmentLength(seg)) }} · dari detik {{ seg.from.toFixed(1) }}–{{ seg.to.toFixed(1) }} rekaman</p>
      </header>
      <div>
        <p class="label">Kecepatan</p>
        <div class="seg full" role="radiogroup" aria-label="Kecepatan">
          <button v-for="s in SPEEDS" :key="s" type="button" role="radio" :aria-checked="seg.speed === s" :class="{ on: seg.speed === s }" @click="c.tune({ speed: s })">{{ s }}×</button>
        </div>
      </div>
      <div>
        <label class="label" for="pvol">Volume suara</label>
        <div class="row">
          <input id="pvol" type="range" min="0" max="200" step="5" :value="Math.round(seg.volume * 100)" @input="c.tune({ volume: Number(($event.target as HTMLInputElement).value) / 100 }, false)" @change="c.tuneDone()">
          <span class="mono pct">{{ Math.round(seg.volume * 100) }}%</span>
        </div>
      </div>
      <label class="switch"><input type="checkbox" :checked="!!seg.flip" @change="c.tune({ flip: ($event.target as HTMLInputElement).checked })"> Cerminkan kiri dan kanan</label>
      <div class="acts">
        <button v-tip="{ text: 'Belah di playhead', keys: 'Ctrl+B' }" type="button" class="btn sm" @click="c.split()"><UiIcon name="split" :size="16" /> Belah</button>
        <button v-tip="{ text: 'Gandakan', keys: 'Ctrl+D' }" type="button" class="btn sm" @click="c.duplicate()"><UiIcon name="copy" :size="16" /> Gandakan</button>
        <button v-tip="{ text: 'Hapus potongan', keys: 'Delete' }" type="button" class="btn sm ghost danger" @click="c.removePicked()"><UiIcon name="trash" :size="16" /> Hapus</button>
      </div>
    </template>

    <!-- a text card -->
    <template v-else-if="card">
      <header>
        <p class="slug">Kartu {{ cardIndex + 1 }} dari {{ doc?.cart.cards.length }}</p>
        <h3>Kartu teks</h3>
      </header>
      <div>
        <label class="label" for="ptext">Teks</label>
        <textarea id="ptext" :value="card.text" class="area" rows="3" maxlength="120" @change="c.setCard(cardIndex, { text: ($event.target as HTMLTextAreaElement).value })" />
        <p class="hint">Apit kata dengan <code>*bintang*</code> untuk stabilo.</p>
      </div>
      <div>
        <p class="label">Posisi</p>
        <div class="seg full">
          <button type="button" :class="{ on: card.place === 'atas' }" @click="c.setCard(cardIndex, { place: 'atas' })">Pita atas</button>
          <button type="button" :class="{ on: card.place === 'bawah' }" @click="c.setCard(cardIndex, { place: 'bawah' })">Pita bawah</button>
        </div>
      </div>
      <div class="two">
        <label>
          <span class="label">Mulai (dtk)</span>
          <input :value="card.start" class="field mono" inputmode="decimal" @change="setCardNum('start', $event)">
        </label>
        <label>
          <span class="label">Lama (dtk)</span>
          <input :value="card.seconds" class="field mono" inputmode="decimal" @change="setCardNum('seconds', $event)">
        </label>
      </div>
      <div class="acts">
        <button v-tip="{ text: 'Gandakan kartu', keys: 'Ctrl+D' }" type="button" class="btn sm" @click="c.duplicate()"><UiIcon name="copy" :size="16" /> Gandakan</button>
        <button v-tip="{ text: 'Hapus kartu', keys: 'Delete' }" type="button" class="btn sm ghost danger" @click="c.removePicked()"><UiIcon name="trash" :size="16" /> Hapus</button>
      </div>
    </template>

    <!-- the music -->
    <template v-else-if="music">
      <header>
        <p class="slug">Musik</p>
        <h3>{{ music.name }}</h3>
        <p class="meta mono">{{ sec(music.seconds) }}, diputar berulang sepanjang video</p>
      </header>
      <div>
        <label class="label" for="pmus">Volume musik</label>
        <div class="row">
          <input id="pmus" type="range" min="0" max="150" step="5" :value="Math.round(music.volume * 100)" @input="c.setMusicVolume(Number(($event.target as HTMLInputElement).value), false)" @change="c.setMusicVolume(Number(($event.target as HTMLInputElement).value), true)">
          <span class="mono pct">{{ Math.round(music.volume * 100) }}%</span>
        </div>
      </div>
      <div class="acts">
        <button type="button" class="btn sm ghost danger" @click="c.removePicked()"><UiIcon name="trash" :size="16" /> Hapus musik</button>
      </div>
      <p class="hint">Hanya musik yang boleh kamu pakai untuk promosi. Paling aman tambahkan musik komersial TikTok di aplikasinya saat posting.</p>
    </template>

    <!-- nothing chosen: the project -->
    <template v-else>
      <header>
        <p class="slug">Proyek</p>
        <h3>Video keranjang</h3>
      </header>
      <dl class="facts">
        <dt>Durasi</dt><dd class="mono">{{ sec(c.total.value) }}</dd>
        <dt>Ukuran</dt><dd class="mono">1080×1920 · 30 fps</dd>
        <dt>Potongan</dt><dd class="mono">{{ c.segs.value.length }}</dd>
        <dt>Kartu teks</dt><dd class="mono">{{ doc?.cart.cards.length ?? 0 }}</dd>
        <dt>Penanda</dt><dd class="mono">{{ c.marks.value.length }}</dd>
      </dl>
      <div v-if="doc">
        <p class="label">Edit otomatis</p>
        <label class="switch"><input type="checkbox" :checked="doc.cart.auto.trim" @change="c.setTrim(($event.target as HTMLInputElement).checked)"> Potong jeda dan bagian kosong</label>
        <label class="switch"><input type="checkbox" :checked="doc.cart.auto.loud" @change="c.setLoud(($event.target as HTMLInputElement).checked)"> Ratakan suara (sekitar −14 LUFS)</label>
      </div>
      <p class="hint">Pilih potongan, kartu, atau musik di timeline untuk mengatur kecepatan, volume, cermin, teks, dan posisinya. Tekan <kbd>?</kbd> untuk daftar pintasan.</p>
    </template>
  </div>
</template>

<style scoped>
.props {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 16px 20px 24px;
}
header h3 {
  margin: 4px 0 0;
  font: 500 16px/24px var(--ui);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.meta {
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--muted);
}
.seg.full {
  display: flex;
  width: 100%;
}
.seg.full > button {
  flex: 1;
}
.pct {
  min-width: 44px;
  font-size: 12px;
  text-align: right;
}
.acts {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.two {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}
.two .label {
  margin-bottom: 4px;
}
.facts {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 8px 16px;
  margin: 0;
  font-size: 13px;
}
.facts dt {
  color: var(--muted);
}
.facts dd {
  margin: 0;
  text-align: right;
  font-variant-numeric: tabular-nums;
}
.switch + .switch {
  margin-top: 8px;
}
code {
  font-family: var(--mono);
  color: var(--paper-2);
}
</style>
