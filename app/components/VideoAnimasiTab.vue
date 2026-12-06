<script setup lang="ts">
// The third kind of video of a post: an animation made by the secret-animation pipeline (in WSL). The creator
// checks what it tells and picks its look; the studio puts the request in the production queue Ruang Produksi uses
// (hasil-render/_antrian), the Claude Code chat watching that queue makes it, and its steps and files show up here
// as they land in hasil-render/<ID>/. Never with the yellow cart: it is animated, not filmed by the creator.
import { ANIM_ASPECTS, ANIM_SECONDS, ANIM_STYLES, ANIM_VOICES, defaultAnimOptions, defaultBrief, normalizeAnimOptions } from '~~/shared/animasi'
import type { AnimFile, AnimOptions, AnimStage, AnimView } from '~~/shared/animasi'

const { state, doc } = useVideoEditor()
const { brand } = useBrand()
const toast = useToasts()
const postId = computed(() => state.value?.post.id ?? '')
const { list, refresh, send, cancel, openFolder } = useAnimations(postId)

const STAGE_TEXT: Record<AnimStage, string> = {
  antre: 'Menunggu Claude Code',
  dikerjakan: 'Sedang dibuat',
  siap: 'Siap unggah',
  gagal: 'Ada langkah gagal',
  hilang: 'Tidak ada di antrean',
}

// ---------------------------------------------------------------- the brief, kept in this browser until it is sent
const form = reactive<AnimOptions>(defaultAnimOptions())
const autoBrief = computed(() => (state.value ? defaultBrief(state.value.post, doc.value) : ''))
const draftKey = () => `anim-draft:${postId.value}`
let restoring = true

onMounted(() => {
  let saved: Partial<AnimOptions> | null = null
  try {
    saved = JSON.parse(localStorage.getItem(draftKey()) ?? 'null')
  } catch {
    saved = null
  }
  Object.assign(form, normalizeAnimOptions(saved))
  if (!form.brief) form.brief = autoBrief.value
  restoring = false
})
let saveTimer: ReturnType<typeof setTimeout> | undefined
watch(form, () => {
  if (restoring) return
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => localStorage.setItem(draftKey(), JSON.stringify(form)), 400)
})

const sending = ref(false)
const hasilOk = computed(() => list.value?.hasil.ok !== false)
const canSend = computed(() => !!form.brief.trim() && hasilOk.value && !sending.value)
const briefLines = computed(() => form.brief.split('\n').filter(l => l.trim()).length)

async function submit() {
  if (!canSend.value) return
  sending.value = true
  try {
    const v = await send({ ...form })
    selId.value = v.id
    toast.ok(`${v.id} masuk antrean produksi. Claude Code yang memantau antrean akan membuatnya.`)
  } catch (err) {
    toast.err(apiError(err))
  } finally {
    sending.value = false
  }
}

// ---------------------------------------------------------------- this post's animations
const items = computed(() => list.value?.items ?? [])
const selId = ref('')
const sel = computed<AnimView | null>(() => items.value.find(a => a.id === selId.value) ?? items.value[0] ?? null)
const pending = computed(() => items.value.some(a => a.stage === 'antre' || a.stage === 'dikerjakan'))

// read again while one waits or is being made (the pipeline writes its steps as it goes), slowly otherwise
let timer: ReturnType<typeof setTimeout> | undefined
function schedule() {
  clearTimeout(timer)
  timer = setTimeout(async () => {
    if (document.visibilityState === 'visible') await refresh().catch(() => undefined)
    schedule()
  }, pending.value ? 4000 : 30000)
}
onMounted(async () => {
  await refresh().catch(err => toast.err(apiError(err)))
  schedule()
})
// a request just sent (or taken by the chat): the quick pace starts now, not after the slow wait already set
watch(pending, (p) => {
  if (p) schedule()
})
onBeforeUnmount(() => {
  clearTimeout(timer)
  clearTimeout(saveTimer)
})

