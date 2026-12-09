<script setup lang="ts">
// The fourth kind of video of a post: the creator's own video with UI motion graphics on it, in the style of the
// "Dribbble-level UI motion" skill: one shape that is never cut, morphing through UI states on every beat of a song,
// driven by a cursor. The creator uploads the video and a royalty-free song (~120 BPM), picks 8 to 12 states, the
// colours and how the UI meets the video; the studio queues it (hasil-render/_antrian/M0n.json) for the Claude Code
// chat that watches the queue. Like the skill's start, the first pass only sends back the state list on the beat
// grid: it shows here, the creator approves it (or asks for a change), and only then is it coded and rendered.
// The colours can be free (a palette of their own, or picked from the video), the UI can run from the start of the
// video to its end or over a span, and the subtitles of what they say come with, without, or as both files.
// With `solo` it serves the page of motion videos without a post (menu Video → Video motion baru).
import { clockText, leftText, progressLeft, SOLO_ID } from '~~/shared/animasi'
import type { AnimLogLine } from '~~/shared/animasi'
import {
  DEFAULT_ACCENT,
  defaultMotionOptions,
  isNoSubtitleFile,
  MOTION_ASPECTS,
  MOTION_COLORS,
  MOTION_FILLS,
  MOTION_MAX_COLORS,
  MOTION_MAX_SECONDS,
  MOTION_MAX_STATES,
  MOTION_MIN_STATES,
  MOTION_MODES,
  MOTION_PLACES,
  MOTION_EFFECTS,
  MOTION_GRADES,
  MOTION_SONG_EXTS,
  MOTION_SOUNDS,
  MOTION_STAGE_TEXT as STAGE_TEXT,
  MOTION_STATES,
  MOTION_STEPS,
  MOTION_STYLES,
  MOTION_SUBTITLES,
  MOTION_SWATCHES,
  MOTION_VIDEO_EXTS,
  motionMissing,
  motionSize,
  motionSpan,
  normalizeMotionOptions,
  placeText,
  SONG_SOURCE,
  subtitleText,
  toggleState,
} from '~~/shared/motion'
import type { MotionColor, MotionEffect, MotionMediaKind, MotionOptions, MotionPlace, MotionPlanBeat, MotionStateKey, MotionView } from '~~/shared/motion'

const props = defineProps<{ solo?: boolean }>()
const ed = props.solo ? null : useVideoEditor()
const post = computed(() => ed?.state.value?.post ?? null)
const ready = computed(() => props.solo || !!post.value)
const { brand } = useBrand()
const toast = useToasts()
const confirm = useConfirmDialog()
const postId = computed(() => (props.solo ? SOLO_ID : (post.value?.id ?? '')))
const { list, refresh, send, cancel, approve, revise, openFolder, upload, remove, draftUrl } = useMotion(postId)

// ---------------------------------------------------------------- the choices, kept in this browser until they are sent
const form = reactive<MotionOptions>(defaultMotionOptions())
const draftKey = () => `motion-draft:${postId.value}`
let restoring = true

onMounted(() => {
  let saved: Partial<MotionOptions> | null = null
  try {
    saved = JSON.parse(localStorage.getItem(draftKey()) ?? 'null')
  } catch {
    saved = null
  }
  Object.assign(form, normalizeMotionOptions(saved))
  restoring = false
})
let saveTimer: ReturnType<typeof setTimeout> | undefined
watch(form, () => {
  if (restoring) return
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => localStorage.setItem(draftKey(), JSON.stringify(form)), 400)
})

