<script setup lang="ts">
// The third kind of video of a post: an animation made by the secret-animation pipeline (in WSL). The creator picks
// what it is (a fact explainer, or an ad for a product), can upload their own voice-over for the pictures to follow,
// and picks its look; the studio puts the request in the production queue Ruang Produksi uses (hasil-render/_antrian),
// the Claude Code chat watching that queue makes it, and its steps and files show up here as they land in
// hasil-render/<ID>/. Never with the yellow cart: it is animated, not filmed by the creator.
// With `solo` it serves the page of animations without a post (menu Video → Video animasi baru): nothing comes from a
// post, and a new one starts as a general video (no product, no cart) made to the creator's own voice-over.
import { ANIM_ASPECTS, ANIM_KINDS, ANIM_SECONDS, ANIM_STAGE_TEXT as STAGE_TEXT, ANIM_STYLES, ANIM_VOICES, clockText, defaultAnimOptions, defaultBrief, defaultProduct, leftText, logText, normalizeAnimOptions, progressLeft, SOLO_ID, VO_EXTS, VO_MAX_SECONDS } from '~~/shared/animasi'
import type { AnimFile, AnimLogLine, AnimOptions, AnimView } from '~~/shared/animasi'

const props = defineProps<{ solo?: boolean }>()
const ed = props.solo ? null : useVideoEditor()
const post = computed(() => ed?.state.value?.post ?? null)
const doc = computed(() => ed?.doc.value ?? null)
const ready = computed(() => props.solo || (!!post.value && !!doc.value))
const { brand } = useBrand()
const toast = useToasts()
const postId = computed(() => (props.solo ? SOLO_ID : (post.value?.id ?? '')))
const { list, refresh, send, cancel, openFolder, uploadVo, removeVo, transcribeVo, draftVoUrl } = useAnimations(postId)

// ---------------------------------------------------------------- the brief, kept in this browser until it is sent
const form = reactive<AnimOptions>(defaultAnimOptions())
const autoBrief = computed(() => (post.value ? defaultBrief(post.value, doc.value) : ''))
const autoProduct = computed(() => defaultProduct(doc.value))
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
  // a new video without a post: a general one to the creator's own voice (an ad or facts are a click away)
  if (!saved && props.solo) Object.assign(form, { kind: 'umum', voice: 'upload' })
  if (!form.brief) form.brief = autoBrief.value
  if (form.kind === 'iklan' && !form.product.name) form.product = { ...autoProduct.value }
  restoring = false
})
let saveTimer: ReturnType<typeof setTimeout> | undefined
watch(form, () => {
  if (restoring) return
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => localStorage.setItem(draftKey(), JSON.stringify(form)), 400)
})
// an ad starts from the product of the post's cart video, when it has one
watch(() => form.kind, (k) => {
  if (!restoring && k === 'iklan' && !form.product.name) form.product = { ...autoProduct.value }
})
const productAsPost = computed(() => JSON.stringify(form.product) === JSON.stringify(autoProduct.value))

// ---------------------------------------------------------------- the creator's own voice-over
const vo = computed(() => list.value?.vo ?? null)
const own = computed(() => form.voice === 'upload')
const voInput = ref<HTMLInputElement | null>(null)
const uploading = ref<number | null>(null) // 0..1 while a file goes up
const transcribing = ref(false)
const voAccept = `${VO_EXTS.map(e => `.${e}`).join(',')},audio/*`

async function takeVo(file: File | undefined) {
  if (!file || uploading.value !== null) return
  const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
  if (!VO_EXTS.includes(ext)) {
    toast.err('VO harus berupa audio (MP3, M4A, WAV, OGG, FLAC) atau video (MP4, MOV, WEBM).')
    return
  }
  uploading.value = 0
  try {
    const v = await uploadVo(file, (p) => {
      uploading.value = p
    })
    form.transcript = '' // it was what the earlier recording said
    toast.ok(`VO masuk (${clockText(v.seconds)}). Videonya akan mengikuti panjang dan kata-katanya.`)
  } catch (err) {
    toast.err(apiError(err))
  } finally {
    uploading.value = null
    if (voInput.value) voInput.value.value = ''
  }
}
const onVoPicked = (e: Event) => takeVo((e.target as HTMLInputElement).files?.[0])
const onVoDropped = (e: DragEvent) => takeVo(e.dataTransfer?.files?.[0])
const confirm = useConfirmDialog()