const videos = computed(() => sel.value?.files.filter(f => f.role === 'vo' || f.role === 'tanpa' || f.role === 'video') ?? [])
const which = ref<AnimFile['role']>('vo')
const shown = computed(() => videos.value.find(f => f.role === which.value) ?? videos.value[0] ?? null)
const cover = computed(() => sel.value?.files.find(f => f.role === 'cover') ?? null)
const fileUrl = (a: AnimView, name: string, dl = false) => `/api/animasi/${a.id}/file/${encodeURIComponent(name)}${dl ? '?dl=1' : ''}`
const fmtMb = (b: number) => (b >= 1e6 ? `${(b / 1e6).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`)
const fmtSec = (s: number | null) => (s == null ? '' : s < 60 ? `${Math.round(s)} dtk` : `${Math.floor(s / 60)} mnt ${Math.round(s % 60)} dtk`)
const currentLabel = computed(() => sel.value?.steps.find(s => s.key === sel.value?.current)?.label ?? '')
const failedStep = computed(() => sel.value?.steps.find(s => s.state === 'failed') ?? null)
const ruangLink = computed(() => (list.value?.ruang.up && sel.value ? `${list.value.ruang.url}/video/${sel.value.id}` : ''))
const choices = (a: AnimView) => {
  const o = a.options
  return [
    ANIM_STYLES.find(s => s.id === o.style)?.label,
    o.aspect,
    `${o.seconds} dtk`,
    ANIM_VOICES.find(v => v.id === o.voice)?.label,
    o.lang === 'en' ? 'English' : 'Indonesia',
    o.subtitles ? 'subtitle di gambar' : 'tanpa subtitle',
  ].filter(Boolean).join(' · ')
}

async function copyPrompt(a: AnimView) {
  if (await copyText(a.prompt)) toast.ok('Prompt tersalin. Tempel di chat Claude Code kalau belum ada yang memantau antrean.')
  else toast.err('Browser menolak menyalin.')
}
async function copyCaption(a: AnimView) {
  if (a.caption && (await copyText(a.caption))) toast.ok('Caption tersalin.')
}
async function takeBack(a: AnimView) {
  if (!window.confirm(a.stage === 'antre' ? `Batalkan ${a.id}? Permintaannya keluar dari antrean.` : `Hapus ${a.id} dari daftar ini?`)) return
  try {
    await cancel(a.id)
    toast.ok(a.stage === 'antre' ? `${a.id} dibatalkan.` : `${a.id} dihapus dari daftar.`)
  } catch (err) {
    toast.err(apiError(err))
  }
}
async function showFolder(a: AnimView) {
  try {
    await openFolder(a.id)
  } catch (err) {
    toast.err(apiError(err))
  }
}
</script>