const flip = (id: MotionStateKey) => {
  form.states = toggleState(form.states, id)
}
const isOn = (id: MotionStateKey) => form.states.includes(id)
const stateNo = (id: MotionStateKey) => form.states.indexOf(id) + 1
const countBad = computed(() => form.states.length < MOTION_MIN_STATES || form.states.length > MOTION_MAX_STATES)
const accents = computed(() => [...new Set([DEFAULT_ACCENT, ...(brand.value?.palette ?? [])].map(c => c.toUpperCase()))].filter(c => /^#[0-9A-F]{6}$/.test(c)).slice(0, 6))
const pickAccent = (e: Event) => {
  form.accent = (e.target as HTMLInputElement).value.toUpperCase()
}
// a free palette: the swatches (with the studio's own colours) and any other from the picker, the most used first
const freeChoices = computed(() => [...new Set([...MOTION_SWATCHES, ...(brand.value?.palette ?? [])].map(c => c.toUpperCase()))].filter(c => /^#[0-9A-F]{6}$/.test(c)).slice(0, 12))
const paletteFull = computed(() => form.palette.length >= MOTION_MAX_COLORS)
const swatchOf = (id: MotionColor) => (id === 'mono' ? ['#000000', '#FFFFFF'] : id === 'aksen' ? ['#000000', form.accent] : form.palette.length ? form.palette.slice(0, 3) : ['#FF5A36', '#FFC800', '#2F80ED'])
function flipColor(c: string) {
  if (form.palette.includes(c)) form.palette = form.palette.filter(x => x !== c)
  else if (!paletteFull.value) form.palette = [...form.palette, c]
}
function addColor(e: Event) {
  const c = (e.target as HTMLInputElement).value.toUpperCase()
  if (/^#[0-9A-F]{6}$/.test(c) && !form.palette.includes(c) && !paletteFull.value) form.palette = [...form.palette, c]
}

// ---------------------------------------------------------------- the video and the song
const video = computed(() => list.value?.draft.video ?? null)
const song = computed(() => list.value?.draft.lagu ?? null)
const uploading = reactive<Record<MotionMediaKind, number | null>>({ video: null, lagu: null })
const videoInput = ref<HTMLInputElement | null>(null)
const songInput = ref<HTMLInputElement | null>(null)
const accept = {
  video: `${MOTION_VIDEO_EXTS.map(e => `.${e}`).join(',')},video/*`,
  lagu: `${MOTION_SONG_EXTS.map(e => `.${e}`).join(',')},audio/*`,
}
const size = computed(() => motionSize(form.aspect, video.value))
const busy = computed(() => uploading.video !== null || uploading.lagu !== null)

// where the UI sits in the video, and how many bars and rounds fill that at 120 BPM (the song's tempo is measured later)
const span = computed(() => motionSpan(form, video.value))
const spanText = computed(() => {
  const s = span.value
  if (form.style !== 'ui') return `${clockText(s.from)}–${clockText(s.to)} · ${Math.round(s.to - s.from)} dtk disunting`
  return `${clockText(s.from)}–${clockText(s.to)} · ${s.rounds > 1 ? `${s.bars} bar × ${s.rounds} putaran` : `±${s.bars} bar`} pada 120 BPM`
})
function toggleEffect(id: MotionEffect) {
  const on = form.effects.includes(id) ? form.effects.filter(e => e !== id) : [...form.effects, id]
  form.effects = MOTION_EFFECTS.map(e => e.id).filter(e => on.includes(e))
}
function setPlace(p: MotionPlace) {
  form.place = p
  if (p === 'rentang' && !(form.until > form.at)) form.until = video.value ? Math.floor(video.value.seconds * 10) / 10 : form.at + 14
}
const subtitleHint = computed(() =>
  form.subtitle === 'pakai'
    ? 'Ucapan di videomu ditulis di layar, rendah dan tidak menabrak UI, plus file .srt.'
    : form.subtitle === 'keduanya'
      ? 'Dua file dari render yang sama: dengan subtitle dan tanpa subtitle, plus file .srt.'
      : 'Hanya UI-nya, tanpa tulisan ucapan.',
)

async function take(kind: MotionMediaKind, file: File | undefined) {
  if (!file || uploading[kind] !== null) return
  const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
  if (!(kind === 'video' ? MOTION_VIDEO_EXTS : MOTION_SONG_EXTS).includes(ext)) {
    toast.err(kind === 'video' ? 'Video harus MP4, MOV, M4V, WEBM, atau MKV.' : 'Lagu harus MP3, M4A, AAC, WAV, OGG, OPUS, atau FLAC.')
    return
  }
  uploading[kind] = 0
  try {
    const m = await upload(kind, file, (p) => {
      uploading[kind] = p
    })
    toast.ok(kind === 'video' ? `Video masuk (${clockText(m.seconds)}, ${m.width}×${m.height}).` : `Lagu masuk (${clockText(m.seconds)}). Ketukannya diukur Claude Code.`)
  } catch (err) {
    toast.err(apiError(err))
  } finally {
    uploading[kind] = null
    const el = kind === 'video' ? videoInput.value : songInput.value
    if (el) el.value = ''
  }
}
const onPicked = (kind: MotionMediaKind, e: Event) => take(kind, (e.target as HTMLInputElement).files?.[0])
const onDropped = (kind: MotionMediaKind, e: DragEvent) => take(kind, e.dataTransfer?.files?.[0])

async function drop(kind: MotionMediaKind) {
  if (!await confirm(kind === 'video' ? 'Hapus video ini dari form?' : 'Hapus lagu ini dari form?', { confirmText: 'Hapus', destructive: true })) return
  try {
    await remove(kind)
  } catch (err) {
    toast.err(apiError(err))
  }
}

// ---------------------------------------------------------------- sending
const sending = ref(false)
const hasilOk = computed(() => list.value?.hasil.ok !== false)
const missing = computed(() => (hasilOk.value ? motionMissing(form, video.value) : 'Folder hasil-render tidak ditemukan.'))
const canSend = computed(() => !missing.value && !sending.value && !busy.value)

async function submit() {
  if (!canSend.value) return
  sending.value = true
  try {
    const v = await send({ ...form, states: [...form.states], palette: [...form.palette] })
    selId.value = v.id
    toast.ok(`${v.id} masuk antrean. Claude Code menyusun rencana ketukannya dulu, lalu kamu setujui di sini.`)
  } catch (err) {
    toast.err(apiError(err))
  } finally {
    sending.value = false
  }
}

// ---------------------------------------------------------------- the motion videos of this post
const items = computed(() => list.value?.items ?? [])
const selId = ref('')
const sel = computed<MotionView | null>(() => items.value.find(a => a.id === selId.value) ?? items.value[0] ?? null)
const pending = computed(() => items.value.some(a => a.stage === 'antre' || a.stage === 'rencana' || a.stage === 'dikerjakan' || !!a.current))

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
watch(pending, (p) => {
  if (p) schedule()
})
onBeforeUnmount(() => {
  clearTimeout(timer)
  clearTimeout(saveTimer)
})

// the plan on the beat grid, bar by bar
const plan = computed(() => sel.value?.plan ?? null)
const bars = computed(() => {
  const rows = new Map<number, MotionPlanBeat[]>()
  for (const b of plan.value?.beats ?? []) rows.set(b.bar, [...(rows.get(b.bar) ?? []), b])
  return [...rows.entries()].sort((a, b) => a[0] - b[0]).map(([bar, beats]) => ({ bar, beats }))
})
const sec = (t: number) => t.toFixed(1).replace('.', ',')
const change = ref('')
const answering = ref(false)

async function approvePlan(a: MotionView) {
  if (answering.value) return
  answering.value = true
  try {
    await approve(a.id, change.value.trim())
    change.value = ''
    toast.ok(`${a.id} disetujui. Claude Code menulis kodenya, mengecek satu frame per ketukan, lalu merender.`)
  } catch (err) {
    toast.err(apiError(err))
  } finally {
    answering.value = false
  }
}
async function askChange(a: MotionView) {
  if (answering.value || !change.value.trim()) return
  answering.value = true
  try {
    await revise(a.id, change.value.trim())
    change.value = ''
    toast.ok('Permintaan ubah terkirim. Rencana barunya muncul di sini.')
  } catch (err) {
    toast.err(apiError(err))
  } finally {
    answering.value = false
  }
}

// with subtitles and without: both files of one render, the one with subtitles first
const videos = computed(() => sel.value?.files.filter(f => f.role === 'video' || f.role === 'vo' || f.role === 'tanpa') ?? [])
const version = ref('')
const shown = computed(() => videos.value.find(f => f.name === version.value) ?? videos.value.find(f => !isNoSubtitleFile(f.name)) ?? videos.value[0] ?? null)
const versionLabel = (name: string) => (isNoSubtitleFile(name) ? 'Tanpa subtitle' : sel.value?.options.subtitle === 'tanpa' ? 'Video' : 'Dengan subtitle')
const cover = computed(() => sel.value?.files.find(f => f.role === 'cover') ?? null)
const fileUrl = (a: MotionView, name: string, dl = false) => `/api/motion/${a.id}/file/${encodeURIComponent(name)}${dl ? '?dl=1' : ''}`
const frameUrl = (a: MotionView, n: number) => `/api/motion/${a.id}/ketukan/${n}?v=${encodeURIComponent(a.updated ?? '')}`
const selSize = computed(() => (sel.value ? motionSize(sel.value.options.aspect, sel.value.video) : { w: 9, h: 16 }))
const fmtMb = (b: number) => (b >= 1e6 ? `${(b / 1e6).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`)
const fmtSec = (s: number | null) => (s == null ? '' : s < 60 ? `${Math.round(s)} dtk` : `${Math.floor(s / 60)} mnt ${Math.round(s % 60)} dtk`)
const currentLabel = computed(() => sel.value?.steps.find(s => s.key === sel.value?.current)?.label ?? '')
const prog = computed(() => sel.value?.progress ?? null)
const progPct = computed(() => (prog.value?.total ? Math.min(100, Math.floor((100 * (prog.value.done ?? 0)) / prog.value.total)) : null))
const progLeft = computed(() => (prog.value ? progressLeft(prog.value) : null))
const shotUrl = computed(() => (sel.value && prog.value?.preview ? `/api/motion/${sel.value.id}/proses?t=${prog.value.preview}` : ''))
const nf = new Intl.NumberFormat('id-ID')
const clock = (iso: string) => {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
}
const logLines = computed<AnimLogLine[]>(() => sel.value?.log ?? [])
const stepLabel = (k: string | null) => MOTION_STEPS.find(s => s.key === k)?.label ?? ''
const logLine = (l: AnimLogLine) => {
  const label = stepLabel(l.step)
  const what = l.event === 'start' ? `${label} dimulai` : l.event === 'done' ? `${label} selesai` : l.event === 'failed' ? `${label} gagal` : l.event === 'fix' ? `${label} diperbaiki` : label
  return [what.trim(), l.text?.trim()].filter(Boolean).join(': ')
}
const failedStep = computed(() => sel.value?.steps.find(s => s.state === 'failed') ?? null)
const ruangLink = computed(() => (list.value?.ruang.up && sel.value ? `${list.value.ruang.url}/video/${sel.value.id}` : ''))
const choices = (a: MotionView) => {
  const o = a.options
  const z = motionSize(o.aspect, a.video)
  return [
    o.style === 'ui' ? `UI motion, ${o.states.length} state` : o.style,
    o.style === 'ui' ? MOTION_MODES.find(m => m.id === o.mode)?.label : null,
    `${z.w}×${z.h}`,
    o.color === 'aksen' ? `aksen ${o.accent}` : o.color === 'bebas' ? (o.palette.length ? `warna bebas (${o.palette.length})` : 'warna bebas') : 'hitam-putih',
    placeText(o),
    a.video.audio ? subtitleText(o.subtitle) : null,
    o.grade === 'pakai' ? 'dengan color grading' : null,
    o.effects.length ? `efek: ${MOTION_EFFECTS.filter(e => o.effects.includes(e.id)).map(e => e.label.toLowerCase()).join(', ')}` : 'tanpa efek visual',
    a.song ? `lagu ${clockText(a.song.seconds)}` : 'tanpa lagu',
  ].filter(Boolean).join(' · ')
}

async function copyPrompt(a: MotionView) {
  if (await copyText(a.prompt)) toast.ok('Prompt tersalin. Tempel di chat Claude Code kalau belum ada yang memantau antrean.')
  else toast.err('Browser menolak menyalin.')
}
async function takeBack(a: MotionView) {
  const q = a.stage === 'hilang' ? `Hapus ${a.id} dari daftar ini?` : `Batalkan ${a.id}? Permintaannya keluar dari antrean.`
  if (!await confirm(q, { confirmText: a.stage === 'hilang' ? 'Hapus' : 'Batalkan', destructive: true })) return
  try {
    await cancel(a.id)
    toast.ok(a.stage === 'hilang' ? `${a.id} dihapus dari daftar.` : `${a.id} dibatalkan. Video dan lagunya kembali ke form.`)
  } catch (err) {
    toast.err(apiError(err))
  }
}
async function showFolder(a: MotionView) {
  try {
    await openFolder(a.id)
  } catch (err) {
    toast.err(apiError(err))
  }
}
</script>

<template>
  <!-- the wrapper is the container its columns follow: the side navigation can be open or closed -->
  <div v-if="ready" class="mo-wrap">
    <div class="mo-ed">
      <!-- the brief: the video, the song, the states, the look -->
      <section class="mo-brief" aria-label="Brief video motion">
        <div class="ab-head">
          <p class="slug">Motion graphics untuk videomu</p>
          <p class="hint">Dikerjakan Claude Code lewat antrean produksi: rencananya dulu untuk kamu cek, lalu dirender.</p>
        </div>

        <!-- the look: editorial or podcast (the creator's two examples, video-motion skill) or the UI motion skill -->
        <div class="fld">
          <p class="label">Gaya</p>
          <div class="styles" role="radiogroup" aria-label="Gaya">
            <button v-for="s in MOTION_STYLES" :key="s.id" type="button" role="radio" :aria-checked="form.style === s.id" :class="{ on: form.style === s.id }" @click="form.style = s.id">
              <b>{{ s.label }}</b>
              <span>{{ s.hint }}</span>
            </button>
          </div>
        </div>

        <!-- 1 the video -->
        <div class="fld">
          <p class="label">Video</p>
          <div v-if="uploading.video !== null" class="media-box">
            <p class="label">Mengunggah video… {{ Math.round((uploading.video ?? 0) * 100) }}%</p>
            <div class="bar wide"><i :style="{ width: `${Math.round((uploading.video ?? 0) * 100)}%` }" /></div>
          </div>
          <div v-else-if="video" class="media-box">
            <div class="media-head">
              <UiIcon name="film" :size="16" />
              <b class="media-name" :title="video.name">{{ video.name }}</b>
              <small class="mono muted">{{ clockText(video.seconds) }} · {{ video.width }}×{{ video.height }}</small>
              <span class="grow" />
              <button type="button" class="btn sm ghost" @click="videoInput?.click()">Ganti</button>
              <button v-tip="'Hapus video'" type="button" class="btn sm ghost icon" aria-label="Hapus video" @click="drop('video')"><UiIcon name="trash" :size="14" /></button>
            </div>
            <video :key="draftUrl('video')" class="media-video" :src="draftUrl('video')" controls muted playsinline preload="metadata" />
          </div>
          <button v-else type="button" class="drop" @click="videoInput?.click()" @dragover.prevent @drop.prevent="onDropped('video', $event)">
            <UiIcon name="upload" :size="20" />
            <b>Pilih atau seret video</b>
            <span>MP4, MOV, M4V, WEBM, atau MKV. Paling panjang {{ MOTION_MAX_SECONDS / 60 }} menit.</span>
          </button>
          <input ref="videoInput" type="file" class="hidden-input" :accept="accept.video" @change="onPicked('video', $event)">
        </div>

        <!-- 2 the song: its beats drive every change -->
        <div class="fld">
          <div class="label-row">
            <p class="label">{{ form.style === 'ui' ? 'Lagu, sekitar 120 BPM' : 'Lagu (opsional)' }}</p>
            <a v-tip="'Musik gratis yang boleh dipakai komersial'" class="btn sm ghost" :href="SONG_SOURCE.url" target="_blank" rel="noopener"><UiIcon name="external" :size="14" /> Cari di {{ SONG_SOURCE.label }}</a>
          </div>
          <div v-if="uploading.lagu !== null" class="media-box">
            <p class="label">Mengunggah lagu… {{ Math.round((uploading.lagu ?? 0) * 100) }}%</p>
            <div class="bar wide"><i :style="{ width: `${Math.round((uploading.lagu ?? 0) * 100)}%` }" /></div>
          </div>
          <div v-else-if="song" class="media-box">
            <div class="media-head">
              <UiIcon name="music" :size="16" />
              <b class="media-name" :title="song.name">{{ song.name }}</b>
              <small class="mono muted">{{ clockText(song.seconds) }}</small>
              <span class="grow" />
              <button type="button" class="btn sm ghost" @click="songInput?.click()">Ganti</button>
              <button v-tip="'Hapus lagu'" type="button" class="btn sm ghost icon" aria-label="Hapus lagu" @click="drop('lagu')"><UiIcon name="trash" :size="14" /></button>
            </div>
            <audio :key="draftUrl('lagu')" class="media-audio" :src="draftUrl('lagu')" controls preload="metadata" />
          </div>
          <button v-else type="button" class="drop" @click="songInput?.click()" @dragover.prevent @drop.prevent="onDropped('lagu', $event)">
            <UiIcon name="music" :size="20" />
            <b>Pilih atau seret lagu</b>
            <span>MP3, M4A, WAV, OGG, atau FLAC, bebas royalti. Tanpa lagu: ketukan 120 BPM tetap, tanpa musik.</span>
          </button>
          <input ref="songInput" type="file" class="hidden-input" :accept="accept.lagu" @change="onPicked('lagu', $event)">
          <p v-if="list && !list.tools.ffmpeg" class="hint bad">ffmpeg belum terpasang, jadi file belum bisa dibaca. Pasang dengan <code>winget install ffmpeg</code>, lalu jalankan ulang studio.</p>
        </div>

        <!-- the states the shape becomes, in the chain's order (the UI motion look) -->
        <div v-if="form.style === 'ui'" class="fld">
          <div class="label-row">
            <p class="label">State UI</p>
            <small class="mono count" :class="{ bad: countBad }">{{ form.states.length }} dipilih · {{ MOTION_MIN_STATES }}–{{ MOTION_MAX_STATES }}</small>
          </div>
          <div class="chips" role="group" aria-label="State UI">
            <button v-for="s in MOTION_STATES" :key="s.id" type="button" :aria-pressed="isOn(s.id)" :class="{ on: isOn(s.id) }" @click="flip(s.id)">
              <span class="no mono">{{ isOn(s.id) ? stateNo(s.id) : '·' }}</span>
              <b>{{ s.label }}</b>
              <span class="h">{{ s.hint }}</span>
            </button>
          </div>
          <p class="hint">Urutannya tetap seperti rantai di skill dan kembali ke state pertama, jadi videonya bisa diulang mulus. Geser progress dan volume slider ikut music player.</p>
        </div>

        <!-- the colours: black and white, one accent, or as many as the creator likes -->
        <div class="fld">
          <p class="label">Warna</p>
          <div class="seg" role="radiogroup" aria-label="Warna">
            <button v-for="c in MOTION_COLORS" :key="c.id" v-tip="c.hint" type="button" role="radio" :aria-checked="form.color === c.id" :class="{ on: form.color === c.id }" @click="form.color = c.id">
              <span class="sw"><i v-for="(s, k) in swatchOf(c.id)" :key="k" :style="{ background: s }" /></span> {{ c.label }}
            </button>
          </div>
          <div v-if="form.color === 'aksen'" class="swatches" role="radiogroup" aria-label="Warna aksen">
            <button v-for="c in accents" :key="c" v-tip="c" type="button" role="radio" :aria-checked="form.accent === c" :aria-label="c" :class="{ on: form.accent === c }" :style="{ background: c }" @click="form.accent = c" />
            <label v-tip="'Warna lain'" class="custom">
              <input type="color" :value="form.accent" @input="pickAccent">
              <span class="mono">{{ form.accent }}</span>
            </label>
          </div>
          <template v-else-if="form.color === 'bebas'">
            <div class="swatches" role="group" aria-label="Warna bebas">
              <button v-for="c in freeChoices" :key="c" v-tip="c" type="button" :aria-pressed="form.palette.includes(c)" :aria-label="c" :class="{ on: form.palette.includes(c) }" :style="{ background: c }" :disabled="paletteFull && !form.palette.includes(c)" @click="flipColor(c)" />
              <label v-tip="paletteFull ? `Paling banyak ${MOTION_MAX_COLORS} warna` : 'Tambah warna lain'" class="custom" :class="{ off: paletteFull }">
                <input type="color" value="#2F80ED" :disabled="paletteFull" @change="addColor">
                <span>Lainnya</span>
              </label>
            </div>
            <ol v-if="form.palette.length" class="picked" aria-label="Palet yang dipakai">
              <li v-for="c in form.palette" :key="c">
                <i :style="{ background: c }" />
                <span class="mono">{{ c }}</span>
                <button v-tip="'Hapus warna'" type="button" class="x" :aria-label="`Hapus ${c}`" @click="flipColor(c)"><UiIcon name="x" :size="12" /></button>
              </li>
            </ol>
            <p class="hint">{{ form.palette.length ? `Yang pertama paling banyak dipakai. Paling banyak ${MOTION_MAX_COLORS} warna.` : 'Belum ada yang dipilih: Claude Code menyusun palet yang serasi dengan warna videomu.' }}</p>
          </template>
        </div>

        <!-- how the UI meets the video (the UI motion look) -->
        <div v-if="form.style === 'ui'" class="fld">
          <p class="label">Cara gabung</p>
          <div class="styles" role="radiogroup" aria-label="Cara gabung">
            <button v-for="m in MOTION_MODES" :key="m.id" type="button" role="radio" :aria-checked="form.mode === m.id" :class="{ on: form.mode === m.id }" @click="form.mode = m.id">
              <b>{{ m.label }}</b>
              <span>{{ m.hint }}</span>
            </button>
          </div>
        </div>

        <div class="fld two">
          <div>
            <p class="label">Ukuran</p>
            <div class="seg" role="radiogroup" aria-label="Ukuran">
              <button v-for="a in MOTION_ASPECTS" :key="a.id" v-tip="a.hint" type="button" role="radio" :aria-checked="form.aspect === a.id" :class="{ on: form.aspect === a.id }" @click="form.aspect = a.id">{{ a.label }}</button>
            </div>
            <p class="follows mono">{{ size.w }}×{{ size.h }} · 60 fps</p>
          </div>
          <div v-if="!video || video.audio">
            <p class="label">Suara asli video</p>
            <div class="seg" role="radiogroup" aria-label="Suara asli video">
              <button v-for="s in MOTION_SOUNDS" :key="s.id" v-tip="s.text" type="button" role="radio" :aria-checked="form.sound === s.id" :class="{ on: form.sound === s.id }" @click="form.sound = s.id">{{ s.label }}</button>
            </div>
          </div>
        </div>

        <!-- where the UI is in the video, and how a long span is filled -->
        <div class="fld">
          <p class="label">Penempatan</p>
          <div class="seg" role="radiogroup" aria-label="Penempatan">
            <button v-for="p in MOTION_PLACES" :key="p.id" v-tip="p.hint" type="button" role="radio" :aria-checked="form.place === p.id" :class="{ on: form.place === p.id }" @click="setPlace(p.id)">{{ p.label }}</button>
          </div>
          <div v-if="form.place === 'rentang'" class="range">
            <label>dari <input v-model.number="form.at" type="number" class="field mono" min="0" step="0.5" :max="video ? Math.floor(video.seconds) : undefined" aria-label="Detik mulai"></label>
            <label>sampai <input v-model.number="form.until" type="number" class="field mono" min="0" step="0.5" :max="video ? Math.ceil(video.seconds) : undefined" aria-label="Detik selesai"></label>
            <span>detik</span>
          </div>
          <div v-if="form.place !== 'awal' && form.style === 'ui'" class="fill">
            <span>Isi rentangnya</span>
            <div class="seg" role="radiogroup" aria-label="Isi rentang">
              <button v-for="f in MOTION_FILLS" :key="f.id" v-tip="f.hint" type="button" role="radio" :aria-checked="form.fill === f.id" :class="{ on: form.fill === f.id }" @click="form.fill = f.id">{{ f.label }}</button>
            </div>
          </div>
          <p v-if="video" class="follows mono">{{ spanText }}</p>
        </div>

        <!-- what the creator says in the video, on screen: with, without, or both files -->
        <div v-if="!video || video.audio" class="fld">
          <p class="label">Subtitle</p>
          <div class="seg" role="radiogroup" aria-label="Subtitle">
            <button v-for="s in MOTION_SUBTITLES" :key="s.id" v-tip="s.hint" type="button" role="radio" :aria-checked="form.subtitle === s.id" :class="{ on: form.subtitle === s.id }" @click="form.subtitle = s.id">{{ s.label }}</button>
          </div>
          <p class="hint">{{ subtitleHint }}</p>
        </div>

        <!-- a filmic colour grade on the creator's video: off unless chosen -->
        <div class="fld">
          <p class="label">Color grading</p>
          <div class="seg" role="radiogroup" aria-label="Color grading">
            <button v-for="g in MOTION_GRADES" :key="g.id" v-tip="g.hint" type="button" role="radio" :aria-checked="form.grade === g.id" :class="{ on: form.grade === g.id }" @click="form.grade = g.id">{{ g.label }}</button>
          </div>
          <p class="hint">{{ MOTION_GRADES.find(g => g.id === form.grade)?.hint }}</p>
        </div>

        <!-- the visual effects on the cuts and the sounds, each on or off (glare, zoom blur and glitch to start) -->
        <div class="fld">
          <p class="label">Efek visual</p>
          <div class="seg wrap" role="group" aria-label="Efek visual">
            <button v-for="e in MOTION_EFFECTS" :key="e.id" v-tip="e.hint" type="button" role="checkbox" :aria-checked="form.effects.includes(e.id)" :class="{ on: form.effects.includes(e.id) }" @click="toggleEffect(e.id)">{{ e.label }}</button>
          </div>
          <p class="hint">{{ form.effects.length ? 'Mengikuti potongan dan bunyinya. Klik untuk menyalakan atau mematikan.' : 'Tanpa efek visual: potongan dan bunyinya saja.' }}</p>
        </div>

        <div class="fld">
          <label class="label" for="mo-texts">Teks di UI (opsional)</label>
          <textarea id="mo-texts" v-model="form.texts" class="area" rows="4" spellcheck="false" placeholder="Misalnya:&#10;Tombol: Lihat faktanya&#10;Toast: Tersimpan&#10;Island: Lagi diputar" />
          <p class="hint">Hanya kata yang kamu tulis di sini dan kata UI umum (Mulai, Memuat, Selesai…) yang muncul. Grafiknya tanpa angka kecuali kamu menulisnya.</p>
        </div>

        <div class="fld">
          <label class="label" for="mo-note">Catatan untuk pembuat (opsional)</label>
          <textarea id="mo-note" v-model="form.note" class="area" rows="3" placeholder="Misalnya: taruh UI di kiri atas, wajahku di tengah" />
        </div>

        <div class="send">
          <button class="btn primary lg block" :disabled="!canSend" @click="submit">
            <UiIcon :name="sending ? 'refresh' : 'send'" :size="18" :class="{ spin: sending }" /> Kirim ke produksi
          </button>
          <p v-if="!hasilOk" class="hint bad">Folder hasil-render tidak ditemukan: <code>{{ list?.hasil.dir }}</code>. Atur NUXT_HASIL_DIR.</p>
          <p v-else-if="busy" class="hint">Tunggu unggahannya selesai.</p>
          <p v-else-if="missing" class="hint">{{ missing }}</p>
          <p v-else class="hint">Claude Code mengirim rencana di grid ketukan dulu untuk kamu cek di sini. Setelah kamu setujui, baru dikode dan dirender. ID-nya seri M (M01, M02, …).</p>
        </div>
      </section>

      <!-- the stage: the plan to approve, the work in progress, or the finished video -->
      <section class="mo-stage" aria-label="Video motion">
        <template v-if="!sel">
          <div class="how">
            <p class="slug">Cara kerjanya</p>
            <ol>
              <li><b>Pilih gayanya.</b> Editorial: rekamanmu berselang dengan ilustrasi motion graphics penuh layar, tulisan raksasa di belakangmu, kartu UI, transisi, dan subtitle bersih. UI motion: satu bentuk UI yang berubah di setiap ketukan lagu.</li>
              <li><b>Upload videomu,</b> dan lagunya kalau ada (bebas royalti; untuk UI motion sekitar 120 BPM). Pilih warnanya: hitam-putih, satu aksen, atau bebas.</li>
              <li><b>Atur penempatan dan subtitle.</b> UI-nya bisa ikut dari awal sampai akhir video, hanya di awal, atau di rentang detik tertentu. Subtitle ucapanmu bisa dipakai, tidak dipakai, atau dibuat keduanya (dua file).</li>
              <li><b>Kirim ke produksi.</b> Claude Code yang memantau antrean menyusun rencananya: daftar segmen (editorial, podcast) atau state di grid ketukan (UI motion). Belum ada render di tahap ini.</li>
              <li><b>Cek rencananya di sini,</b> lalu setujui atau minta ubah. Setelah disetujui, Claude Code membangunnya, mengecek satu gambar per ketukan, lalu merender 60 fps dengan motion blur.</li>
            </ol>
            <p class="hint">Gayanya: satu bentuk yang tidak pernah dipotong, pegas yang halus, kamera yang zoom ke tiap state, dan akhir yang sama dengan awal supaya bisa diulang.</p>
          </div>
        </template>
        <template v-else>
          <div class="stage-bar">
            <b class="mono">{{ sel.id }}</b>
            <span class="st-title" :title="sel.title">{{ sel.title }}</span>
            <span class="stage-pill" :class="sel.stage"><i />{{ STAGE_TEXT[sel.stage] }}</span>
            <span v-if="sel.stage === 'siap' && sel.current" class="stage-pill dikerjakan" :title="prog?.label || currentLabel"><i />Sedang diperbarui · {{ prog?.label || currentLabel }}</span>
            <div v-if="shown && videos.length > 1" class="seg versions" role="radiogroup" aria-label="Versi video">
              <button v-for="f in videos" :key="f.name" type="button" role="radio" :aria-checked="shown.name === f.name" :class="{ on: shown.name === f.name }" @click="version = f.name">{{ versionLabel(f.name) }}</button>
            </div>
          </div>

          <div class="mo-screen">
            <video v-if="shown" :key="`${sel.id}/${shown.name}`" :src="fileUrl(sel, shown.name)" :poster="cover ? fileUrl(sel, cover.name) : undefined" controls playsinline preload="metadata" />

            <!-- the state list on the beat grid, before any code: approve it, or ask for a change -->
            <div v-else-if="sel.stage === 'setuju' && plan" class="plan">
              <div class="plan-head">
                <p class="slug">Rencana di grid ketukan</p>
                <p v-if="plan.segments.length" class="big">{{ plan.segments.length }} segmen · {{ plan.segments.filter(g => g.kind === 'A').length }} rekaman · {{ plan.segments.filter(g => g.kind === 'B').length }} ilustrasi · {{ sec(plan.length) }} dtk</p>
                <p v-else class="big">{{ plan.bpm }} BPM · {{ plan.bars }} bar · {{ sec(plan.length) }} dtk<template v-if="plan.rounds > 1"> · diputar {{ plan.rounds }}×</template></p>
                <p v-if="plan.segments.length" class="hint">Di video {{ clockText(plan.at) }}–{{ clockText(plan.until) }}. Belum dirender: cek urutan suntingannya dulu.</p>
                <p v-else class="hint">Di video {{ clockText(plan.at) }}–{{ clockText(plan.until) }}, mulai di downbeat {{ sec(plan.downbeat) }} dtk lagu. Belum ada kode: cek urutannya dulu.</p>
              </div>
              <!-- the answer first, so it is in view without scrolling: approve, or ask for a change -->
              <div class="answer">
                <textarea v-model="change" class="area" rows="2" aria-label="Perubahan (opsional)" placeholder="Perubahan (opsional), misalnya: grafik dua ketukan lebih lama, toast pakai kata Tersimpan" />
                <div class="acts">
                  <button class="btn primary" :disabled="answering" @click="approvePlan(sel)"><UiIcon name="check" :size="16" /> Setujui &amp; render</button>
                  <button class="btn" :disabled="answering || !change.trim()" @click="askChange(sel)"><UiIcon name="refresh" :size="16" /> Minta ubah rencana</button>
                  <span class="hint">Setujui: perubahan yang kamu tulis ikut dikerjakan saat render. Minta ubah: rencana disusun ulang dulu.</span>
                </div>
              </div>
              <!-- the editorial look: the edit, segment by segment -->
              <ol v-if="plan.segments.length" class="segs" aria-label="Segmen suntingan">
                <li v-for="g in plan.segments" :key="`${g.from}-${g.kind}`" :class="g.kind">
                  <span class="when mono">{{ clockText(g.from) }}–{{ clockText(g.to) }}</span>
                  <span class="kind">{{ g.kind === 'A' ? 'Kamu' : 'Ilustrasi' }}</span>
                  <div class="seg-body">
                    <b v-if="g.name">{{ g.name }}</b>
                    <span>{{ g.what }}</span>
                    <small v-if="g.behind">Di belakangmu: {{ g.behind }}</small>
                    <small v-if="g.card">Kartu: {{ g.card }}</small>
                    <small v-if="g.transition">Masuk: {{ g.transition }}</small>
                  </div>
                </li>
              </ol>
              <ol v-else class="grid" aria-label="State per ketukan">
                <li v-for="row in bars" :key="row.bar" class="bar-row">
                  <span class="bar-no mono">bar {{ row.bar }}</span>
                  <div v-for="b in row.beats" :key="b.n" class="beat">
                    <small class="mono">{{ b.n }} · {{ sec(b.t) }} dtk</small>
                    <b>{{ b.label }}</b>
                    <span>{{ b.what }}</span>
                  </div>
                </li>
              </ol>
              <ul v-if="plan.notes.length" class="plan-notes">
                <li v-for="n in plan.notes" :key="n">{{ n }}</li>
              </ul>
            </div>

            <!-- being made: the newest frame, how far, and the pipeline's own log -->
            <div v-else-if="sel.stage === 'dikerjakan'" class="live">
              <figure v-if="shotUrl" class="live-shot">
                <img :src="shotUrl" :style="{ aspectRatio: `${selSize.w} / ${selSize.h}` }" alt="Frame terakhir yang selesai dirender">
                <figcaption v-if="prog?.frame != null" class="mono">frame {{ nf.format(prog.frame) }}</figcaption>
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
                <p class="hint">Diperbarui sendiri setiap beberapa detik.</p>
                <template v-if="logLines.length">
                  <p class="label">Proses</p>
                  <ol class="log" aria-label="Riwayat proses">
                    <li v-for="(l, k) in logLines" :key="`${l.t}-${k}`" :class="l.event">
                      <time class="mono" :datetime="l.t">{{ clock(l.t) }}</time>
                      <span>{{ logLine(l) }}</span>
                    </li>
                  </ol>
                </template>
              </div>
            </div>

            <div v-else class="wait">
              <UiIcon :name="sel.stage === 'gagal' || sel.stage === 'hilang' ? 'alert' : sel.stage === 'antre' ? 'clock' : 'refresh'" :size="28" :stroke="1.4" />
              <p class="big">{{ STAGE_TEXT[sel.stage] }}</p>
              <p v-if="sel.stage === 'antre'" class="hint">
                Permintaannya ada di antrean (<code>_antrian/{{ sel.id }}.json</code>, {{ sel.queue?.fase === 'render' ? 'fase render' : 'fase rencana' }}). Claude Code yang memantau antrean akan mengambilnya. Belum ada yang memantau? Ketik ke Claude Code di VS Code: “pantau antrean produksi”, atau salin prompt lalu tempel di chat.
              </p>
              <p v-else-if="sel.stage === 'rencana'" class="hint">Claude Code sedang mengukur ketukan lagu dan menyusun state per ketukan. Rencananya muncul di sini untuk kamu setujui.</p>
              <p v-else-if="sel.stage === 'gagal'" class="hint">Langkah {{ failedStep?.label ?? '' }} gagal{{ failedStep?.result ? `: ${failedStep.result}` : '' }}. Lihat lognya di Ruang Produksi, atau tanya chat yang mengerjakannya.</p>
              <p v-else-if="sel.stage === 'hilang'" class="hint">Permintaan ini tidak ada lagi di antrean dan belum ada hasilnya, mungkin dibatalkan dari Ruang Produksi. Hapus dari daftar, atau kirim lagi.</p>
            </div>
          </div>

          <!-- the pictures Claude Code checked, one per beat, before the full render -->
          <div v-if="sel.frames.length && !shown" class="frames" aria-label="Satu frame per ketukan">
            <figure v-for="n in sel.frames" :key="n">
              <img :src="frameUrl(sel, n)" :alt="`Ketukan ${n}`" loading="lazy">
              <figcaption class="mono">{{ n }}</figcaption>
            </figure>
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

      <!-- this post's motion videos; the chosen one's actions, sources and files -->
      <aside class="mo-side" :aria-label="solo ? 'Video motion tanpa post' : 'Video motion post ini'">
        <p class="slug">{{ solo ? 'Video motion tanpa post' : 'Video motion post ini' }}</p>
        <p v-if="!items.length" class="hint">Belum ada. Yang dikirim dari kiri muncul di sini.</p>
        <div v-else class="mo-list">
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
          <div class="sent">
            <p class="label">Video yang dikirim</p>
            <video :key="`${sel.id}-v`" class="media-video" :src="`/api/motion/${sel.id}/sumber/video`" controls muted playsinline preload="metadata" />
            <template v-if="sel.song">
              <p class="label">Lagu</p>
              <audio :key="`${sel.id}-a`" class="media-audio" :src="`/api/motion/${sel.id}/sumber/lagu`" controls preload="metadata" />
            </template>
          </div>
          <div class="acts">
            <button class="btn sm" @click="copyPrompt(sel)"><UiIcon name="copy" :size="14" /> Salin prompt</button>
            <button class="btn sm" @click="showFolder(sel)"><UiIcon name="folder" :size="14" /> Buka folder</button>
            <a v-if="ruangLink" class="btn sm" :href="ruangLink" target="_blank" rel="noopener"><UiIcon name="external" :size="14" /> Ruang Produksi</a>
            <button v-if="sel.stage === 'antre' || sel.stage === 'setuju'" class="btn sm danger" @click="takeBack(sel)"><UiIcon name="x" :size="14" /> Batalkan</button>
            <button v-if="sel.stage === 'hilang'" class="btn sm danger" @click="takeBack(sel)"><UiIcon name="trash" :size="14" /> Hapus dari daftar</button>
          </div>
          <p v-if="sel.change" class="hint">Perubahan terakhir yang diminta: {{ sel.change }}</p>

          <template v-if="sel.files.length">
            <p class="label files-label">File</p>
            <ul class="files">
              <li v-for="f in sel.files" :key="f.name">
                <a :href="fileUrl(sel, f.name, true)" :title="`Unduh ${f.name}`"><UiIcon name="download" :size="14" /> <span>{{ f.name }}</span></a>
                <small class="mono muted">{{ fmtMb(f.size) }}</small>
              </li>
            </ul>
          </template>
        </template>
      </aside>
    </div>
  </div>
</template>

<style scoped>
.mo-wrap {
  flex: 1;
  min-height: 0;
  display: flex;
  container: motion / inline-size;
}
.mo-ed {
  flex: 1;
  min-width: 0;
  display: grid;
  grid-template-columns: minmax(340px, 440px) minmax(0, 1fr) 360px;
  grid-template-rows: minmax(0, 1fr);
  grid-template-areas: 'brief stage side';
}
.mo-brief,
.mo-side {
  min-height: 0;
  overflow-y: auto;
  padding: 20px 24px 28px;
}
.mo-brief {
  grid-area: brief;
  border-right: 1px solid var(--line);
  display: flex;
  flex-direction: column;
  gap: 20px;
}
.mo-side {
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
  margin-bottom: 8px;
}
.label-row .label {
  margin: 0;
}
.hint.bad,
.count.bad {
  color: var(--red);
}
.count {
  font-size: 11px;
  color: var(--paper-2);
}
code {
  font: 400 12px/1 var(--mono);
  color: var(--paper-2);
}
.hidden-input {
  display: none;
}
.grow {
  flex: 1;
}

/* the video and the song */
.media-box {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px;
  border: 1px solid var(--line-2);
  border-radius: 4px;
  background: var(--panel);
}
.media-box .label {
  margin: 0;
}
.media-head {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  color: var(--paper-2);
}
.media-name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 500;
  color: var(--paper);
}
.media-head small {
  flex: none;
  font-size: 11px;
}
.media-video {
  display: block;
  width: 100%;
  max-height: 260px;
  background: #000;
  border-radius: 3px;
}
.media-audio {
  display: block;
  width: 100%;
  height: 36px;
}
.drop {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  width: 100%;
  padding: 20px 12px;
  text-align: center;
  border: 1px dashed var(--line-2);
  border-radius: 4px;
  background: var(--bg-deep);
  color: var(--paper-2);
  cursor: pointer;
  transition: border-color 0.12s var(--ease), color 0.12s var(--ease);
}
.drop:hover {
  border-color: var(--paper-2);
  color: var(--paper);
}
.drop b {
  font-weight: 500;
  color: var(--paper);
}
.drop span {
  font-size: 12px;
  line-height: 1.45;
  color: var(--muted);
}

/* the states, numbered in the order the shape goes through them */
.chips {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
}
.chips button {
  display: grid;
  grid-template-columns: 20px minmax(0, 1fr);
  grid-template-rows: auto auto;
  gap: 2px 8px;
  align-items: baseline;
  padding: 8px 10px;
  text-align: left;
  background: var(--bg-deep);
  border: 1px solid var(--line-2);
  border-radius: 4px;
  color: var(--muted);
  cursor: pointer;
  transition: border-color 0.12s var(--ease), background-color 0.12s var(--ease);
}
.chips button:hover {
  background: var(--raise);
}
.chips .no {
  grid-row: 1 / 3;
  font-size: 11px;
  color: var(--muted);
}
.chips b {
  font-weight: 500;
  font-size: 13px;
  color: var(--paper-2);
}
.chips .h {
  font-size: 11px;
  line-height: 1.35;
}
.chips button.on {
  border-color: var(--hl);
  background: var(--panel-2);
  color: var(--paper-2);
}
.chips button.on b {
  color: var(--paper);
}
.chips button.on .no {
  color: var(--paper);
}

/* the colours */
.seg .sw {
  display: inline-flex;
  margin-right: 6px;
  vertical-align: -1px;
  border: 1px solid var(--line-2);
}
.seg .sw i {
  width: 8px;
  height: 12px;
  display: inline-block;
}
.swatches {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 10px;
}
.swatches > button {
  width: 26px;
  height: 26px;
  padding: 0;
  border: 1px solid var(--line-2);
  border-radius: 50%;
  cursor: pointer;
}
.swatches > button.on {
  outline: 2px solid var(--paper);
  outline-offset: 2px;
}
.swatches > button:disabled,
.swatches .custom.off {
  opacity: 0.35;
  cursor: not-allowed;
}
.swatches .custom.off input {
  cursor: not-allowed;
}
/* the free palette, in the order it is used */
.picked {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 10px 0 0;
  padding: 0;
  list-style: none;
}
.picked li {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 2px 2px 2px 6px;
  border: 1px solid var(--line-2);
  border-radius: 3px;
  background: var(--bg-deep);
  font-size: 11px;
  color: var(--paper-2);
}
.picked i {
  width: 12px;
  height: 12px;
  border: 1px solid var(--line-2);
  border-radius: 2px;
}
.picked .x {
  display: inline-grid;
  place-items: center;
  width: 20px;
  height: 20px;
  padding: 0;
  border: 0;
  border-radius: 2px;
  background: none;
  color: var(--muted);
  cursor: pointer;
}
.picked .x:hover {
  color: var(--paper);
  background: var(--raise);
}
.swatches .custom {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  color: var(--paper-2);
  cursor: pointer;
}
.swatches .custom input {
  width: 26px;
  height: 26px;
  padding: 0;
  border: 1px solid var(--line-2);
  border-radius: 4px;
  background: none;
  cursor: pointer;
}

/* the visual effects: five toggles that wrap on a narrow panel */
.seg.wrap {
  flex-wrap: wrap;
}

/* how the UI meets the video */
.styles {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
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
.follows {
  margin: 8px 0 0;
  font-size: 11px;
  color: var(--paper-2);
}
/* where the UI is: a span of seconds, and how a long one is filled */
.range,
.fill {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 10px;
  margin-top: 10px;
  font-size: 12px;
  color: var(--paper-2);
}
.range label {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}
.range .field {
  width: 76px;
}
.send .hint {
  margin: 8px 0 0;
}

/* the stage */
.mo-stage {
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
/* the two files of one render: with subtitles and without */
.versions {
  margin-left: auto;
}
.versions > button {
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
.stage-pill.dikerjakan i,
.stage-pill.rencana i {
  background: var(--paper);
  animation: blink 1s steps(2) infinite;
}
.stage-pill.setuju {
  color: var(--paper);
  border-color: var(--hl);
}
.stage-pill.setuju i {
  background: var(--hl);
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
.mo-screen {
  flex: 1;
  min-height: 0;
  display: grid;
  place-items: center;
  padding: 20px;
  container-type: size;
  overflow: auto;
}
.mo-screen > video {
  display: block;
  max-width: 100cqw;
  max-height: 100cqh;
  background: #000;
  border-radius: 4px;
}

/* the plan on the beat grid */
.plan {
  width: 100%;
  max-width: 980px;
  align-self: start;
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.plan-head .slug,
.plan-head .hint {
  margin: 0;
}
.plan-head .big {
  margin: 4px 0;
  font: 500 20px/1.3 var(--ui);
  color: var(--paper);
}
.grid {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.bar-row {
  display: grid;
  grid-template-columns: 48px repeat(4, minmax(0, 1fr));
  gap: 6px;
  align-items: stretch;
}
.bar-no {
  align-self: center;
  font-size: 11px;
  color: var(--muted);
}
.beat {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  padding: 8px 10px;
  background: var(--bg);
  border: 1px solid var(--line);
  border-radius: 4px;
}
.beat small {
  font-size: 10px;
  color: var(--muted);
}
.beat b {
  font-weight: 500;
  font-size: 13px;
  color: var(--paper);
}
.beat span {
  font-size: 12px;
  line-height: 1.35;
  color: var(--paper-2);
}
/* the editorial plan: one row per segment */
.segs {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.segs li {
  display: grid;
  grid-template-columns: 112px 86px minmax(0, 1fr);
  gap: 12px;
  align-items: start;
  padding: 10px 12px;
  background: var(--bg);
  border: 1px solid var(--line);
  border-radius: 4px;
}
.segs .when {
  font-size: 11px;
  color: var(--muted);
  padding-top: 2px;
}
.segs .kind {
  justify-self: start;
  padding: 2px 8px;
  border-radius: 3px;
  font-size: 11px;
  border: 1px solid var(--line-2);
  color: var(--paper-2);
}
.segs li.B .kind {
  border-color: var(--hl);
  color: var(--paper);
}
.seg-body {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}
.seg-body b {
  font-weight: 500;
  font-size: 13px;
  color: var(--paper);
}
.seg-body span {
  font-size: 12px;
  line-height: 1.45;
  color: var(--paper-2);
}
.seg-body small {
  font-size: 11px;
  line-height: 1.4;
  color: var(--muted);
}
.plan-notes {
  margin: 0;
  padding-left: 18px;
  color: var(--paper-2);
  font-size: 13px;
  line-height: 1.5;
}
.answer {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px;
  border: 1px solid var(--hl);
  border-radius: 4px;
  background: var(--bg);
}
.answer .acts {
  align-items: center;
}
.answer .hint {
  flex: 1 1 260px;
  margin: 0;
}

/* being made */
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
  height: min(100cqh, 640px);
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
  .bar-row {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
  .bar-no {
    grid-column: 1 / -1;
  }
}

/* the pictures checked per beat */
.frames {
  flex: none;
  display: flex;
  gap: 6px;
  padding: 10px 20px;
  overflow-x: auto;
  border-top: 1px solid var(--line);
  background: var(--bg);
}
.frames figure {
  position: relative;
  flex: none;
  margin: 0;
}
.frames img {
  display: block;
  height: 120px;
  width: auto;
  border: 1px solid var(--line);
  border-radius: 3px;
  background: #000;
}
.frames figcaption {
  position: absolute;
  left: 4px;
  top: 4px;
  padding: 1px 4px;
  border-radius: 2px;
  background: rgb(0 0 0 / 0.65);
  color: var(--paper-2);
  font-size: 10px;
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
.mo-side > .slug {
  margin: 0;
}
.mo-side .hint {
  margin: 0;
}
.mo-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.mo-list button {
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
.mo-list button:hover {
  background: var(--raise);
}
.mo-list button.on {
  border-color: var(--hl);
}
.mo-list b {
  color: var(--paper);
  font-weight: 500;
}
.mo-list .t {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.mo-list .stage-pill {
  justify-self: start;
  grid-column: 1 / 2;
}
.mo-list small {
  justify-self: end;
  font-size: 11px;
}
.slug-rule.sec {
  margin: 12px 0 0;
}
.sent {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.sent .label {
  margin: 4px 0 0;
}
.acts {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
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

/* not room for three columns (a laptop, or the side navigation open): the list and the files go under the stage */
@container motion (max-width: 1400px) {
  .mo-ed {
    grid-template-columns: minmax(320px, 400px) minmax(0, 1fr);
    grid-template-rows: minmax(0, 1.9fr) minmax(200px, 1fr);
    grid-template-areas:
      'brief stage'
      'brief side';
  }
  .mo-side {
    border-left: 0;
    border-top: 1px solid var(--line);
  }
}
</style>
