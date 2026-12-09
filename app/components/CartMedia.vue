<script setup lang="ts">
// The media panel of the cart video editor, as in a video editor on a computer: the creator's footage (import it,
// drag it into the timeline or add it at the playhead), the music under the voice, text cards to add, and the
// subtitles heard in the footage.
import { LIMITS } from '~~/shared/video/plan'
import { STRIP_H, STRIP_W } from '~~/shared/video/timeline'
import type { Clip } from '~~/shared/video/types'

type Tab = 'media' | 'audio' | 'teks' | 'subtitle'
const TABS: Array<{ id: Tab; label: string; icon: string }> = [
  { id: 'media', label: 'Media', icon: 'film' },
  { id: 'audio', label: 'Audio', icon: 'music' },
  { id: 'teks', label: 'Teks', icon: 'text' },
  { id: 'subtitle', label: 'Subtitle', icon: 'subtitle' },
]

const c = useCartEditor()
const { doc, ed } = c
const busy = ed.busy
const tab = ref<Tab>('media')
const over = ref(false)
const fileInput = ref<HTMLInputElement | null>(null)
const musicInput = ref<HTMLInputElement | null>(null)

const clips = computed(() => doc.value?.cart.clips ?? [])
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
const thumb = (clip: Clip) => `url(/api/video/${encodeURIComponent(ed.id.value)}/clip/${encodeURIComponent(clip.id)}/strip?s=${STRIP_W}x${STRIP_H})`
const used = (clip: Clip) => c.segs.value.filter(s => s.clip === clip.id).length

function onPick(e: Event) {
  const input = e.target as HTMLInputElement
  c.importFiles(input.files)
  input.value = ''
}
function onDrop(e: DragEvent) {
  over.value = false
  c.importFiles(e.dataTransfer?.files ?? null)
}
function dragClip(e: DragEvent, clip: Clip) {
  e.dataTransfer?.setData('application/x-studio-clip', clip.id)
  if (e.dataTransfer) e.dataTransfer.effectAllowed = 'copy'
}
function onMusic(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (file) c.pickMusic(file)
}
function pickCard(i: number) {
  const k = doc.value?.cart.cards[i]
  if (!k) return
  c.pick.value = { kind: 'card', i }
  c.seek(k.start + Math.min(0.5, k.seconds / 2))
}

// subtitles heard in the footage
const withAudio = computed(() => clips.value.some(x => x.audio))
const allHeard = computed(() => !!clips.value.length && clips.value.every(x => x.words || !x.audio))
const anyWords = computed(() => clips.value.some(x => x.words?.length))
const confirm = useConfirmDialog()
async function makeSubs() {
  if (allHeard.value && !await confirm('Gemini mendengarkan ulang semua rekaman. Subtitle yang sudah kamu koreksi akan ditimpa. Lanjut?')) return
  ed.subtitle(true, allHeard.value)
}
</script>