<template>
  <!-- the wrapper is the container its columns follow: the side navigation can be open or closed -->
  <div v-if="state && doc" class="anim-wrap">
    <div class="anim-ed">
      <!-- the brief: what the video tells and how it looks -->
      <section class="anim-brief" aria-label="Brief video animasi">
        <div class="ab-head">
          <p class="slug">Brief untuk secret-animation</p>
          <p class="hint">Animasi buatan sendiri dari fakta post ini. Dikerjakan Claude Code lewat antrean Ruang Produksi, tanpa keranjang kuning.</p>
        </div>

        <div class="fld">
          <div class="label-row">
            <label class="label" for="anim-brief">Isi yang diceritakan</label>
            <button v-tip="'Isi ulang dari judul dan adegan video fakta'" type="button" class="btn sm ghost" :disabled="form.brief === autoBrief" @click="form.brief = autoBrief">
              <UiIcon name="refresh" :size="14" /> Ambil dari post
            </button>
          </div>
          <textarea id="anim-brief" v-model="form.brief" class="area brief" rows="9" spellcheck="false" />
          <p class="hint">Satu fakta per baris ({{ briefLines }} baris). Cek angka dan nama: hanya yang tertulis di sini yang boleh masuk video.</p>
        </div>

        <div class="fld">
          <p class="label">Gaya</p>
          <div class="styles" role="radiogroup" aria-label="Gaya">
            <button v-for="s in ANIM_STYLES" :key="s.id" type="button" role="radio" :aria-checked="form.style === s.id" :class="{ on: form.style === s.id }" @click="form.style = s.id">
              <b>{{ s.label }}</b>
              <span>{{ s.hint }}</span>
            </button>
          </div>
        </div>

        <div class="fld two">
          <div>
            <p class="label">Rasio</p>
            <div class="seg" role="radiogroup" aria-label="Rasio">
              <button v-for="a in ANIM_ASPECTS" :key="a.id" v-tip="`${a.size} · ${a.hint}`" type="button" role="radio" :aria-checked="form.aspect === a.id" :class="{ on: form.aspect === a.id }" @click="form.aspect = a.id">{{ a.label }}</button>
            </div>
          </div>
          <div>
            <p class="label">Durasi</p>
            <div class="seg" role="radiogroup" aria-label="Durasi">
              <button v-for="s in ANIM_SECONDS" :key="s" type="button" role="radio" :aria-checked="form.seconds === s" :class="{ on: form.seconds === s }" @click="form.seconds = s">{{ s }} dtk</button>
            </div>
          </div>
        </div>

        <div class="fld">
          <p class="label">Suara</p>
          <div class="seg" role="radiogroup" aria-label="Suara">
            <button v-for="v in ANIM_VOICES" :key="v.id" v-tip="v.hint" type="button" role="radio" :aria-checked="form.voice === v.id" :class="{ on: form.voice === v.id }" @click="form.voice = v.id">{{ v.label }}</button>
          </div>
        </div>

        <div class="fld two">
          <div>
            <p class="label">Bahasa narasi</p>
            <div class="seg" role="radiogroup" aria-label="Bahasa narasi">
              <button type="button" role="radio" :aria-checked="form.lang === 'id'" :class="{ on: form.lang === 'id' }" @click="form.lang = 'id'">Indonesia</button>
              <button type="button" role="radio" :aria-checked="form.lang === 'en'" :class="{ on: form.lang === 'en' }" @click="form.lang = 'en'">English</button>
            </div>
          </div>
          <div>
            <p class="label">Warna</p>
            <div class="seg" role="radiogroup" aria-label="Warna">
              <button type="button" role="radio" :aria-checked="form.palette === 'brand'" :class="{ on: form.palette === 'brand' }" @click="form.palette = 'brand'">
                <span class="sw"><i v-for="c in (brand?.palette ?? []).slice(0, 5)" :key="c" :style="{ background: c }" /></span>
                {{ brand?.pageName || 'Brand' }}
              </button>
              <button type="button" role="radio" :aria-checked="form.palette === 'bebas'" :class="{ on: form.palette === 'bebas' }" @click="form.palette = 'bebas'">Bebas</button>
            </div>
          </div>
        </div>

        <label class="switch"><input v-model="form.subtitles" type="checkbox"> Subtitle di gambar</label>
        <p class="hint sub-hint">File .srt selalu ikut, jadi tanpa subtitle di gambar pun teksnya bisa diunggah sebagai CC.</p>

        <div class="fld">
          <label class="label" for="anim-note">Catatan untuk pembuat (opsional)</label>
          <textarea id="anim-note" v-model="form.note" class="area" rows="3" placeholder="Misalnya: tonjolkan tingginya, bandingkan dengan Monas" />
        </div>

        <div class="send">
          <button class="btn primary lg block" :disabled="!canSend" @click="submit">
            <UiIcon :name="sending ? 'refresh' : 'send'" :size="18" :class="{ spin: sending }" /> Kirim ke produksi
          </button>
          <p v-if="!hasilOk" class="hint bad">Folder hasil-render tidak ditemukan: <code>{{ list?.hasil.dir }}</code>. Atur NUXT_HASIL_DIR.</p>
          <p v-else class="hint">Masuk antrean yang sama dengan tombol Produksi di Ruang Produksi, dengan ID seri penjelas (E02, E03, …).</p>
        </div>
      </section>

      <!-- the stage: the finished video, or where its production is -->
      <section class="anim-stage" aria-label="Video animasi">
        <template v-if="!sel">
          <div class="how">
            <p class="slug">Cara kerjanya</p>
            <ol>
              <li><b>Cek isi dan pilih gaya</b> di kiri, lalu <b>Kirim ke produksi</b>. Permintaannya masuk <code>hasil-render/_antrian/</code>.</li>
              <li><b>Claude Code di VS Code</b> yang memantau antrean mengambilnya dan membuat videonya dengan secret-animation: naskah, suara, gambar, render. Belum ada yang memantau? Ketik ke Claude Code: “pantau antrean produksi”.</li>
              <li><b>Videonya muncul di sini</b> dan di <code>hasil-render/E0x/</code>, dengan sampul, caption, dan SRT. Langkahnya juga terlihat di Ruang Produksi.</li>
            </ol>
            <p class="hint">Video animasi untuk menjangkau penonton baru. Keranjang kuning tetap di video keranjang yang kamu rekam sendiri.</p>
          </div>
        </template>
        <template v-else>
          <div class="stage-bar">
            <b class="mono">{{ sel.id }}</b>
            <span class="st-title" :title="sel.title">{{ sel.title }}</span>
            <span class="stage-pill" :class="sel.stage"><i />{{ STAGE_TEXT[sel.stage] }}</span>
            <span class="grow" />
            <div v-if="videos.length > 1" class="seg mini" role="tablist" aria-label="Versi">
              <button v-for="v in videos" :key="v.name" role="tab" :aria-selected="shown?.name === v.name" :class="{ on: shown?.name === v.name }" @click="which = v.role">{{ v.role === 'vo' ? 'Dengan VO' : v.role === 'tanpa' ? 'Tanpa VO' : 'Video' }}</button>
            </div>
          </div>

          <div class="anim-screen">
            <video v-if="shown" :key="`${sel.id}/${shown.name}`" :src="fileUrl(sel, shown.name)" :poster="cover ? fileUrl(sel, cover.name) : undefined" controls playsinline preload="metadata" />
            <div v-else class="wait">
              <UiIcon :name="sel.stage === 'gagal' || sel.stage === 'hilang' ? 'alert' : sel.stage === 'antre' ? 'clock' : 'refresh'" :size="28" :stroke="1.4" :class="{ spin: sel.stage === 'dikerjakan' }" />
              <p class="big">{{ sel.stage === 'dikerjakan' && currentLabel ? `${currentLabel}…` : STAGE_TEXT[sel.stage] }}</p>
              <p v-if="sel.stage === 'antre'" class="hint">Permintaannya ada di antrean (<code>_antrian/{{ sel.id }}.json</code>). Claude Code yang memantau antrean akan mengambilnya. Belum ada yang memantau? Ketik ke Claude Code di VS Code: “pantau antrean produksi”, atau salin prompt lalu tempel di chat.</p>
              <p v-else-if="sel.stage === 'dikerjakan'" class="hint">Claude Code sedang membuatnya. Langkah dan waktunya diperbarui sendiri.</p>
              <p v-else-if="sel.stage === 'gagal'" class="hint">Langkah {{ failedStep?.label ?? '' }} gagal{{ failedStep?.result ? `: ${failedStep.result}` : '' }}. Lihat lognya di Ruang Produksi, atau tanya chat yang mengerjakannya.</p>
              <p v-else-if="sel.stage === 'hilang'" class="hint">Permintaan ini tidak ada lagi di antrean dan belum ada hasilnya, mungkin dibatalkan dari Ruang Produksi. Hapus dari daftar, atau kirim lagi.</p>
              <div v-if="sel.progress && sel.progress.total" class="bar" :title="sel.progress.label"><i :style="{ width: `${Math.min(100, (100 * (sel.progress.done ?? 0)) / sel.progress.total)}%` }" /></div>
            </div>
          </div>

          <ol class="steps" aria-label="Langkah produksi">
            <li v-for="s in sel.steps" :key="s.key" :class="s.state" :title="s.result ?? ''">
              <UiIcon v-if="s.state === 'done'" name="check" :size="14" />
              <UiIcon v-else-if="s.state === 'failed'" name="x" :size="14" />
              <UiIcon v-else-if="s.state === 'fix'" name="alert" :size="14" />
              <i v-else class="pip" />
              <span>{{ s.label }}</span>
              <small v-if="s.seconds" class="mono">{{ fmtSec(s.seconds) }}</small>
            </li>
          </ol>
        </template>
      </section>

      <!-- this post's animations; the chosen one's actions, caption and files -->
      <aside class="anim-side" aria-label="Video animasi post ini">
        <p class="slug">Video animasi post ini</p>
        <p v-if="!items.length" class="hint">Belum ada. Yang dikirim dari kiri muncul di sini.</p>
        <div v-else class="anim-list">
          <button v-for="a in items" :key="a.id" type="button" :class="{ on: sel?.id === a.id }" :aria-pressed="sel?.id === a.id" @click="selId = a.id">
            <b class="mono">{{ a.id }}</b>
            <span class="t">{{ a.title }}</span>
            <span class="stage-pill" :class="a.stage"><i />{{ STAGE_TEXT[a.stage] }}</span>
            <small class="mono muted">{{ timeAgo(a.createdAt) }}</small>
          </button>
        </div>

        <template v-if="sel">
          <p class="slug slug-rule sec">{{ sel.id }}</p>
          <p class="hint">{{ choices(sel) }}</p>
          <div class="acts">
            <button class="btn sm" @click="copyPrompt(sel)"><UiIcon name="copy" :size="14" /> Salin prompt</button>
            <button class="btn sm" @click="showFolder(sel)"><UiIcon name="folder" :size="14" /> Buka folder</button>
            <a v-if="ruangLink" class="btn sm" :href="ruangLink" target="_blank" rel="noopener"><UiIcon name="external" :size="14" /> Ruang Produksi</a>
            <button v-if="sel.stage === 'antre'" class="btn sm danger" @click="takeBack(sel)"><UiIcon name="x" :size="14" /> Batalkan</button>
            <button v-if="sel.stage === 'hilang'" class="btn sm danger" @click="takeBack(sel)"><UiIcon name="trash" :size="14" /> Hapus dari daftar</button>
          </div>
          <p v-if="!list?.ruang.up" class="hint">Ruang Produksi belum jalan. Jalankan <code>npm run dev</code> di <code>transform-ui</code> untuk melihat langkahnya di sana{{ list?.ruang.url ? ` (${list.ruang.url})` : '' }}.</p>

          <template v-if="sel.caption">
            <div class="label-row">
              <p class="label">Caption</p>
              <button class="btn sm ghost" @click="copyCaption(sel)"><UiIcon name="copy" :size="14" /> Salin</button>
            </div>
            <pre class="caption">{{ sel.caption }}</pre>
          </template>

          <template v-if="sel.files.length">
            <p class="label files-label">File</p>
            <ul class="files">
              <li v-for="f in sel.files" :key="f.name">
                <a :href="fileUrl(sel, f.name, true)" :title="`Unduh ${f.name}`"><UiIcon name="download" :size="14" /> <span>{{ f.name }}</span></a>
                <small class="mono muted">{{ fmtMb(f.size) }}</small>
              </li>
            </ul>
            <p class="hint">Tanpa keranjang kuning: unggah sebagai video biasa.</p>
          </template>
        </template>
      </aside>
    </div>
  </div>
