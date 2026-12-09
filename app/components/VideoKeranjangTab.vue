<script setup lang="ts">
// The cart video: the creator films the real product from a script the studio writes, uploads the footage, and the
// studio lays paper fact cards over it (top or bottom band, so the product stays clear). Their own voice stays.
// Laid out as a video editor on a computer: media at the left, the player in the middle, the properties and the
// plan at the right, the tools and the timeline across the bottom. useCartEditor holds the editing.
import { LIMITS, cartCaption } from '~~/shared/video/plan'
import { shootText } from '~~/shared/video/shoot'
import { timecode } from '~~/shared/video/timeline'
import { SHOOT_FORMATS } from '~~/shared/video/types'
import type { ShootFormat, Shot } from '~~/shared/video/types'

const ed = useVideoEditor()
const { state, doc, busy, job, cartSig, changed } = ed
const { brand } = useBrand()
const c = createCartEditor()
provide(CART_EDITOR, c)
const { t, playing } = c
const keyList = CART_KEYS

const view = ref<'preview' | 'video'>('preview')
const zones = ref(false)
const prompter = ref(false)
const itab = ref<'props' | 'plan'>('props')
const screen = ref<HTMLDivElement | null>(null)

// the line between the player and the timeline: dragged, the timeline gets taller (bigger frames) or shorter
const TL_MIN = 232
const TL_FALLBACK = 280
const tlH = useStoredSize('timeline-keranjang', TL_FALLBACK)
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
const shownT = ref(0) // follows t once it rests: each paused frame costs the server an ffmpeg seek
let tTimer: ReturnType<typeof setTimeout> | undefined
watch(t, (v) => {
  if (playing.value) return
  clearTimeout(tTimer)
  tTimer = setTimeout(() => (shownT.value = v), 180)
  view.value = 'preview'
})
watch(playing, (on) => {
  if (on) view.value = 'preview'
  else shownT.value = t.value
})
// choosing something on the timeline shows its properties
watch(c.pick, (p) => {
  if (p) itab.value = 'props'
})

onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey)
  clearTimeout(tTimer)
})
function onKey(e: KeyboardEvent) {
  if (prompter.value) return
  c.onKey(e)
}
watch(() => ed.finished.value.n, () => {
  if (ed.finished.value.kind === 'keranjang') view.value = 'video'
})

const idea = computed(() => (doc.value && doc.value.chosen >= 0 ? doc.value.ideas[doc.value.chosen] : undefined))
const productName = computed(() => doc.value?.product.name.trim() || idea.value?.product || '')
const planned = computed(() => doc.value?.shoot.shots.reduce((a, s) => a + s.seconds, 0) ?? 0)
const frameUrl = computed(() => `/api/video/${ed.id.value}/cart-frame?t=${shownT.value.toFixed(2)}&w=720&v=${cartSig.value}`)
const latest = computed(() => doc.value?.cart.renders[0] ?? null)
const rendering = computed(() => busy.value === 'render' && job.value?.kind === 'keranjang')
const title = computed(() => state.value?.moment?.title ?? (state.value ? plainHeadline(state.value.post) : ''))
const scriptStale = computed(() => !!doc.value?.shoot.product && !!productName.value && doc.value.shoot.product !== productName.value)
const round1 = (n: number) => Math.round(n * 10) / 10

async function copy(text: string, what: string) {
  if (await copyText(text)) ed.toast.ok(`${what} disalin.`)
}
function fullscreen() {
  const el = screen.value
  if (!el) return
  if (document.fullscreenElement) document.exitFullscreen()
  else el.requestFullscreen().catch(() => ed.toast.info('Layar penuh tidak diizinkan browser di sini.'))
}

// ---------- the filming script ----------