<template>
  <aside class="media" aria-label="Media">
    <div class="mtabs" role="tablist" aria-label="Isi panel">
      <button
        v-for="x in TABS"
        :key="x.id"
        type="button"
        role="tab"
        :aria-selected="tab === x.id"
        :class="{ on: tab === x.id }"
        @click="tab = x.id"
      >
        <UiIcon :name="x.icon" :size="18" />
        <span>{{ x.label }}</span>
      </button>
    </div>

    <!-- the footage -->
    <div v-if="tab === 'media'" class="mbody" :class="{ over }" @dragover.prevent="over = true" @dragleave.self="over = false" @drop.prevent="onDrop">
      <div class="mhead">
        <button v-tip="'Video dari HP atau komputer, bisa beberapa sekaligus'" type="button" class="btn sm" :disabled="!!busy || clips.length >= LIMITS.clips" @click="fileInput?.click()">
          <UiIcon :name="busy === 'upload' ? 'refresh' : 'upload'" :size="16" :class="{ spin: busy === 'upload' }" /> Impor
        </button>
        <span class="mono count">{{ clips.length }}/{{ LIMITS.clips }}</span>
        <input ref="fileInput" type="file" accept="video/*,.mp4,.mov,.m4v,.webm,.mkv" multiple class="sr-only" @change="onPick">
      </div>
      <div v-if="Object.keys(c.uploads.value).length" class="ups">
        <div v-for="(p, name) in c.uploads.value" :key="name" class="prog">
          <span :style="{ width: `${Math.round(p * 100)}%` }" />
          <em class="mono">{{ name }} · {{ p >= 1 ? 'dibaca ffmpeg…' : `${Math.round(p * 100)}%` }}</em>
        </div>
      </div>
      <ul v-if="clips.length" class="tiles">
        <li
          v-for="clip in clips"
          :key="clip.id"
          class="tile"
          draggable="true"
          :title="`${clip.name} · ${clip.width}×${clip.height} · seret ke timeline`"
          @dragstart="dragClip($event, clip)"
        >
          <div class="th" :style="{ backgroundImage: thumb(clip) }">
            <span class="len mono">{{ clock(clip.seconds) }}</span>
            <span v-if="used(clip)" class="used mono">{{ used(clip) }}× di timeline</span>
            <div class="acts">
              <button v-tip="'Tambah setelah potongan di playhead'" type="button" :aria-label="`Tambah ${clip.name} ke timeline`" @click="c.insertClip(clip.id)"><UiIcon name="plus" :size="16" /></button>
              <button v-tip="'Hapus rekaman'" type="button" :aria-label="`Hapus ${clip.name}`" @click="c.removeClip(clip)"><UiIcon name="trash" :size="16" /></button>
            </div>
          </div>
          <p class="nm">{{ clip.name }}</p>
          <p v-if="!clip.audio || clip.height < clip.width || clip.hdr" class="tags mono">
            <span v-if="!clip.audio">tanpa suara</span><span v-if="clip.height < clip.width">mendatar</span><span v-if="clip.hdr">HDR</span>
          </p>
        </li>
      </ul>
      <div v-else class="empty">
        <UiIcon name="upload" :size="24" />
        <p>Seret video dari HP ke sini, atau tekan Impor</p>
        <p class="hint">MP4, MOV, M4V, WEBM, atau MKV, maksimal 1 GB per file. Video tegak (9:16) paling pas; yang mendatar dipotong ke tengah.</p>
      </div>
      <p v-if="clips.length" class="hint foot">Seret klip ke timeline untuk menaruhnya di tempat lain, atau pakai tombol + untuk menaruhnya setelah potongan di playhead.</p>
    </div>

    <!-- the music -->
    <div v-else-if="tab === 'audio'" class="mbody">
      <div v-if="doc?.cart.music" class="music" :class="{ on: c.pick.value?.kind === 'music' }" @click="c.pick.value = { kind: 'music', i: 0 }">
        <UiIcon name="music" :size="18" />
        <div class="grow">
          <b>{{ doc.cart.music.name }}</b>
          <span class="mono">{{ clock(doc.cart.music.seconds) }} · volume {{ Math.round(doc.cart.music.volume * 100) }}%</span>
        </div>
      </div>
      <label v-else class="btn sm block file" :class="{ wait: c.musicUpload.value !== null }">
        <UiIcon :name="c.musicUpload.value !== null ? 'refresh' : 'plus'" :size="16" :class="{ spin: c.musicUpload.value !== null }" />
        {{ c.musicUpload.value !== null ? `Mengunggah ${Math.round(c.musicUpload.value * 100)}%` : 'Tambah musik' }}
        <input ref="musicInput" type="file" accept="audio/*,.mp3,.m4a,.aac,.wav,.ogg" class="sr-only" :disabled="c.musicUpload.value !== null" @change="onMusic">
      </label>
      <template v-if="doc?.cart.music">
        <label class="label" for="mvol">Volume musik</label>
        <div class="row">
          <input id="mvol" type="range" min="0" max="150" step="5" :value="Math.round(doc.cart.music.volume * 100)" @input="c.setMusicVolume(Number(($event.target as HTMLInputElement).value), false)" @change="c.setMusicVolume(Number(($event.target as HTMLInputElement).value), true)">
          <span class="mono pct">{{ Math.round(doc.cart.music.volume * 100) }}%</span>
        </div>
        <button type="button" class="btn sm ghost danger" @click="c.pick.value = { kind: 'music', i: 0 }; c.removePicked()"><UiIcon name="trash" :size="16" /> Hapus musik</button>
      </template>
      <p class="hint">Musik diputar berulang di bawah suaramu, pelan di awal dan akhir. Hanya musik yang boleh kamu pakai untuk promosi: paling aman tambahkan musik komersial TikTok di aplikasinya saat posting.</p>
    </div>

    <!-- text cards -->
    <div v-else-if="tab === 'teks'" class="mbody">
      <p class="label">Tambah di playhead</p>
      <div class="presets">
        <button type="button" class="preset atas" @click="c.addCard('atas')"><span>Kartu atas</span><i>pita atas layar</i></button>
        <button type="button" class="preset bawah" @click="c.addCard('bawah')"><span>Kartu bawah</span><i>pita bawah layar</i></button>
      </div>
      <button type="button" class="btn sm ghost" :disabled="!doc?.shoot.shots.length" @click="c.refillCards()"><UiIcon name="refresh" :size="16" /> Isi ulang dari naskah</button>
      <p class="label">Kartu di video</p>
      <ol v-if="doc?.cart.cards.length" class="cardlist">
        <li v-for="(k, i) in doc.cart.cards" :key="i">
          <button type="button" :class="{ on: c.pick.value?.kind === 'card' && c.pick.value.i === i }" @click="pickCard(i)">
            <span class="mono t">{{ k.start.toFixed(1) }}s</span>
            <span class="tx">{{ k.text.replace(/\*/g, '') }}</span>
            <span class="mono pl">{{ k.place }}</span>
          </button>
        </li>
      </ol>
      <p v-else class="hint">Belum ada kartu.</p>
      <p class="hint">Kartu kertas di pita atas atau bawah supaya produk di tengah tetap terlihat. Apit kata dengan <code>*bintang*</code> untuk stabilo.</p>
    </div>

    <!-- subtitles -->
    <div v-else class="mbody">
      <label class="switch"><input type="checkbox" :checked="c.subsOn.value" @change="c.toggleSubs()"> Tampilkan subtitle di video</label>
      <button type="button" class="btn sm" :disabled="!!busy || !withAudio" @click="makeSubs">
        <UiIcon :name="busy === 'subs' ? 'refresh' : 'mic'" :size="16" :class="{ spin: busy === 'subs' }" />
        {{ busy === 'subs' ? 'Gemini mendengarkan…' : allHeard ? 'Dengar ulang' : 'Buat subtitle dari ucapan' }}
      </button>
      <button type="button" class="btn sm ghost" :disabled="!!busy || !anyWords || !doc?.cart.cards.length" @click="ed.subtitle(false)">
        <UiIcon :name="busy === 'sync' ? 'refresh' : 'clock'" :size="16" :class="{ spin: busy === 'sync' }" /> Samakan kartu dengan ucapan
      </button>
      <p class="hint">Gemini mendengarkan suaramu dan menulis subtitle (perlu GEMINI_API_KEY). Kartu fakta dipindah ke saat kata-katanya kamu ucapkan. Periksa ejaannya di bawah sebelum render.</p>
      <details v-for="clip in clips.filter(x => x.words?.length)" :key="clip.id" class="heard">
        <summary class="mono">{{ clip.name }} · {{ clip.words?.length }} potong</summary>
        <div class="caps">
          <input v-for="(w, k) in clip.words" :key="k" v-model="w.text" class="field cap" :size="Math.max(4, w.text.length)" :aria-label="`Subtitle ${k + 1}`" @input="ed.changed">
        </div>
      </details>
    </div>
  </aside>