</template>

<style scoped>
.anim-wrap {
  flex: 1;
  min-height: 0;
  display: flex;
  container: anim / inline-size;
}
.anim-ed {
  flex: 1;
  min-width: 0;
  display: grid;
  grid-template-columns: minmax(340px, 440px) minmax(0, 1fr) 380px;
  grid-template-rows: minmax(0, 1fr);
  grid-template-areas: 'brief stage side';
}
.anim-brief,
.anim-side {
  min-height: 0;
  overflow-y: auto;
  padding: 20px 24px 28px;
}
.anim-brief {
  grid-area: brief;
  border-right: 1px solid var(--line);
  display: flex;
  flex-direction: column;
  gap: 20px;
}
.anim-side {
  grid-area: side;
  border-left: 1px solid var(--line);
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.ab-head .slug {
  margin: 0 0 4px;
}
.ab-head .hint {
  margin: 0;
}
.fld .label {
  margin-bottom: 8px;
}
.fld .hint {
  margin: 8px 0 0;
}
.fld.two {
  display: flex;
  flex-wrap: wrap;
  gap: 16px 24px;
}
.label-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.label-row .label {
  margin: 0;
}
.fld .label-row {
  margin-bottom: 8px;
}
.area.brief {
  min-height: 188px;
  font-size: 13px;
  line-height: 1.6;
}
.styles {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}
.styles button {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
  padding: 12px;
  text-align: left;
  background: var(--bg-deep);
  border: 1px solid var(--line-2);
  border-radius: 4px;
  color: var(--paper-2);
  cursor: pointer;
  transition: border-color 0.12s var(--ease), background-color 0.12s var(--ease);
}
.styles button:hover {
  background: var(--raise);
}
.styles button b {
  font-weight: 500;
  font-size: 14px;
  color: var(--paper);
}
.styles button span {
  font-size: 12px;
  line-height: 1.4;
}
.styles button.on {
  border-color: var(--hl);
  background: var(--panel-2);
}
.seg .sw {
  display: inline-flex;
  margin-right: 6px;
  vertical-align: -1px;
}
.seg .sw i {
  width: 8px;
  height: 12px;
  display: inline-block;
}
.sub-hint {
  margin: -12px 0 0;
}
.send .hint {
  margin: 8px 0 0;
}
.hint.bad {
  color: var(--red);
}
code {
  font: 400 12px/1 var(--mono);
  color: var(--paper-2);
}

/* the stage */
.anim-stage {
  grid-area: stage;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  background: var(--bg-deep);
}
.how {
  margin: auto;
  max-width: 560px;
  padding: 32px;
}
.how .slug {
  margin: 0 0 12px;
}
.how ol {
  margin: 0 0 16px;
  padding-left: 20px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  color: var(--paper-2);
  line-height: 1.55;
}
.how b {
  color: var(--paper);
  font-weight: 500;
}
.stage-bar {
  flex: none;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
  min-width: 0;
  padding: 10px 20px;
  border-bottom: 1px solid var(--line);
  background: var(--bg);
}
.st-title {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--paper-2);
}
.grow {
  flex: 1;
}
.seg.mini > button {
  height: 28px;
  font-size: 12px;
}
.stage-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex: none;
  font: 400 11px/1 var(--mono);
  padding: 4px 8px;
  border: 1px solid var(--line-2);
  border-radius: 3px;
  color: var(--paper-2);
  white-space: nowrap;
}
.stage-pill i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--muted);
}
.stage-pill.dikerjakan i {
  background: var(--paper);
  animation: blink 1s steps(2) infinite;
}
.stage-pill.siap {
  color: var(--green);
  border-color: #2e6b47;
}
.stage-pill.siap i {
  background: var(--green);
}
.stage-pill.gagal,
.stage-pill.hilang {
  color: var(--red);
  border-color: #6b2e25;
}
.stage-pill.gagal i,
.stage-pill.hilang i {
  background: var(--red);
}
/* a size container: the video fits inside it whatever its shape (9:16, 1:1, 4:5) and however the columns fall */
.anim-screen {
  flex: 1;
  min-height: 0;
  display: grid;
  place-items: center;
  padding: 20px;
  container-type: size;
}
.anim-screen video {
  display: block;
  max-width: 100cqw;
  max-height: 100cqh;
  background: #000;
  border-radius: 4px;
}
.wait {
  max-width: 460px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  text-align: center;
  color: var(--paper-2);
}
.wait .big {
  margin: 0;
  font: 500 20px/1.3 var(--ui);
  color: var(--paper);
}
.wait .hint {
  margin: 0;
}
.bar {
  width: 280px;
  height: 4px;
  background: var(--line-2);
  border-radius: 2px;
  overflow: hidden;
}
.bar i {
  display: block;
  height: 100%;
  background: var(--paper);
  transition: width 0.4s var(--ease);
}
.steps {
  flex: none;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 0;
  padding: 12px 20px 16px;
  list-style: none;
  border-top: 1px solid var(--line);
  background: var(--bg);
}
.steps li {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  border: 1px solid var(--line);
  border-radius: 3px;
  font-size: 12px;
  color: var(--muted);
}
.steps li .pip {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  border: 1px solid var(--line-2);
}
.steps li.running {
  color: var(--paper);
  border-color: var(--paper-2);
}
.steps li.running .pip {
  background: var(--paper);
  border-color: var(--paper);
  animation: blink 1s steps(2) infinite;
}
.steps li.done {
  color: var(--paper-2);
}
.steps li.done svg {
  color: var(--green);
}
.steps li.fix svg,
.steps li.failed {
  color: var(--red);
}
.steps li small {
  color: var(--muted);
  font-size: 11px;
}

