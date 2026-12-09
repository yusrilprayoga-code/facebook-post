<script setup lang="ts">
// The fact video: paper-collage scenes the studio draws from the post. It never carries the yellow cart (TikTok Shop
// Indonesia bans cart content that is not filmed live or that comes from other users); it is for reach.
import { fullTiktokCaption, sceneSeconds, timeline } from '~~/shared/video/plan'
import { PALETTES, SCENE_KINDS } from '~~/shared/video/types'
import type { SceneKind, VideoScene } from '~~/shared/video/types'

const ed = useVideoEditor()
const { state, doc, busy, job, sigs, nonce, changed } = ed

const sel = ref(0)
const zones = ref(false)
const view = ref<'preview' | 'video'>('preview') // the 9:16 screen: a scene's preview or the finished video

watch(sel, () => {
  view.value = 'preview'
})
watch(() => ed.finished.value.n, () => {
  if (ed.finished.value.kind === 'fakta') view.value = 'video'
})
watch(() => doc.value?.scenes.length ?? 0, (n) => {
  if (sel.value >= n) sel.value = Math.max(0, n - 1)
})

const kindLabel = (k: SceneKind) => SCENE_KINDS.find(x => x.id === k)?.label ?? k
const kindHint = (k: SceneKind) => SCENE_KINDS.find(x => x.id === k)?.hint ?? ''

function move(i: number, by: number) {
  const d = doc.value
  if (!d) return
  const j = i + by
  if (j < 0 || j >= d.scenes.length) return
  const s = d.scenes.splice(i, 1)[0] as VideoScene
  d.scenes.splice(j, 0, s)
  sel.value = j
  changed()
}

function removeScene(i: number) {
  const d = doc.value
  if (!d || d.scenes.length <= 2) return
  d.scenes.splice(i, 1)
  sel.value = Math.min(sel.value, d.scenes.length - 1)
  changed()
}

function addScene(after: number, kind: SceneKind = 'fakta') {
  const d = doc.value
  if (!d || d.scenes.length >= 9) return
  const at = Math.min(after + 1, d.scenes.length - (d.scenes[d.scenes.length - 1]?.kind === 'tutup' ? 1 : 0))
  d.scenes.splice(at, 0, { kind, text: 'Tulis teksnya di sini.', big: '', vo: '', seconds: 0 })
  sel.value = at
  changed()
}

function setSeconds(s: VideoScene, v: string) {
  const n = Number(v.replace(',', '.'))
  s.seconds = Number.isFinite(n) && n > 0 ? Math.min(12, Math.max(1.5, n)) : 0
  changed()
}

// ---------- the scene timeline ----------

const sceneSecs = computed(() => doc.value?.scenes.map(s => sceneSeconds(s)) ?? [])

/** A scene's length pulled on the timeline (saved when let go). */
function onSceneSeconds(i: number, secs: number, done: boolean) {
  const s = doc.value?.scenes[i]
  if (!s) return
  s.seconds = Math.min(12, Math.max(1.5, Math.round(secs * 10) / 10))
  if (done) changed()
}

function onSceneMove(from: number, to: number) {
  const d = doc.value
  if (!d) return
  const [s] = d.scenes.splice(from, 1) as [VideoScene]
  d.scenes.splice(to, 0, s)
  sel.value = to
  changed()
}

// keys on the fact video (not while typing): arrows step through the scenes
function onKey(e: KeyboardEvent) {
  const el = e.target as HTMLElement | null
  if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return
  if (e.ctrlKey || e.metaKey || e.altKey) return
  const n = doc.value?.scenes.length ?? 0
  if (e.key === 'ArrowLeft' && sel.value > 0) {
    e.preventDefault()
    sel.value--
  } else if (e.key === 'ArrowRight' && sel.value < n - 1) {
    e.preventDefault()
    sel.value++
  }
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))

const confirm = useConfirmDialog()
async function replan(mode: 'ai' | 'offline') {
  if (state.value?.saved && !await confirm(mode === 'ai'
    ? 'Naskah video fakta, ide produk, dan caption akan ditulis ulang oleh AI. Tampilan, naskah rekam, dan rekamanmu tetap. Lanjut?'
    : 'Naskah video fakta, ide produk, dan caption dibuat ulang tanpa AI. Lanjut?')) return
  if (await ed.replan(mode)) sel.value = 0
}