const confirm = useConfirmDialog()
async function rewrite(mode: 'ai' | 'offline', format?: ShootFormat) {
  const d = doc.value
  if (!d) return
  if (d.shoot.shots.length && !await confirm(mode === 'ai'
    ? 'Naskah rekam akan ditulis ulang oleh AI. Lanjut?'
    : 'Naskah rekam diganti dengan template baru. Lanjut?')) return
  await ed.writeShoot(mode, format ?? d.shoot.format, d.shoot.question, d.shoot.keyword)
}
function pickFormat(f: ShootFormat) {
  if (doc.value?.shoot.format === f && doc.value.shoot.shots.length) return
  rewrite('offline', f)
}
function moveShot(i: number, by: number) {
  const shots = doc.value?.shoot.shots
  if (!shots) return
  const j = i + by
  if (j < 0 || j >= shots.length) return
  const s = shots.splice(i, 1)[0] as Shot
  shots.splice(j, 0, s)
  changed()
}
function removeShot(i: number) {
  const shots = doc.value?.shoot.shots
  if (!shots || shots.length <= 1) return
  shots.splice(i, 1)
  changed()
}
function addShot(after: number) {
  const shots = doc.value?.shoot.shots
  if (!shots || shots.length >= LIMITS.shots) return
  shots.splice(after + 1, 0, { title: 'Shot baru', seconds: 4, see: 'Apa yang direkam.', say: 'Apa yang kamu ucapkan.', text: '' })
  changed()
}
function setShotSeconds(s: Shot, v: string) {
  const n = Number(v.replace(',', '.'))
  s.seconds = Number.isFinite(n) ? Math.min(30, Math.max(1, round1(n))) : s.seconds
  changed()
}
const scriptText = computed(() => (doc.value ? shootText(doc.value.shoot, title.value) : ''))

// ---------- caption, checks ----------

const tagsText = computed({
  get: () => doc.value?.hashtags.join(' ') ?? '',
  set: (v: string) => {
    if (!doc.value) return
    doc.value.hashtags = v.split(/[\s,]+/).filter(Boolean).map(x => (x.startsWith('#') ? x : `#${x}`))
    changed()
  },
})
const fullCaption = computed(() => (doc.value ? cartCaption(doc.value, brand.value?.emoji ?? true) : ''))

const CHECKS = [
  'Direkam sendiri, bukan animasi, slideshow, atau potongan video orang lain.',
  'Produk fisik terlihat jelas dan sama persis dengan halaman produknya.',
  'Suaramu sendiri yang menjelaskan; wajah sebaiknya terlihat.',
  'Teks dan stiker tidak menutupi produk (cek dengan Area tombol TikTok).',
  'Ada bagian jujur soal batas atau kekurangan produk.',
  'Tidak ada klaim berlebihan, harga, diskon, atau ajakan beli di luar TikTok Shop.',
  'Kalau ada suara atau visual AI, label konten AI (AIGC) dinyalakan.',
  'Musik tambahan dari pustaka musik komersial TikTok.',
]
const checked = ref<boolean[]>(CHECKS.map(() => false))
const allChecked = computed(() => checked.value.every(Boolean))

async function showInFolder(f: string) {
  await $fetch('/api/open-output', { method: 'POST', body: { file: f } }).catch(err => ed.toast.err(apiError(err)))
}
</script>