/* the side */
.anim-side > .slug {
  margin: 0;
}
.anim-side .hint {
  margin: 0;
}
.anim-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.anim-list button {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 4px 10px;
  align-items: center;
  padding: 10px 12px;
  text-align: left;
  background: var(--bg-deep);
  border: 1px solid var(--line);
  border-radius: 4px;
  color: var(--paper-2);
  cursor: pointer;
}
.anim-list button:hover {
  background: var(--raise);
}
.anim-list button.on {
  border-color: var(--hl);
}
.anim-list b {
  color: var(--paper);
  font-weight: 500;
}
.anim-list .t {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.anim-list .stage-pill {
  justify-self: start;
  grid-column: 1 / 2;
}
.anim-list small {
  justify-self: end;
  font-size: 11px;
}
.slug-rule.sec {
  margin: 12px 0 0;
}
.acts {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.caption {
  margin: 0;
  padding: 12px;
  max-height: 240px;
  overflow-y: auto;
  white-space: pre-wrap;
  font: 400 13px/1.55 var(--ui);
  color: var(--paper-2);
  background: var(--bg-deep);
  border: 1px solid var(--line);
  border-radius: 4px;
}
.files-label {
  margin: 4px 0 0;
}
.files {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.files li {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  padding: 4px 0;
  border-bottom: 1px solid var(--line);
}
.files a {
  flex: 1;
  min-width: 0;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: var(--paper-2);
  text-decoration: none;
  font-size: 13px;
}
.files a span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.files a:hover {
  color: var(--paper);
}
.files small {
  flex: none;
  font-size: 11px;
}

/* not room for three columns (a laptop, or the side navigation open): the list and the files go under the player */
@container anim (max-width: 1400px) {
  .anim-ed {
    grid-template-columns: minmax(320px, 400px) minmax(0, 1fr);
    /* the player keeps most of a laptop's height; the list and files scroll under it */
    grid-template-rows: minmax(0, 1.9fr) minmax(200px, 1fr);
    grid-template-areas:
      'brief stage'
      'brief side';
  }
  .anim-side {
    border-left: 0;
    border-top: 1px solid var(--line);
  }
}
</style>