const tl = computed(() => (doc.value ? timeline(doc.value.scenes) : null))
const frame = (i: number, w: number) => `/api/video/${ed.id.value}/frame?scene=${i}&w=${w}&v=${sigs.value[i] ?? nonce}`
const current = computed(() => doc.value?.scenes[sel.value] ?? null)

const tagsText = computed({
  get: () => doc.value?.hashtags.join(' ') ?? '',
  set: (v: string) => {
    if (!doc.value) return
    doc.value.hashtags = v.split(/[\s,]+/).filter(Boolean).map(t => (t.startsWith('#') ? t : `#${t}`))
    changed()
  },
})
const fullCaption = computed(() => (doc.value ? fullTiktokCaption(doc.value) : ''))

async function copy(text: string, what: string) {
  if (await copyText(text)) ed.toast.ok(`${what} disalin.`)
}

const latest = computed(() => doc.value?.renders[0] ?? null)
const rendering = computed(() => busy.value === 'render' && job.value?.kind === 'fakta')

async function showInFolder(f: string) {
  await $fetch('/api/open-output', { method: 'POST', body: { file: f } }).catch(err => ed.toast.err(apiError(err)))
}

const screen = ref<HTMLDivElement | null>(null)

// the line between the player and the scene timeline: dragged, the scene frames get taller or shorter
const TL_MIN = 128
const TL_FALLBACK = 168
const tlH = useStoredSize('timeline-fakta', TL_FALLBACK)
const edRoot = ref<HTMLDivElement | null>(null)
const edH = ref(900)
let edRo: ResizeObserver | undefined
const tlMax = computed(() => Math.max(TL_MIN, edH.value - 240))
onMounted(() => {
  edRo = new ResizeObserver(([e]) => {
    if (e) edH.value = e.contentRect.height
  })
  if (edRoot.value) edRo.observe(edRoot.value)
})
onBeforeUnmount(() => edRo?.disconnect())
function fullscreen() {
  const el = screen.value
  if (!el) return
  if (document.fullscreenElement) document.exitFullscreen()
  else el.requestFullscreen().catch(() => ed.toast.info('Layar penuh tidak diizinkan browser di sini.'))
}

const reposted = computed(() => !!state.value && !state.value.moment && state.value.post.source.kind !== 'upload')
</script>