<template>
  <div v-if="doc && state" ref="edRoot" class="cut-ed" :style="{ '--tl-h': `${Math.min(tlH, tlMax)}px` }">
    <div class="cut-top">
      <!-- media: footage, music, text, subtitles -->
      <CartMedia class="cut-media" />

      <!-- the player -->
      <section class="cut-player">
        <div class="row screen-bar">
          <div class="seg mini" role="tablist" aria-label="Isi layar">
            <button role="tab" :aria-selected="view === 'preview'" :class="{ on: view === 'preview' }" @click="view = 'preview'">Pratinjau</button>
            <button role="tab" :aria-selected="view === 'video'" :class="{ on: view === 'video' }" :disabled="!latest" :title="latest ? '' : 'Belum ada video keranjang yang dirender'" @click="playing = false; view = 'video'">Hasil video</button>
          </div>
          <span class="grow" />
          <a v-if="latest" v-tip="`Terakhir: ${fmtSec(latest.seconds)} dtk · ${fmtMb(latest.bytes)} · ${timeAgo(latest.createdAt)}`" class="btn sm ghost" :href="fileUrl(latest.file, true)"><UiIcon name="download" :size="16" /> MP4</a>
          <button v-if="latest" v-tip="`Buka folder: output/${latest.file}`" class="btn sm ghost icon" aria-label="Buka folder hasil" @click="showInFolder(latest.file)"><UiIcon name="folder" :size="16" /></button>
          <button
            v-tip="!c.segs.value.length ? 'Impor rekamanmu dulu' : state.tools.ffmpeg ? 'MP4 1080×1920 30 fps, persis seperti timeline' : 'ffmpeg belum terpasang: winget install ffmpeg'"
            class="btn sm primary"
            :disabled="!!busy || !state.tools.ffmpeg || !c.segs.value.length"
            @click="playing = false; ed.startRender('keranjang')"
          >
            <UiIcon :name="rendering ? 'refresh' : 'download'" :size="16" :class="{ spin: rendering }" />
            {{ rendering ? (job?.state === 'antri' ? 'Antri…' : `Merender ${Math.round((job?.progress ?? 0) * 100)}%`) : 'Render video' }}
          </button>
        </div>
        <div v-if="rendering && job" class="prog thin"><span :style="{ width: `${Math.round(job.progress * 100)}%` }" /></div>

        <div ref="screen" class="screen-big lighttable">
          <video v-if="view === 'video' && latest" :key="latest.file" :src="fileUrl(latest.file)" controls playsinline preload="metadata" class="final" />
          <CartPlayer
            v-else
            v-model:t="t"
            v-model:playing="playing"
            :video-id="ed.id.value"
            :segs="c.segs.value"
            :cards="doc.cart.cards"
            :captions="c.captions.value"
            :music="doc.cart.music ?? null"
            :total="c.total.value"
            :frame="frameUrl"
            :zones="zones"
            :tracks="c.tracks.value"
          />
        </div>

        <div class="pctl" role="toolbar" aria-label="Pemutar">
          <span class="mono tc"><b>{{ timecode(t) }}</b> / {{ timecode(c.total.value) }}</span>
          <span class="grow" />
          <button v-tip="{ text: 'Mundur 1 frame', keys: '←' }" type="button" class="tb" aria-label="Mundur 1 frame" @click="c.step(-1)"><UiIcon name="step-back" :size="16" /></button>
          <button v-tip="{ text: playing ? 'Jeda' : 'Putar', keys: 'Spasi' }" type="button" class="tb play" :disabled="!c.segs.value.length" :aria-label="playing ? 'Jeda' : 'Putar'" @click="playing = !playing"><UiIcon :name="playing ? 'pause' : 'play'" :size="16" /></button>
          <button v-tip="{ text: 'Maju 1 frame', keys: '→' }" type="button" class="tb" aria-label="Maju 1 frame" @click="c.step(1)"><UiIcon name="step-fwd" :size="16" /></button>
          <span class="grow" />
          <label v-tip="'Bagian layar yang tertutup tombol TikTok, caption, dan link produk'" class="switch zt"><input v-model="zones" type="checkbox"> Area TikTok</label>
          <span class="mono ratio">9:16</span>
          <button v-tip="'Layar penuh'" type="button" class="tb" aria-label="Layar penuh" @click="fullscreen"><UiIcon name="expand" :size="16" /></button>
        </div>
      </section>

      <!-- properties of what is chosen, and the plan -->
      <aside class="cut-insp panel">
        <div class="itabs" role="tablist" aria-label="Panel kanan">
          <button role="tab" :aria-selected="itab === 'props'" :class="{ on: itab === 'props' }" @click="itab = 'props'">Properti</button>
          <button role="tab" :aria-selected="itab === 'plan'" :class="{ on: itab === 'plan' }" @click="itab = 'plan'">Rencana</button>
        </div>
        <div class="iscroll">
          <CartProps v-if="itab === 'props'" />
          <template v-else>
            <div class="banner" style="margin: 16px 20px 0">
              <UiIcon name="cart" :size="16" />
              <p>
                Keranjang kuning hanya untuk video yang <b>kamu rekam sendiri</b>: produk asli di tanganmu, suaramu yang menjelaskan,
                dan sebaiknya wajahmu terlihat. Keranjang butuh minimal 600 pengikut (cek di aplikasi).
              </p>
            </div>
            <div v-if="doc.sensitive" class="banner warn" style="margin: 8px 20px 0">
              <UiIcon name="alert" :size="16" />
              <p>Topiknya sensitif (bencana, perang, atau korban). Lebih pantas tanpa video keranjang.</p>
            </div>

            <InspectorSection n="01" title="Produk">
              <template #aside>
                <span v-if="idea" class="chip ai">{{ productName }}</span>
                <span v-else class="chip">belum dipilih</span>
              </template>
              <p v-if="!doc.ideas.length" class="hint">Belum ada ide produk. Buat ulang naskah video fakta (offline atau AI) untuk mendapat ide produk.</p>
              <div class="ideas" role="radiogroup" aria-label="Pilih produk">
                <button
                  v-for="(it, i) in doc.ideas"
                  :key="i"
                  class="idea"
                  :class="{ on: doc.chosen === i }"
                  role="radio"
                  :aria-checked="doc.chosen === i"
                  :disabled="busy === 'choose'"
                  @click="ed.choose(i)"
                >
                  <span class="radio" />
                  <span class="body">
                    <b>{{ it.product }}</b>
                    <span class="why">{{ it.why }}</span>
                    <span v-if="doc.chosen === i" class="kw">
                      <span class="slug">Cari di TikTok Shop</span>
                      <span v-for="k in it.keywords" :key="k" class="chip" role="button" tabindex="0" title="Salin" @click.stop="copy(k, 'Kata kunci')" @keydown.enter.stop="copy(k, 'Kata kunci')">{{ k }} <UiIcon name="copy" :size="11" /></span>
                    </span>
                    <span v-if="doc.chosen === i && it.audience" class="aud">Pembeli: {{ it.audience }}</span>
                    <span v-if="doc.chosen === i && it.caution" class="caution">Hati-hati: {{ it.caution }}</span>
                  </span>
                </button>
              </div>
              <div v-if="idea" class="prod">
                <label class="label" for="pname">Nama produk persis seperti di keranjang</label>
                <input id="pname" v-model="doc.product.name" class="field" maxlength="60" @input="changed">
                <p class="hint">Pakai sampel atau produk yang kamu punya. Yang direkam harus sama persis dengan yang ada di keranjang.</p>
              </div>
            </InspectorSection>

            <InspectorSection n="02" title="Naskah rekam">
              <template #aside><span class="slug">{{ doc.shoot.shots.length ? `${doc.shoot.shots.length} shot · ±${Math.round(planned)} dtk · ${doc.shoot.mode === 'ai' ? 'AI' : 'offline'}` : 'belum ada' }}</span></template>
              <label class="label">Cara merekam</label>
              <div class="format">
                <button v-for="f in SHOOT_FORMATS" :key="f.id" :class="{ on: doc.shoot.format === f.id && doc.shoot.shots.length }" :disabled="!idea || !!busy" @click="pickFormat(f.id)">
                  <b>{{ f.label }}</b>
                  <span>{{ f.hint }}</span>
                </button>
              </div>
              <label class="label" for="skeyword">Kata kunci pencarian (yang diketik pembeli di TikTok)</label>
              <input id="skeyword" v-model="doc.shoot.keyword" class="field" maxlength="60" placeholder="misalnya: mainan kucing interaktif" @input="changed">
              <p class="hint">Diucapkan di kalimat pertama, muncul di kartu pertama, dan membuka caption, karena hampir semua penontonmu datang dari pencarian. Tekan <b>Buat ulang</b> setelah mengubahnya.</p>
              <template v-if="doc.shoot.format === 'jawab'">
                <label class="label" for="squestion">Pertanyaan penonton yang dijawab</label>
                <input id="squestion" v-model="doc.shoot.question" class="field" maxlength="200" placeholder="Salin dari komentar, misalnya: bisa lihat cincin Saturnus pakai teropong biasa?" @input="changed">
              </template>
              <p v-if="scriptStale" class="warn-line" style="margin-top: 12px">
                <UiIcon name="alert" :size="14" />
                <span>Naskah ini ditulis untuk "{{ doc.shoot.product }}", produknya sekarang "{{ productName }}".</span>
              </p>
              <div class="row wrap" style="gap: 8px; margin-top: 12px">
                <button class="btn sm" :disabled="!idea || !!busy" @click="rewrite('offline')">
                  <UiIcon :name="busy === 'shoot' ? 'refresh' : 'text'" :size="15" :class="{ spin: busy === 'shoot' }" /> {{ doc.shoot.shots.length ? 'Buat ulang' : 'Buat naskah' }}
                </button>
                <button class="btn sm primary" :disabled="!idea || !!busy || !state.tools.ai" :title="state.tools.ai ? `Tulis dengan ${state.tools.aiLabel}` : 'AI belum terhubung atau dimatikan'" @click="rewrite('ai')">
                  <UiIcon :name="busy === 'shoot-ai' ? 'refresh' : 'pen'" :size="15" :class="{ spin: busy === 'shoot-ai' }" /> {{ busy === 'shoot-ai' ? 'AI menulis…' : 'Tulis dengan AI' }}
                </button>
                <span class="grow" />
                <button class="btn sm ghost" :disabled="!doc.shoot.shots.length" @click="prompter = true"><UiIcon name="eye" :size="15" /> Teleprompter</button>
                <button class="btn sm ghost" :disabled="!doc.shoot.shots.length" @click="copy(scriptText, 'Naskah rekam')"><UiIcon name="copy" :size="15" /> Salin</button>
              </div>
              <p class="hint">Bagian "(isi sendiri: …)" harus kamu isi dengan pengalamanmu sendiri saat merekam. Review yang jujur lebih dipercaya dan aman dari aturan klaim.</p>
              <ol v-if="doc.shoot.shots.length" class="shots">
                <li v-for="(s, i) in doc.shoot.shots" :key="i" class="scene shot-item">
                  <div class="row shead">
                    <span class="num mono">{{ String(i + 1).padStart(2, '0') }}</span>
                    <input v-model="s.title" class="field title-in" maxlength="60" :aria-label="`Judul shot ${i + 1}`" @input="changed">
                    <label class="secs mono" title="Perkiraan durasi">
                      <input :value="s.seconds" inputmode="decimal" class="field" @change="setShotSeconds(s, ($event.target as HTMLInputElement).value)"> dtk
                    </label>
                    <button class="btn icon sm ghost" :disabled="i === 0" title="Naik" @click="moveShot(i, -1)"><UiIcon name="chevron" :size="14" class="up" /></button>
                    <button class="btn icon sm ghost" :disabled="i === doc.shoot.shots.length - 1" title="Turun" @click="moveShot(i, 1)"><UiIcon name="chevron" :size="14" /></button>
                    <button class="btn icon sm ghost" :disabled="doc.shoot.shots.length <= 1" title="Hapus shot" @click="removeShot(i)"><UiIcon name="x" :size="14" /></button>
                  </div>
                  <div class="line">
                    <span class="tag">Rekam</span>
                    <textarea v-model="s.see" class="area see" rows="2" maxlength="240" @input="changed" />
                  </div>
                  <div class="line">
                    <span class="tag">Ucapkan</span>
                    <textarea v-model="s.say" class="area say" rows="2" maxlength="400" @input="changed" />
                  </div>
                  <div class="line">
                    <span class="tag">Teks</span>
                    <input v-model="s.text" class="field" maxlength="120" placeholder="Teks di layar (boleh kosong)" @input="changed">
                  </div>
                </li>
              </ol>
              <button v-if="doc.shoot.shots.length" class="btn sm ghost add" :disabled="doc.shoot.shots.length >= LIMITS.shots" @click="addShot(doc.shoot.shots.length - 1)"><UiIcon name="plus" :size="15" /> Tambah shot</button>
            </InspectorSection>

            <InspectorSection n="03" title="Caption TikTok">
              <template #aside>
                <button class="btn sm" @click.stop="copy(fullCaption, 'Caption')"><UiIcon name="copy" :size="14" /> Salin</button>
              </template>
              <textarea v-model="doc.shoot.caption" class="area" rows="3" maxlength="2200" aria-label="Caption video keranjang" @input="changed" />
              <label class="label" for="ktags">Hashtag (sama dengan video fakta)</label>
              <input id="ktags" v-model.lazy="tagsText" class="field" placeholder="#faktaunik #neotivee">
              <pre class="full">{{ fullCaption }}</pre>
              <p class="hint">Saat posting di TikTok: <b>Tambahkan tautan → Produk</b>, pilih produk yang sama persis dengan di video.</p>
            </InspectorSection>

            <InspectorSection n="04" title="Cek sebelum memasang keranjang">
              <template #aside><span class="slug">{{ checked.filter(Boolean).length }}/{{ CHECKS.length }}</span></template>
              <ul class="checklist">
                <li v-for="(x, i) in CHECKS" :key="i">
                  <label><input v-model="checked[i]" type="checkbox"><span>{{ x }}</span></label>
                </li>
              </ul>
              <p v-if="allChecked" class="hint">Siap diunggah dengan keranjang kuning.</p>
            </InspectorSection>
          </template>
        </div>
      </aside>
    </div>

    <SplitBar v-model="tlH" :min="TL_MIN" :max="tlMax" :fallback="TL_FALLBACK" />

    <!-- tools and the timeline, across the whole width -->
    <section class="cut-bottom">
      <div class="ttools" role="toolbar" aria-label="Alat timeline">
        <div class="seg tool" role="radiogroup" aria-label="Alat">
          <button v-tip="{ text: 'Alat pilih: geser, pangkas', keys: 'A' }" type="button" role="radio" :aria-checked="c.tool.value === 'select'" :class="{ on: c.tool.value === 'select' }" aria-label="Alat pilih" @click="c.tool.value = 'select'"><UiIcon name="cursor" :size="16" /></button>
          <button v-tip="{ text: 'Alat pisau: klik potongan untuk membelah', keys: 'B' }" type="button" role="radio" :aria-checked="c.tool.value === 'blade'" :class="{ on: c.tool.value === 'blade' }" aria-label="Alat pisau" @click="c.tool.value = 'blade'"><UiIcon name="cut" :size="16" /></button>
        </div>
        <span class="sep" />
        <button v-tip="{ text: 'Urungkan', keys: 'Ctrl+Z' }" type="button" class="tb" :disabled="!c.canUndo.value" aria-label="Urungkan" @click="c.undo()"><UiIcon name="undo" :size="16" /></button>
        <button v-tip="{ text: 'Ulangi', keys: 'Ctrl+Shift+Z' }" type="button" class="tb" :disabled="!c.canRedo.value" aria-label="Ulangi" @click="c.redo()"><UiIcon name="redo" :size="16" /></button>
        <span class="sep" />
        <button v-tip="{ text: 'Belah di playhead', keys: 'Ctrl+B' }" type="button" class="tb" :disabled="!c.segs.value.length" aria-label="Belah" @click="c.split()"><UiIcon name="split" :size="16" /></button>
        <button v-tip="{ text: 'Hapus kiri: buang bagian sebelum playhead', keys: 'Q' }" type="button" class="tb" :disabled="!c.segs.value.length" aria-label="Hapus kiri" @click="c.trimHere('left')"><UiIcon name="trim-left" :size="16" /></button>
        <button v-tip="{ text: 'Hapus kanan: buang bagian setelah playhead', keys: 'W' }" type="button" class="tb" :disabled="!c.segs.value.length" aria-label="Hapus kanan" @click="c.trimHere('right')"><UiIcon name="trim-right" :size="16" /></button>
        <button v-tip="{ text: 'Hapus yang dipilih', keys: 'Delete' }" type="button" class="tb" :disabled="!c.pick.value" aria-label="Hapus" @click="c.removePicked()"><UiIcon name="trash" :size="16" /></button>
        <button v-tip="{ text: 'Gandakan yang dipilih', keys: 'Ctrl+D' }" type="button" class="tb" :disabled="!c.pick.value || c.pick.value.kind === 'music'" aria-label="Gandakan" @click="c.duplicate()"><UiIcon name="copy" :size="16" /></button>
        <button v-tip="'Cerminkan potongan yang dipilih'" type="button" class="tb" :class="{ on: !!c.pickedSeg.value?.flip }" :disabled="!c.pickedSeg.value" aria-label="Cerminkan" @click="c.tune({ flip: !c.pickedSeg.value?.flip })"><UiIcon name="flip" :size="16" /></button>
        <button v-tip="{ text: 'Penanda di playhead', keys: 'M' }" type="button" class="tb" :disabled="!c.segs.value.length" aria-label="Penanda" @click="c.mark()"><UiIcon name="flag" :size="16" /></button>
        <template v-if="c.pickedSeg.value">
          <span class="sep" />
          <label v-tip="'Kecepatan potongan'" class="tsel">
            <select :value="c.pickedSeg.value.speed" aria-label="Kecepatan" @change="c.tune({ speed: Number(($event.target as HTMLSelectElement).value) })">
              <option v-for="s in [0.5, 0.75, 1, 1.25, 1.5, 2]" :key="s" :value="s">{{ s }}×</option>
            </select>
          </label>
        </template>
        <span class="grow" />
        <button v-if="doc.cart.edit" v-tip="'Buang editan timeline, ikuti urutan rekaman lagi'" type="button" class="tb ghost" @click="c.resetTimeline()">Atur ulang</button>
        <button v-tip="{ text: c.snap.value ? 'Snap aktif: tepi menempel ke playhead, potongan, kartu, penanda' : 'Snap mati', keys: 'N' }" type="button" class="tb" :class="{ on: c.snap.value }" :aria-pressed="c.snap.value" aria-label="Snap" @click="c.snap.value = !c.snap.value"><UiIcon name="magnet" :size="16" /></button>
        <span class="sep" />
        <button v-tip="{ text: 'Perkecil timeline', keys: 'Ctrl+-' }" type="button" class="tb" aria-label="Perkecil timeline" @click="c.zoom.value = Math.max(0.5, c.zoom.value / 1.5)"><UiIcon name="minus" :size="16" /></button>
        <input v-tip="'Zoom timeline'" class="zrange" type="range" min="-1" max="3.58" step="0.01" :value="Math.log2(c.zoom.value)" aria-label="Zoom timeline" @input="c.zoom.value = 2 ** Number(($event.target as HTMLInputElement).value)">
        <button v-tip="{ text: 'Perbesar timeline', keys: 'Ctrl+=' }" type="button" class="tb" aria-label="Perbesar timeline" @click="c.zoom.value = Math.min(12, c.zoom.value * 1.5)"><UiIcon name="plus" :size="16" /></button>
        <button v-tip="{ text: 'Pintasan keyboard', keys: '?' }" type="button" class="tb" aria-label="Pintasan keyboard" @click="c.showKeys.value = true"><UiIcon name="keyboard" :size="16" /></button>
      </div>
      <CartTimeline />
    </section>

    <VideoTeleprompter v-if="prompter" :shots="doc.shoot.shots" :title="title" :product="productName" @close="prompter = false" />
    <ShortcutSheet v-if="c.showKeys.value" :keys="keyList" @close="c.showKeys.value = false" />
  </div>
</template>