</template>

<style scoped>
.media {
  display: flex;
  flex-direction: column;
  min-height: 0;
  background: var(--panel);
}
.mtabs {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  border-bottom: 1px solid var(--line);
}
.mtabs button {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 8px 4px;
  border: 0;
  border-bottom: 2px solid transparent;
  background: transparent;
  color: var(--muted);
  font: 500 12px/16px var(--ui);
  cursor: pointer;
  transition: color 0.12s var(--ease), border-color 0.12s var(--ease);
}
.mtabs button:hover {
  color: var(--paper);
}
.mtabs button.on {
  color: var(--paper);
  border-bottom-color: var(--hl);
}
.mbody {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 12px;
  scrollbar-width: thin;
}
.mbody.over {
  outline: 2px dashed var(--paper-2);
  outline-offset: -6px;
}
.mhead {
  display: flex;
  align-items: center;
  gap: 8px;
}
.mhead .count {
  margin-left: auto;
  font-size: 12px;
  color: var(--muted);
}
.ups {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.tiles {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(112px, 1fr));
  gap: 12px 8px;
}
.tile {
  min-width: 0;
  cursor: grab;
}
.th {
  position: relative;
  aspect-ratio: 9 / 16;
  border-radius: 6px;
  border: 1px solid var(--line-2);
  background-color: #22211d;
  background-size: auto 100%;
  background-position: 0 0;
  background-repeat: no-repeat;
  overflow: hidden;
}
.len,
.used {
  position: absolute;
  padding: 2px 4px;
  border-radius: 3px;
  background: rgba(0, 0, 0, 0.72);
  color: var(--paper);
  font-size: 10px;
}
.len {
  right: 4px;
  bottom: 4px;
}
.used {
  left: 4px;
  top: 4px;
}
.acts {
  position: absolute;
  left: 4px;
  bottom: 4px;
  display: flex;
  gap: 4px;
  opacity: 0;
  transition: opacity 0.12s var(--ease);
}
.tile:hover .acts,
.tile:focus-within .acts {
  opacity: 1;
}
.acts button {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border: 0;
  border-radius: 4px;
  background: rgba(17, 17, 15, 0.86);
  color: var(--paper);
  cursor: pointer;
}
.acts button:hover {
  background: var(--paper);
  color: var(--bg);
}
.nm {
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--paper-2);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin: 2px 0 0;
  font-size: 10px;
  color: var(--red);
}
.empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 32px 12px;
  border: 1px dashed var(--line-2);
  border-radius: 6px;
  text-align: center;
  color: var(--paper-2);
}
.empty p {
  margin: 0;
}
.foot {
  margin: 0;
}
.music {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px;
  border: 1px solid var(--line-2);
  border-radius: 6px;
  background: var(--bg-deep);
  cursor: pointer;
}
.music.on {
  border-color: var(--hl);
}
.music b {
  display: block;
  font-weight: 500;
  font-size: 13px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.music span {
  font-size: 11px;
  color: var(--muted);
}
.file.wait {
  opacity: 0.7;
  pointer-events: none;
}
.pct {
  min-width: 40px;
  font-size: 12px;
  text-align: right;
}
.presets {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}
.preset {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
  padding: 12px;
  border-radius: 6px;
  border: 1px solid #77661c;
  background: #2a2614;
  color: #ffe98a;
  font: 500 13px var(--ui);
  cursor: pointer;
  text-align: left;
}
.preset.bawah {
  border-color: #23677d;
  background: #132830;
  color: #a6e4f7;
}
.preset i {
  font-style: normal;
  font-size: 11px;
  color: var(--paper-2);
}
.preset:hover {
  border-color: var(--paper-2);
}
.cardlist {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.cardlist button {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 8px;
  border: 1px solid var(--line);
  border-radius: 4px;
  background: var(--bg-deep);
  color: var(--paper-2);
  text-align: left;
  cursor: pointer;
}
.cardlist button.on {
  border-color: var(--hl);
  color: var(--paper);
}
.cardlist .t,
.cardlist .pl {
  flex: none;
  font-size: 11px;
  color: var(--muted);
}
.cardlist .tx {
  flex: 1;
  min-width: 0;
  font-size: 13px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.heard summary {
  cursor: pointer;
  font-size: 11px;
  color: var(--muted);
}
.caps {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 8px;
}
.cap {
  width: auto;
  padding: 4px 8px;
  font-size: 13px;
}
code {
  font-family: var(--mono);
  color: var(--paper-2);
}
</style>