<template>
  <div v-if="doc && state" ref="edRoot" class="cut-ed fakta" :style="{ '--tl-h': `${Math.min(tlH, tlMax)}px` }">
    <div class="cut-top">
    <!-- scenes to add, as a video editor's media panel -->
    <aside class="cut-media scene-kinds" aria-label="Jenis adegan">
      <p class="slug">Tambah adegan setelah adegan {{ sel + 1 }}</p>
      <button
        v-for="k in SCENE_KINDS.filter(x => x.id !== 'tutup')"
        :key="k.id"
        v-tip.right="k.hint"
        type="button"
        class="kind-tile"
        :disabled="doc.scenes.length >= 9"
        @click="addScene(sel, k.id)"
      >
        <b>{{ k.label }}</b>
        <span>{{ k.hint }}</span>
      </button>
      <p class="hint">Paling banyak 9 adegan. Seret blok di timeline bawah untuk mengubah urutan, tarik ujung kanannya untuk mengubah lama tampil.</p>
    </aside>

    <!-- the player -->
    <section class="cut-player">
      <div class="row screen-bar">
        <div class="seg mini" role="tablist" aria-label="Isi layar">
          <button role="tab" :aria-selected="view === 'preview'" :class="{ on: view === 'preview' }" @click="view = 'preview'">Pratinjau</button>
          <button role="tab" :aria-selected="view === 'video'" :class="{ on: view === 'video' }" :disabled="!latest" :title="latest ? '' : 'Belum ada video yang dirender'" @click="view = 'video'">Hasil video</button>
        </div>
        <span class="grow" />
        <a v-if="latest" class="btn sm ghost" :href="fileUrl(latest.file, true)" :title="`Terakhir: ${fmtSec(latest.seconds)} dtk · ${fmtMb(latest.bytes)} · ${timeAgo(latest.createdAt)}`"><UiIcon name="download" :size="14" /> MP4</a>
        <a v-if="latest" class="btn sm ghost icon" :href="fileUrl(latest.script, true)" title="Naskah (.txt)"><UiIcon name="text" :size="14" /></a>
        <button v-if="latest" class="btn sm ghost icon" :title="`Buka folder: output/${latest.file}`" @click="showInFolder(latest.file)"><UiIcon name="folder" :size="14" /></button>
        <button class="btn sm primary" :disabled="!!busy || !state.tools.ffmpeg" :title="state.tools.ffmpeg ? '' : 'ffmpeg belum terpasang: winget install ffmpeg'" @click="ed.startRender('fakta')">
          <UiIcon :name="rendering ? 'refresh' : 'play'" :size="15" :class="{ spin: rendering }" />
          {{ rendering ? (job?.state === 'antri' ? 'Antri…' : `Merender ${Math.round((job?.progress ?? 0) * 100)}%`) : 'Render video' }}
        </button>
      </div>
      <div v-if="rendering && job" class="prog thin"><span :style="{ width: `${Math.round(job.progress * 100)}%` }" /></div>

      <div ref="screen" class="screen-big lighttable">
        <video v-if="view === 'video' && latest" :key="latest.file" :src="fileUrl(latest.file)" controls playsinline preload="metadata" class="final" />
        <div v-else class="still">
          <img :key="`${sel}-${sigs[sel]}`" :src="frame(sel, 720)" :alt="`Pratinjau adegan ${sel + 1}`" class="shot">
          <div v-if="zones" class="zones" aria-hidden="true">
            <span class="z-top" />
            <span class="z-right" />
            <span class="z-bottom">caption TikTok</span>
          </div>
        </div>
      </div>

      <div class="pctl" role="toolbar" aria-label="Adegan">
        <span v-if="current" class="mono tc"><b>Adegan {{ sel + 1 }}</b> / {{ doc.scenes.length }} · {{ kindLabel(current.kind) }} · {{ fmtSec(sceneSeconds(current)) }} dtk{{ current.seconds ? '' : ' (otomatis)' }}</span>
        <span class="grow" />
        <button v-tip="{ text: 'Adegan sebelumnya', keys: '←' }" type="button" class="tb" :disabled="sel <= 0" aria-label="Adegan sebelumnya" @click="sel--"><UiIcon name="step-back" :size="16" /></button>
        <button v-tip="{ text: 'Adegan berikutnya', keys: '→' }" type="button" class="tb" :disabled="sel >= doc.scenes.length - 1" aria-label="Adegan berikutnya" @click="sel++"><UiIcon name="step-fwd" :size="16" /></button>
        <span class="grow" />
        <label v-tip="'Bagian layar yang tertutup tombol dan caption TikTok'" class="switch zt"><input v-model="zones" type="checkbox"> Area TikTok</label>
        <span class="mono ratio">9:16</span>
        <button v-tip="'Layar penuh'" type="button" class="tb" aria-label="Layar penuh" @click="fullscreen"><UiIcon name="expand" :size="16" /></button>
      </div>
    </section>

    <!-- the inspector -->
    <aside class="cut-insp panel">
      <div class="iscroll">
      <div class="insp-bar">
        <span class="grow">Naskah {{ doc.mode === 'ai' ? 'ditulis AI' : 'offline' }}</span>
        <button class="btn sm" :disabled="!!busy" @click="replan('offline')">
          <UiIcon :name="busy === 'offline' ? 'refresh' : 'text'" :size="15" :class="{ spin: busy === 'offline' }" /> Naskah offline
        </button>
        <button
          class="btn sm primary"
          :disabled="!!busy || !state.tools.ai"
          :title="state.tools.ai ? `Tulis naskah, ide produk, dan caption dengan ${state.tools.aiLabel}` : 'AI belum terhubung atau dimatikan (Atur → Penulis AI)'"
          @click="replan('ai')"
        >
          <UiIcon :name="busy === 'ai' ? 'refresh' : 'pen'" :size="15" :class="{ spin: busy === 'ai' }" />
          {{ busy === 'ai' ? 'AI menulis…' : 'Tulis dengan AI' }}
        </button>
      </div>

      <div class="banner" style="margin: 16px 20px 0">
        <UiIcon name="alert" :size="16" />
        <p>
          <b>Tanpa keranjang kuning.</b> TikTok Shop melarang keranjang di konten yang tidak direkam langsung atau yang bersumber dari
          pengguna lain, dan video animasi termasuk di dalamnya. Pakai video ini untuk menambah pengikut. Untuk jualan, buat
          <b>Video keranjang</b> dari rekamanmu sendiri.
        </p>
      </div>
      <div v-if="reposted" class="banner warn" style="margin: 10px 20px 0">
        <UiIcon name="alert" :size="16" />
        <p>
          Foto ini diambil dari {{ sourceLabel(state.post) }}. Konten unggah ulang bisa dibatasi jangkauannya. Lebih aman pakai foto
          sendiri atau foto berlisensi bebas, dan tulis kreditnya di bagian Tampilan.
        </p>
      </div>

      <InspectorSection n="01" title="Naskah">
        <template #aside><span class="slug">{{ doc.scenes.length }} adegan</span></template>
        <p class="hint top-hint">Teks di layar pakai <code>*bintang*</code> untuk stabilo kuning. "Suara" adalah kalimat yang kamu ucapkan saat merekam voice over di TikTok.</p>
        <ol class="scenes">
          <li v-for="(s, i) in doc.scenes" :key="i" class="scene" :class="{ on: i === sel }" @focusin="sel = i" @click="sel = i">
            <div class="row shead">
              <span class="num mono">{{ String(i + 1).padStart(2, '0') }}</span>
              <select v-model="s.kind" class="select kind" :title="kindHint(s.kind)" @change="changed">
                <option v-for="k in SCENE_KINDS" :key="k.id" :value="k.id">{{ k.label }}</option>
              </select>
              <span class="grow" />
              <label class="secs mono" :title="'Durasi adegan; kosong = otomatis'">
                <input :value="s.seconds || ''" :placeholder="fmtSec(sceneSeconds({ ...s, seconds: 0 }))" inputmode="decimal" class="field" @change="setSeconds(s, ($event.target as HTMLInputElement).value)"> dtk
              </label>
              <button class="btn icon sm ghost" :disabled="i === 0" title="Naik" @click.stop="move(i, -1)"><UiIcon name="chevron" :size="14" class="up" /></button>
              <button class="btn icon sm ghost" :disabled="i === doc.scenes.length - 1" title="Turun" @click.stop="move(i, 1)"><UiIcon name="chevron" :size="14" /></button>
              <button class="btn icon sm ghost" :disabled="doc.scenes.length <= 2" title="Hapus adegan" @click.stop="removeScene(i)"><UiIcon name="x" :size="14" /></button>
            </div>
            <input
              v-if="s.kind === 'angka' || s.kind === 'tanggal'"
              v-model="s.big"
              class="field big"
              maxlength="24"
              :placeholder="s.kind === 'angka' ? 'Angka besar, misalnya 48 tahun' : 'Tanggal, misalnya 13–14 DES'"
              @input="changed"
            >
            <textarea
              v-model="s.text"
              class="area"
              :rows="s.kind === 'daftar' ? 4 : 2"
              maxlength="180"
              :placeholder="s.kind === 'daftar' ? 'Satu poin per baris (maksimal 6)' : ''"
              :aria-label="`Teks layar adegan ${i + 1}`"
              @input="changed"
            />
            <div class="vo">
              <UiIcon name="mic" :size="14" />
              <textarea v-model="s.vo" class="area" rows="2" maxlength="400" placeholder="Kalimat yang kamu ucapkan (boleh kosong)" :aria-label="`Suara adegan ${i + 1}`" @input="changed" />
            </div>
          </li>
        </ol>
        <button class="btn sm ghost add" :disabled="doc.scenes.length >= 9" @click="addScene(sel)"><UiIcon name="plus" :size="15" /> Tambah adegan setelah no. {{ sel + 1 }}</button>
        <p class="hint">Kalau pakai suara AI (text-to-speech), nyalakan label konten AI di TikTok.</p>
      </InspectorSection>

      <InspectorSection n="02" title="Tampilan">
        <label class="label">Warna kertas</label>
        <div class="seg pal">
          <button v-for="p in PALETTES" :key="p.id" :class="{ on: doc.style.palette === p.id }" @click="doc.style.palette = p.id; changed()">
            <span class="sw"><i v-for="c in p.swatch" :key="c" :style="{ background: c }" /></span> {{ p.label }}
          </button>
        </div>
        <label class="label">Cetakan foto</label>
        <div class="seg">
          <button :class="{ on: doc.style.photo === 'warna' }" @click="doc.style.photo = 'warna'; changed()">Foto berwarna</button>
          <button :class="{ on: doc.style.photo === 'cetak' }" @click="doc.style.photo = 'cetak'; changed()">Cetak koran (halftone)</button>
        </div>
        <div class="two">
          <div>
            <label class="label" for="vtag">Stempel judul</label>
            <input id="vtag" v-model="doc.tag" class="field" maxlength="18" @input="changed">
          </div>
          <div>
            <label class="label" for="vhandle">Akun di akhir video</label>
            <input id="vhandle" v-model="doc.style.handle" class="field" maxlength="40" placeholder="@akunmu" @input="changed">
          </div>
        </div>
        <template v-if="!state.moment">
          <label class="label" for="vcredit">Kredit foto (tampil kecil di adegan pertama)</label>
          <input id="vcredit" v-model="doc.style.credit" class="field" maxlength="80" placeholder="Foto: nama pemilik foto" @input="changed">
          <p class="hint">Area foto mengikuti crop di <NuxtLink :to="`/post/${state.post.id}`">editor post</NuxtLink>. Kalau masih ada teks atau panel dari sumber, rapikan di sana.</p>
        </template>
        <p v-else class="hint">Gambar langit malamnya digambar studio sendiri, jadi tidak perlu kredit foto.</p>
        <label class="switch"><input v-model="doc.style.sfx" type="checkbox" @change="changed"> Suara kertas di setiap potongan (pelan; musik tambahkan di TikTok)</label>
      </InspectorSection>

      <InspectorSection n="03" title="Caption TikTok">
        <template #aside>
          <button class="btn sm" @click.stop="copy(fullCaption, 'Caption')"><UiIcon name="copy" :size="14" /> Salin</button>
        </template>
        <textarea v-model="doc.caption" class="area" rows="3" maxlength="2200" aria-label="Caption TikTok" @input="changed" />
        <label class="label" for="vtags">Hashtag (dipakai juga di video keranjang)</label>
        <input id="vtags" v-model.lazy="tagsText" class="field" placeholder="#faktaunik #neotivee">
        <pre class="full">{{ fullCaption }}</pre>
      </InspectorSection>
      </div>
    </aside>
    </div>

    <SplitBar v-model="tlH" :min="TL_MIN" :max="tlMax" :fallback="TL_FALLBACK" label="Tinggi timeline adegan" />

    <!-- tools and the scene timeline, across the whole width -->
    <section class="cut-bottom">
      <div class="ttools" role="toolbar" aria-label="Alat adegan">
        <button v-tip="'Adegan fakta baru setelah yang dipilih'" type="button" class="tb" :disabled="doc.scenes.length >= 9" @click="addScene(sel)"><UiIcon name="plus" :size="16" /> Adegan</button>
        <button v-tip="'Hapus adegan yang dipilih (paling sedikit 2)'" type="button" class="tb" :disabled="doc.scenes.length <= 2" @click="removeScene(sel)"><UiIcon name="trash" :size="16" /> Hapus</button>
        <span class="sep" />
        <button v-tip="'Pindah ke kiri'" type="button" class="tb" :disabled="sel <= 0" aria-label="Pindah ke kiri" @click="move(sel, -1)"><UiIcon name="back" :size="16" /></button>
        <button v-tip="'Pindah ke kanan'" type="button" class="tb" :disabled="sel >= doc.scenes.length - 1" aria-label="Pindah ke kanan" @click="move(sel, 1)"><UiIcon name="arrow" :size="16" /></button>
        <span class="grow" />
        <span class="mono dur-mini">{{ tl ? fmtSec(tl.seconds) : '–' }} dtk · {{ doc.scenes.length }} adegan · 24 fps{{ doc.style.sfx ? ' · suara kertas' : '' }}</span>
      </div>
      <SceneTimeline v-model:sel="sel" :scenes="doc.scenes" :seconds="sceneSecs" :frame="frame" :label="s => kindLabel(s.kind)" @seconds="onSceneSeconds" @move="onSceneMove" />
    </section>
  </div>
</template>