async function dropVo() {
  if (!await confirm('Hapus VO ini dari form?', { confirmText: 'Hapus VO', destructive: true })) return
  try {
    await removeVo()
    form.transcript = ''
  } catch (err) {
    toast.err(apiError(err))
  }
}

async function writeTranscript() {
  if (transcribing.value) return
  if (form.transcript.trim() && !await confirm('Ganti kata-kata yang sudah ada dengan tulisan Gemini?')) return
  transcribing.value = true
  try {
    form.transcript = await transcribeVo()
    if (form.transcript) toast.ok('Gemini sudah menuliskannya. Cek dan betulkan kata yang salah.')
    else toast.err('Gemini tidak mendengar ucapan di VO ini.')
  } catch (err) {
    toast.err(apiError(err))
  } finally {
    transcribing.value = false
  }
}

// ---------------------------------------------------------------- sending
const sending = ref(false)
const hasilOk = computed(() => list.value?.hasil.ok !== false)
const missing = computed(() => {
  if (!hasilOk.value) return 'Folder hasil-render tidak ditemukan.'
  if (own.value && !vo.value) return 'Upload VO-mu dulu, atau pilih suara AI.'
  if (form.kind === 'iklan' && !form.product.name.trim()) return 'Tulis dulu nama produknya.'
  if (form.kind === 'fakta' && !form.brief.trim()) return 'Tulis dulu apa yang diceritakan videonya.'
  if (form.kind === 'umum' && !own.value && !form.idea.trim()) return 'Tulis dulu ide ceritanya, atau upload VO-mu.'
  return ''
})
const canSend = computed(() => !missing.value && !sending.value && uploading.value === null)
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
// (a finished one counts too while a step runs again: a change asked for after it was made)
const pending = computed(() => items.value.some(a => a.stage === 'antre' || a.stage === 'dikerjakan' || !!a.current))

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
// the work in progress: the newest frame, how far, how long still, and what the pipeline wrote in its history
const prog = computed(() => sel.value?.progress ?? null)
const progPct = computed(() => (prog.value?.total ? Math.min(100, Math.floor((100 * (prog.value.done ?? 0)) / prog.value.total)) : null))
const progLeft = computed(() => (prog.value ? progressLeft(prog.value) : null))
const shotUrl = computed(() => (sel.value && prog.value?.preview ? `/api/animasi/${sel.value.id}/proses?t=${prog.value.preview}` : ''))
const shotRatio = computed(() => (sel.value?.options.aspect ?? '9:16').replace(':', ' / '))
const nf = new Intl.NumberFormat('id-ID')
const clock = (iso: string) => {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
}
const logLines = computed<AnimLogLine[]>(() => sel.value?.log ?? [])
const failedStep = computed(() => sel.value?.steps.find(s => s.state === 'failed') ?? null)
const ruangLink = computed(() => (list.value?.ruang.up && sel.value ? `${list.value.ruang.url}/video/${sel.value.id}` : ''))
const choices = (a: AnimView) => {
  const o = a.options
  return [
    o.kind === 'iklan' ? `Iklan ${o.product.name}` : o.kind === 'umum' ? 'Umum' : 'Penjelas fakta',
    ANIM_STYLES.find(s => s.id === o.style)?.label,
    o.aspect,
    a.vo ? `VO saya ${clockText(a.vo.seconds)}` : `${o.seconds} dtk`,
    a.vo ? null : ANIM_VOICES.find(v => v.id === o.voice)?.label,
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
  if (!await confirm(a.stage === 'antre' ? `Batalkan ${a.id}? Permintaannya keluar dari antrean.` : `Hapus ${a.id} dari daftar ini?`, { confirmText: a.stage === 'antre' ? 'Batalkan' : 'Hapus', destructive: true })) return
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
  <div v-if="ready" class="anim-wrap">
    <div class="anim-ed">
      <!-- the brief: what the video tells and how it looks -->
      <section class="anim-brief" aria-label="Brief video animasi">
        <div class="ab-head">
          <p class="slug">Brief untuk secret-animation</p>
          <p class="hint">Animasi buatan sendiri, dikerjakan Claude Code lewat antrean Ruang Produksi. Tanpa keranjang kuning.</p>
        </div>

        <div class="fld">
          <p class="label">Jenis video</p>
          <div class="styles" role="radiogroup" aria-label="Jenis video">
            <button v-for="k in ANIM_KINDS" :key="k.id" type="button" role="radio" :aria-checked="form.kind === k.id" :class="{ on: form.kind === k.id }" @click="form.kind = k.id">
              <b>{{ k.label }}</b>
              <span>{{ k.hint }}</span>
            </button>
          </div>
        </div>

        <div class="fld">
          <p class="label">Suara</p>
          <div class="styles voices" role="radiogroup" aria-label="Suara">
            <button v-for="v in ANIM_VOICES" :key="v.id" type="button" role="radio" :aria-checked="form.voice === v.id" :class="{ on: form.voice === v.id }" @click="form.voice = v.id">
              <b>{{ v.label }}</b>
              <span>{{ v.hint }}</span>
            </button>
          </div>
        </div>

        <!-- the creator's own voice-over: the pictures are made to fit it -->
        <div v-if="own" class="fld vo-box">
          <div v-if="uploading !== null" class="vo-up">
            <p class="label">Mengunggah VO… {{ Math.round(uploading * 100) }}%</p>
            <div class="bar wide"><i :style="{ width: `${Math.round(uploading * 100)}%` }" /></div>
          </div>
          <template v-else-if="vo">
            <div class="vo-head">
              <UiIcon name="mic" :size="16" />
              <b class="vo-name" :title="vo.name">{{ vo.name }}</b>
              <small class="mono muted">{{ clockText(vo.seconds) }}</small>
              <span class="grow" />
              <button type="button" class="btn sm ghost" @click="voInput?.click()">Ganti</button>
              <button v-tip="'Hapus VO'" type="button" class="btn sm ghost icon" aria-label="Hapus VO" @click="dropVo"><UiIcon name="trash" :size="14" /></button>
            </div>
            <audio :key="draftVoUrl" class="vo-player" :src="draftVoUrl" controls preload="metadata" />
            <div class="label-row">
              <label class="label" for="anim-transcript">Kata-kata di VO (opsional)</label>
              <button v-if="list?.tools.transcribe" v-tip="'Gemini mendengarkan VO-nya lalu menuliskannya. Suaranya dikirim ke Google.'" type="button" class="btn sm ghost" :disabled="transcribing" @click="writeTranscript">
                <UiIcon :name="transcribing ? 'refresh' : 'text'" :size="14" :class="{ spin: transcribing }" /> Tulis dengan Gemini
              </button>
            </div>
            <textarea id="anim-transcript" v-model="form.transcript" class="area transcript" rows="5" spellcheck="false" placeholder="Tempel naskah VO-mu, atau biarkan kosong: pembuatnya mendengarkan sendiri" />
            <p class="hint">Videonya mengikuti VO ini: panjangnya, kata-katanya, dan jeda napasnya. Gambarnya dibayangkan per kalimat.</p>
          </template>
          <button v-else type="button" class="vo-drop" @click="voInput?.click()" @dragover.prevent @drop.prevent="onVoDropped">
            <UiIcon name="upload" :size="20" />
            <b>Pilih atau seret file VO</b>
            <span>MP3, M4A, WAV, OGG, FLAC, atau video (suaranya saja). Paling panjang {{ VO_MAX_SECONDS / 60 }} menit.</span>
          </button>
          <input ref="voInput" type="file" class="hidden-input" :accept="voAccept" @change="onVoPicked">
          <p v-if="list && !list.tools.ffmpeg" class="hint bad">ffmpeg belum terpasang, jadi VO belum bisa dibaca. Pasang dengan <code>winget install ffmpeg</code>, lalu jalankan ulang studio.</p>
        </div>

        <!-- what the video tells: the post's facts, or the product -->
        <div v-if="form.kind === 'fakta'" class="fld">
          <div class="label-row">
            <label class="label" for="anim-brief">Isi yang diceritakan</label>
            <button v-if="!solo" v-tip="'Isi ulang dari judul dan adegan video fakta'" type="button" class="btn sm ghost" :disabled="form.brief === autoBrief" @click="form.brief = autoBrief">
              <UiIcon name="refresh" :size="14" /> Ambil dari post
            </button>
          </div>
          <textarea id="anim-brief" v-model="form.brief" class="area brief" rows="9" spellcheck="false" />
          <p class="hint">Satu fakta per baris ({{ briefLines }} baris). Cek angka dan nama: hanya yang tertulis di sini yang boleh masuk video.</p>
        </div>
        <div v-else-if="form.kind === 'umum'" class="fld">
          <label class="label" for="anim-idea">Ide cerita{{ own ? ' (opsional)' : '' }}</label>
          <textarea
            id="anim-idea"
            v-model="form.idea"
            class="area"
            rows="5"
            :placeholder="own ? 'Kosongkan kalau VO-mu sudah cukup. Atau tulis gambaran adegan yang kamu mau.' : 'Ceritanya tentang apa? Misalnya: kucing yang takut hujan, sampai suatu hari…'"
          />
          <p class="hint">{{ own ? 'Ceritanya ikut VO-mu. Tanpa produk dan tanpa keranjang: video umum untuk menjangkau penonton.' : 'Dari ide ini Claude Code menulis narasi dan adegannya. Tanpa produk dan tanpa keranjang.' }}</p>
        </div>
        <template v-else>
          <div class="fld">
            <div class="label-row">
              <label class="label" for="anim-product">Produk</label>
              <button v-if="!solo" v-tip="'Isi dari produk video keranjang post ini'" type="button" class="btn sm ghost" :disabled="productAsPost || !autoProduct.name" @click="form.product = { ...autoProduct }">
                <UiIcon name="refresh" :size="14" /> Ambil dari post
              </button>
            </div>
            <input id="anim-product" v-model="form.product.name" class="field" placeholder="Nama produk, misalnya Teropong binokular 10x50">
          </div>
          <div class="fld">
            <label class="label" for="anim-points">Poin produk</label>
            <textarea id="anim-points" v-model="form.product.points" class="area" rows="4" placeholder="Apa gunanya dan kenapa membantu, satu per baris" />
          </div>
          <div class="fld two">
            <div class="half">
              <label class="label" for="anim-audience">Untuk siapa</label>
              <input id="anim-audience" v-model="form.product.audience" class="field" placeholder="Misalnya pemilik kucing">
            </div>
            <div class="half">
              <label class="label" for="anim-avoid">Jangan diklaim</label>
              <input id="anim-avoid" v-model="form.product.avoid" class="field" placeholder="Misalnya menyembuhkan">
            </div>
          </div>
          <p class="hint cart-note">Iklan animasi tetap tanpa keranjang kuning: TikTok Shop tidak mengizinkan konten animasi membawa keranjang. Pakai untuk memperkenalkan produknya, lalu arahkan ke video rekaman produkmu yang berkeranjang.</p>
        </template>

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
            <p v-if="own" class="follows mono">{{ vo ? `ikut VO · ${clockText(vo.seconds)}` : 'ikut VO' }}</p>
            <div v-else class="seg" role="radiogroup" aria-label="Durasi">
              <button v-for="s in ANIM_SECONDS" :key="s" type="button" role="radio" :aria-checked="form.seconds === s" :class="{ on: form.seconds === s }" @click="form.seconds = s">{{ s }} dtk</button>
            </div>
          </div>
        </div>

        <div class="fld two">
          <div>
            <p class="label">{{ own ? 'Bahasa VO' : 'Bahasa narasi' }}</p>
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
          <p v-else-if="missing" class="hint">{{ missing }}</p>
          <p v-else class="hint">Masuk antrean yang sama dengan tombol Produksi di Ruang Produksi, dengan ID seri penjelas (E02, E03, …).</p>
        </div>
      </section>

      <!-- the stage: the finished video, or where its production is -->
      <section class="anim-stage" aria-label="Video animasi">
        <template v-if="!sel">
          <div class="how">
            <p class="slug">Cara kerjanya</p>
            <ol>
              <li><b>Pilih jenisnya</b>: penjelas fakta, iklan produk, atau umum (cerita bebas tanpa produk dan keranjang). Isi fakta, produk, atau idenya, lalu pilih gaya.</li>
              <li><b>Pilih suaranya.</b> Dengan <b>VO saya</b>, upload rekaman suaramu: videonya dibuat mengikuti VO itu, adegan demi adegan.</li>
              <li><b>Kirim ke produksi.</b> Claude Code di VS Code yang memantau antrean mendengarkan VO-nya, membayangkan gambar untuk tiap kalimat, lalu membuatnya dengan secret-animation. Belum ada yang memantau? Ketik ke Claude Code: “pantau antrean produksi”.</li>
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
            <!-- a finished video being redone (a change asked for after it was made): the old cut plays until the new one lands -->
            <span v-if="sel.stage === 'siap' && sel.current" class="stage-pill dikerjakan" :title="prog?.label || currentLabel"><i />Sedang diperbarui · {{ prog?.label || currentLabel }}<template v-if="progPct != null"> {{ progPct }}%</template></span>
            <span class="grow" />
            <div v-if="videos.length > 1" class="seg mini" role="tablist" aria-label="Versi">
              <button v-for="v in videos" :key="v.name" role="tab" :aria-selected="shown?.name === v.name" :class="{ on: shown?.name === v.name }" @click="which = v.role">{{ v.role === 'vo' ? 'Dengan VO' : v.role === 'tanpa' ? 'Tanpa VO' : 'Video' }}</button>
            </div>
          </div>

          <div class="anim-screen">
            <video v-if="shown" :key="`${sel.id}/${shown.name}`" :src="fileUrl(sel, shown.name)" :poster="cover ? fileUrl(sel, cover.name) : undefined" controls playsinline preload="metadata" />
            <!-- being made: the newest frame, how far, and the pipeline's own log -->
            <div v-else-if="sel.stage === 'dikerjakan'" class="live">
              <figure v-if="shotUrl" class="live-shot">
                <img :src="shotUrl" :style="{ aspectRatio: shotRatio }" alt="Frame terakhir yang selesai dirender">
                <figcaption v-if="prog?.frame != null" class="mono">frame {{ nf.format(prog.frame) }} · {{ (prog.frame / 30).toFixed(1).replace('.', ',') }} dtk</figcaption>
              </figure>
              <div class="live-info">
                <p class="slug">Sedang dikerjakan · {{ currentLabel || 'mulai' }}</p>
                <p class="big">{{ prog?.label || (currentLabel ? `${currentLabel}…` : 'Claude Code sedang mengerjakannya') }}</p>
                <template v-if="prog?.total">
                  <div class="bar wide" role="progressbar" :aria-valuenow="progPct ?? 0" aria-valuemin="0" aria-valuemax="100" :aria-label="prog.label"><i :style="{ width: `${progPct}%` }" /></div>
                  <p class="nums mono">
                    {{ nf.format(prog.done ?? 0) }} / {{ nf.format(prog.total) }} {{ prog.unit ?? '' }} · {{ progPct }}%<template v-if="progLeft != null"> · sisa {{ leftText(progLeft) }}</template>
                  </p>
                </template>
                <div v-else-if="prog" class="bar wide indet" role="progressbar" :aria-label="prog.label"><i /></div>
                <p class="hint">Diperbarui sendiri setiap beberapa detik. Detail lengkapnya ada di Ruang Produksi.</p>
                <template v-if="logLines.length">
                  <p class="label">Proses</p>
                  <ol class="log" aria-label="Riwayat proses">
                    <li v-for="(l, k) in logLines" :key="`${l.t}-${k}`" :class="l.event">
                      <time class="mono" :datetime="l.t">{{ clock(l.t) }}</time>
                      <span>{{ logText(l) }}</span>
                    </li>
                  </ol>
                </template>
              </div>
            </div>
            <div v-else class="wait">
              <UiIcon :name="sel.stage === 'gagal' || sel.stage === 'hilang' ? 'alert' : sel.stage === 'antre' ? 'clock' : 'refresh'" :size="28" :stroke="1.4" />
              <p class="big">{{ STAGE_TEXT[sel.stage] }}</p>
              <p v-if="sel.stage === 'antre'" class="hint">Permintaannya ada di antrean (<code>_antrian/{{ sel.id }}.json</code>). Claude Code yang memantau antrean akan mengambilnya. Belum ada yang memantau? Ketik ke Claude Code di VS Code: “pantau antrean produksi”, atau salin prompt lalu tempel di chat.</p>
              <p v-else-if="sel.stage === 'gagal'" class="hint">Langkah {{ failedStep?.label ?? '' }} gagal{{ failedStep?.result ? `: ${failedStep.result}` : '' }}. Lihat lognya di Ruang Produksi, atau tanya chat yang mengerjakannya.</p>
              <p v-else-if="sel.stage === 'hilang'" class="hint">Permintaan ini tidak ada lagi di antrean dan belum ada hasilnya, mungkin dibatalkan dari Ruang Produksi. Hapus dari daftar, atau kirim lagi.</p>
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
      <aside class="anim-side" :aria-label="solo ? 'Video animasi tanpa post' : 'Video animasi post ini'">
        <p class="slug">{{ solo ? 'Video animasi tanpa post' : 'Video animasi post ini' }}</p>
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
          <div v-if="sel.vo" class="sent-vo">
            <p class="label">VO yang dikirim</p>
            <audio :key="sel.id" class="vo-player" :src="`/api/animasi/${sel.id}/vo`" controls preload="metadata" />
          </div>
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

/* the creator's voice-over */
.vo-box {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px;
  border: 1px solid var(--line-2);
  border-radius: 4px;
  background: var(--panel);
}
.vo-box .hint {
  margin: 0;
}
.vo-box .label-row {
  margin: 0;
}
.vo-head {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  color: var(--paper-2);
}
.vo-name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 500;
  color: var(--paper);
}
.vo-head small {
  flex: none;
  font-size: 11px;
}
.vo-player {
  display: block;
  width: 100%;
  height: 36px;
}
.vo-drop {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 20px 12px;
  text-align: center;
  border: 1px dashed var(--line-2);
  border-radius: 4px;
  background: var(--bg-deep);
  color: var(--paper-2);
  cursor: pointer;
  transition: border-color 0.12s var(--ease), color 0.12s var(--ease);
}
.vo-drop:hover {
  border-color: var(--paper-2);
  color: var(--paper);
}
.vo-drop b {
  font-weight: 500;
  color: var(--paper);
}
.vo-drop span {
  font-size: 12px;
  line-height: 1.45;
  color: var(--muted);
}
.hidden-input {
  display: none;
}
.vo-up .label {
  margin-bottom: 8px;
}
.area.transcript {
  min-height: 112px;
  font: 400 12px/1.6 var(--mono);
}
.follows {
  height: 32px;
  display: flex;
  align-items: center;
  margin: 0;
  font-size: 12px;
  color: var(--paper-2);
}
.fld.two .half {
  flex: 1 1 150px;
  min-width: 0;
}
.cart-note {
  margin: -8px 0 0;
}
.sent-vo .label {
  margin-bottom: 6px;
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
.bar.wide {
  width: 100%;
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
/* a stage without a count: a short piece sweeping the bar */
.bar.indet i {
  width: 32%;
  animation: indet 1.4s var(--ease) infinite alternate;
}
@keyframes indet {
  to {
    transform: translateX(212%);
  }
}
@media (prefers-reduced-motion: reduce) {
  .bar.indet i {
    width: 100%;
    opacity: 0.4;
    animation: none;
  }
}
/* being made: the newest frame beside how far it is and the pipeline's log */
.live {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 28px;
  width: 100%;
  max-height: 100cqh;
  min-height: 0;
}
.live-shot {
  position: relative;
  flex: none;
  margin: 0;
}
.live-shot img {
  display: block;
  height: min(100cqh, 760px);
  width: auto;
  max-width: 46cqw;
  object-fit: contain;
  background: #000;
  border: 1px solid var(--line);
  border-radius: 4px;
}
.live-shot figcaption {
  position: absolute;
  left: 8px;
  bottom: 8px;
  padding: 3px 6px;
  border-radius: 3px;
  background: rgb(0 0 0 / 0.65);
  color: var(--paper-2);
  font-size: 11px;
}
.live-info {
  flex: 1 1 320px;
  max-width: 460px;
  min-width: 0;
  max-height: 100cqh;
  display: flex;
  flex-direction: column;
  gap: 10px;
  color: var(--paper-2);
}
.live-info .slug,
.live-info .hint,
.live-info .label {
  margin: 0;
}
.live-info .big {
  margin: 0;
  font: 500 20px/1.3 var(--ui);
  color: var(--paper);
}
.live-info .label {
  margin-top: 8px;
}
.nums {
  margin: 0;
  font-size: 12px;
  color: var(--paper-2);
}
.log {
  min-height: 0;
  margin: 0;
  padding: 0;
  overflow: auto;
  list-style: none;
  border-top: 1px solid var(--line);
}
.log li {
  display: grid;
  grid-template-columns: 44px minmax(0, 1fr);
  gap: 10px;
  padding: 7px 0;
  border-bottom: 1px solid var(--line);
  font-size: 12px;
  line-height: 1.45;
}
.log time {
  padding-top: 1px;
  color: var(--muted);
  font-size: 11px;
}
.log li.start span {
  color: var(--paper);
}
.log li.failed span {
  color: var(--red);
}
/* a narrow middle column: the frame on top, the rest under it, the whole thing scrolls */
@container (max-width: 620px) {
  .live {
    flex-direction: column;
    justify-content: flex-start;
    height: 100cqh;
    overflow: auto;
  }
  .live-shot img {
    height: 44cqh;
    max-width: 80cqw;
  }
  .live-info {
    flex: none;
    width: 100%;
    max-height: none;
  }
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
