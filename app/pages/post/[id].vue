<script setup lang="ts">
// The editor: live artboard on the left (drag/zoom the photo, switch templates), inspector on the right
// (headline, type, style, photo, caption, source). Changes save by themselves; "Ekspor" makes the PNG,
// keeps a copy in output/ with the caption, downloads it and copies the caption.
import type { ExportResult } from '~~/shared/api'
import { normalizeTag } from '~~/shared/brand'
import { fullCaption } from '~~/shared/copy'
import { LANGS, langName, postLang } from '~~/shared/copy/lang'
import { exportBaseName } from '~~/shared/files'
import { FONT_FAMILIES, WEIGHT_NAMES, fontWeights, nearestWeight } from '~~/shared/fonts'
import { designImages } from '~~/shared/render/draw'
import { EXPORT_SIZES, exportDims, exportFiles, exportSuffix, exportWidth } from '~~/shared/render/export'
import type { ExportSize } from '~~/shared/render/export'
import type { RenderAssets } from '~~/shared/render/draw'
import { fitKnobs } from '~~/shared/rotation'
import { TEMPLATES, getTemplate } from '~~/shared/templates'
import type { CopyLang, Corner, PostDoc, PostStatus, Side, TextStyle, Tone, VariantKnobs } from '~~/shared/types'

const route = useRoute()
const toast = useToasts()
const { brand, load: loadBrand, save: saveBrand } = useBrand()
const { refresh: refreshStatus, aiReady, status: studio } = useStudioStatus()

const post = ref<PostDoc | null>(null)
const assets = shallowRef<RenderAssets>({ photo: null, logo: null })
const ready = ref(false)
const failed = ref('')
const canvasRef = ref<{ setZoom: (z: number) => void } | null>(null)
const headlineEl = ref<HTMLTextAreaElement | null>(null)
const busy = reactive({ copy: '', variant: '', detect: '', export: false, image: false, remove: false })
const drafts = ref<PostDoc[]>([])

const tpl = computed(() => getTemplate(post.value?.templateId ?? 'klasik'))
const origin = computed(() => post.value?.source.author || hostOf(post.value?.source.url))

// ---------- load ----------

async function open(id: string) {
  ready.value = false
  failed.value = ''
  try {
    const [p, b] = await Promise.all([$fetch<PostDoc>(`/api/posts/${id}`), loadBrand()])
    post.value = p
    await ensureTemplateFonts()
    assets.value = await assetsFor(p, b)
    ready.value = true
    $fetch<PostDoc[]>('/api/posts', { query: { status: 'draft,siap' } })
      .then((l) => {
        drafts.value = l
      })
      .catch(() => undefined)
  } catch (err) {
    post.value = null
    failed.value = apiError(err)
  }
}

watch(
  () => String(route.params.id),
  async (id, old) => {
    if (old) await flushSave()
    open(id)
  },
  { immediate: true },
)

async function reloadAssets() {
  if (post.value && brand.value) assets.value = await assetsFor(post.value, brand.value)
}
watch(() => [post.value?.photo?.mediaId, brand.value?.logo.mediaId, brand.value?.logo.mode, post.value ? designImages(post.value).join(',') : ''], reloadAssets)

useHead(() => ({ title: post.value ? `${plainHeadline(post.value).slice(0, 48) || 'Editor'} · Studio Post` : 'Editor · Studio Post' }))

// ---------- autosave ----------

type Patch = Record<string, unknown>
let pending: { id: string; patch: Patch } | null = null
let timer: ReturnType<typeof setTimeout> | undefined
let saving: Promise<void> = Promise.resolve()
const saveState = ref<'saved' | 'pending' | 'saving' | 'error'>('saved')
const SAVE_TEXT = { saved: 'Tersimpan', pending: 'Menunggu simpan…', saving: 'Menyimpan…', error: 'Gagal menyimpan' }

function queue(patch: Patch) {
  const p = post.value
  if (!p) return
  if (pending && pending.id !== p.id) flushSave()
  pending = { id: p.id, patch: { ...(pending?.patch ?? {}), ...patch } }
  saveState.value = 'pending'
  clearTimeout(timer)
  timer = setTimeout(flushSave, 600)
}

function flushSave(): Promise<void> {
  clearTimeout(timer)
  const job = pending
  pending = null
  if (!job) return saving
  saving = saving.then(async () => {
    saveState.value = 'saving'
    try {
      const saved = await $fetch<PostDoc>(`/api/posts/${job.id}`, { method: 'PUT', body: job.patch })
      if (post.value?.id === saved.id) post.value.updatedAt = saved.updatedAt
      saveState.value = pending ? 'pending' : 'saved'
    } catch (err) {
      saveState.value = 'error'
      toast.err(`Gagal menyimpan: ${apiError(err)}`)
    }
  })
  return saving
}

function onUnload() {
  if (!pending) return
  // last changes when the tab closes
  fetch(`/api/posts/${pending.id}`, { method: 'PUT', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify(pending.patch) })
  pending = null
}

onBeforeRouteLeave(() => flushSave())

// ---------- free editing ("Edit bebas") ----------

const design = createDesignEditor({
  post,
  brand,
  assets,
  save: d => queue({ design: d }),
  // text bound to the post, typed on the canvas, goes to the post's own field
  setBound: (bind, text) => {
    if (bind === 'headline') headline.value = text
    else setField(bind, text)
  },
  reloadAssets,
})
provide(DESIGN_EDITOR, design)
watch(() => post.value?.id, () => design.stop())

const confirm = useConfirmDialog()
async function backToTemplate() {
  if (!await confirm('Kembali ke template? Editan bebas di gambar ini dihapus.', { confirmText: 'Kembali ke template' })) return
  design.reset()
}

// ---------- headline ----------

const headline = computed({
  get: () => post.value?.headline ?? '',
  set: (v: string) => {
    if (!post.value) return
    post.value.headline = v
    queue({ headline: v })
  },
})

function markSelected() {
  const el = headlineEl.value
  if (!el) return
  const { selectionStart: a, selectionEnd: b, value } = el
  if (a === b) {
    toast.info('Blok dulu kata yang mau disorot, lalu klik "Sorot".')
    return
  }
  const sel = value.slice(a, b)
  const next = sel.startsWith('*') && sel.endsWith('*') && sel.length > 1 ? sel.slice(1, -1) : `*${sel.replace(/\*/g, '')}*`
  headline.value = value.slice(0, a) + next + value.slice(b)
  nextTick(() => {
    el.focus()
    el.setSelectionRange(a, a + next.length)
  })
}

// ---------- type and style ----------

const weights = computed(() => (post.value ? fontWeights(post.value.text.font) : []))

function setText(patch: Partial<TextStyle>) {
  if (!post.value) return
  const before = post.value.text
  const next = { ...before, ...patch }
  next.weight = nearestWeight(next.font, next.weight)
  post.value.text = next
  queue({ text: next })
  // in free editing the headline is a layer of its own: it takes the same letters
  const d = post.value.design
  if (!d) return
  for (const l of d.layers) {
    if (l.kind !== 'text' || l.bind !== 'headline') continue
    const k = (next.scale || 1) / (before.scale || 1)
    design.update(l.id, x => (x.kind === 'text'
      ? {
          ...x,
          style: {
            ...x.style,
            font: next.font,
            weight: nearestWeight(next.font, next.weight),
            uppercase: next.uppercase ?? x.style.uppercase,
            maxSize: x.style.maxSize * k,
            minSize: x.style.minSize * k,
          },
        }
      : x))
  }
}

function setKnobs(patch: Partial<VariantKnobs>) {
  if (!post.value) return
  post.value.knobs = { ...post.value.knobs, ...patch }
  queue({ knobs: post.value.knobs })
}

const has = computed(() => {
  const s = tpl.value.space
  return {
    tone: new Set(s.tone).size > 1,
    strip: new Set(s.strip).size > 1,
    logo: new Set(s.logo).size > 1,
    side: new Set(s.side).size > 1,
    panel: !tpl.value.fixedPanel,
    label: !!tpl.value.usesLabel,
  }
})

const swatches = computed(() => {
  const list = [...(brand.value?.palette ?? [])]
  const cur = post.value?.knobs.accent
  if (cur && !list.some(c => c.toLowerCase() === cur.toLowerCase())) list.push(cur)
  return list
})

function setField(field: 'label' | 'credit', v: string) {
  if (!post.value) return
  post.value[field] = v
  queue({ [field]: v })
}

// ---------- photo ----------

function onPhoto(patch: { focus: { x: number; y: number }; zoom?: number }) {
  const ph = post.value?.photo
  if (!ph) return
  ph.focus = patch.focus
  if (patch.zoom !== undefined) ph.zoom = patch.zoom
  queue({ photo: { focus: ph.focus, zoom: ph.zoom } })
}

async function detect(mode: 'auto' | 'full' | 'focus') {
  if (!post.value?.photo || busy.detect) return
  await flushSave()
  busy.detect = mode
  try {
    post.value = await $fetch<PostDoc>(`/api/posts/${post.value.id}/detect`, { method: 'POST', body: { mode } })
    toast.ok(mode === 'full' ? 'Memakai gambar utuh.' : mode === 'auto' ? 'Area foto dideteksi ulang.' : 'Foto dipusatkan ke objek.')
  } catch (err) {
    toast.err(apiError(err))
  } finally {
    busy.detect = ''
  }
}

const regionText = computed(() => {
  const ph = post.value?.photo
  if (!ph) return ''
  const r = ph.region
  const whole = r.w >= ph.width - 1 && r.h >= ph.height - 1
  return whole ? `Gambar utuh, ${ph.width}×${ph.height} px` : `Area foto ${r.w}×${r.h} px dari gambar ${ph.width}×${ph.height}`
})

// ---------- templates ----------

const strip = computed(() => {
  const p = post.value
  if (!p) return []
  return TEMPLATES.map(t => ({
    t,
    on: brand.value?.templates[t.id]?.enabled !== false,
    // the strip shows the templates themselves, not the free edit
    doc: { ...p, design: null, templateId: t.id, knobs: t.id === p.templateId ? p.knobs : fitKnobs(t.id, p.knobs, p.seed) },
  }))
})

async function variant(mode: 'next' | 'knobs' | 'template', templateId?: string) {
  if (!post.value || busy.variant) return
  if (mode === 'template' && templateId === post.value.templateId) return
  if (post.value.design && !await confirm('Ganti tampilan? Editan bebas di gambar ini dihapus dan gambar memakai template lagi.')) return
  design.stop()
  await flushSave()
  busy.variant = mode === 'template' ? (templateId as string) : mode
  try {
    post.value = await $fetch<PostDoc>(`/api/posts/${post.value.id}/variant`, { method: 'POST', body: { mode, templateId } })
  } catch (err) {
    toast.err(apiError(err))
  } finally {
    busy.variant = ''
  }
}

// ---------- copy ----------

async function recopy(mode: 'offline' | 'ai', part: 'all' | 'headlines' | 'caption') {
  if (!post.value || busy.copy) return
  await flushSave()
  busy.copy = `${mode}-${part}`
  try {
    post.value = await $fetch<PostDoc>(`/api/posts/${post.value.id}/copy`, { method: 'POST', body: { mode, part } })
    if (mode === 'ai') toast.ok(`Ditulis ulang oleh ${studio.value?.ai.label || 'AI'}.`)
  } catch (err) {
    toast.err(apiError(err))
  } finally {
    busy.copy = ''
  }
}

// ---------- language (ID / EN) ----------

const langLabel = (l: CopyLang) => LANGS.find(x => x.id === l)?.label ?? l

/** Ready when shown, or already written (it waits in `alt`); otherwise the AI has to write it. */
function langTitle(l: CopyLang): string {
  const p = post.value
  if (!p) return ''
  if (postLang(p) === l) return `Judul & caption sekarang: ${langLabel(l)}`
  if (p.alt?.lang === l) return `Tampilkan versi ${langLabel(l)} (sudah ditulis, editanmu tetap ada)`
  return aiReady.value ? `Tulis versi ${langLabel(l)} dengan ${studio.value?.ai.label}` : `Versi ${langLabel(l)} butuh AI: lihat Pengaturan`
}

async function setLang(l: CopyLang) {
  const p = post.value
  if (!p || busy.copy || postLang(p) === l) return
  const ready = p.alt?.lang === l
  await flushSave()
  busy.copy = `lang-${l}`
  try {
    post.value = await $fetch<PostDoc>(`/api/posts/${p.id}/lang`, { method: 'POST', body: { lang: l } })
    if (!ready) toast.ok(l === 'id' ? 'Judul & caption ditulis dalam bahasa Indonesia santai.' : 'Judul & caption ditulis dalam bahasa Inggris.')
  } catch (err) {
    toast.err(apiError(err))
  } finally {
    busy.copy = ''
  }
}

// ---------- translating a title and description pasted from another page ----------

const tr = reactive({ title: '', description: '', lang: 'id' as CopyLang, info: '' })

// another post: empty boxes, in the language that post is in
watch(
  () => post.value?.id,
  () => {
    tr.title = ''
    tr.description = ''
    tr.info = ''
    tr.lang = post.value ? postLang(post.value) : 'id'
  },
)

const trFilled = computed(() => !!(tr.title.trim() || tr.description.trim()))
const sourceText = computed(() => [post.value?.source.text, post.value?.source.ocr].map(s => s?.trim()).filter(Boolean).join('\n\n'))

async function translate() {
  const p = post.value
  if (!p || busy.copy || !trFilled.value) return
  if (!aiReady.value) {
    toast.err('Terjemahan butuh AI: nyalakan dulu di Pengaturan → Penulis AI.')
    return
  }
  await flushSave()
  busy.copy = 'translate'
  try {
    const r = await $fetch<{ post: PostDoc; from: string; by: string }>(`/api/posts/${p.id}/translate`, {
      method: 'POST',
      body: { title: tr.title, description: tr.description, lang: tr.lang },
    })
    post.value = r.post
    tr.info = `${r.from ? `Dari bahasa ${r.from}` : 'Diterjemahkan'} · ${r.by}`
    toast.ok(`Diterjemahkan ke bahasa ${langName(tr.lang)}. Pilihan judulnya ada di bagian 01.`)
  } catch (err) {
    toast.err(apiError(err))
  } finally {
    busy.copy = ''
  }
}

const caption = computed({
  get: () => post.value?.caption ?? '',
  set: (v: string) => {
    if (!post.value) return
    post.value.caption = v
    queue({ caption: v })
  },
})

const tagDraft = ref('')
watch(
  () => post.value?.hashtags.join(' '),
  (v) => {
    tagDraft.value = v ?? ''
  },
  { immediate: true },
)
function commitTags() {
  if (!post.value) return
  const tags = [...new Set(tagDraft.value.split(/[\s,]+/).map(normalizeTag).filter(Boolean))]
  post.value.hashtags = tags
  tagDraft.value = tags.join(' ')
  queue({ hashtags: tags })
}

function setSource(field: 'ocr' | 'text', v: string) {
  if (!post.value) return
  post.value.source = { ...post.value.source, [field]: v }
  queue({ source: { ocr: post.value.source.ocr ?? '', text: post.value.source.text ?? '' } })
}

// ---------- status, export, clipboard ----------

const STATUSES: PostStatus[] = ['draft', 'siap', 'diekspor', 'diunggah']

function setStatus(s: PostStatus) {
  if (!post.value) return
  post.value.status = s
  queue({ status: s })
  refreshStatus()
}

const fileBase = computed(() => (post.value && brand.value ? exportBaseName(brand.value.pageName, post.value.headline, post.value.id) : 'post'))

// the sizes an export makes (HD, 4K or both), kept in the brand settings
const exportSize = computed<ExportSize>(() => brand.value?.exportSize ?? 'both')
async function setExportSize(size: ExportSize) {
  if (!brand.value || brand.value.exportSize === size) return
  await saveBrand({ ...brand.value, exportSize: size }).catch(err => toast.err(apiError(err)))
}
const exportNote = computed(() => {
  const t = post.value ? getTemplate(post.value.templateId).size : { w: 1080, h: 1350 }
  return exportFiles(exportSize.value).map(f => `${f === '4k' ? '4K' : 'HD'} ${exportDims(f, t)}`).join(' + ')
})

async function exportPost() {
  if (!post.value || !brand.value || busy.export || !ready.value) return
  busy.export = true
  try {
    await flushSave()
    const files = await exportPostFiles<ExportResult>(post.value, brand.value, assets.value, exportSize.value)
    const last = files[files.length - 1]
    if (!last) return
    post.value.status = last.res.post.status
    post.value.exportedFile = last.res.post.exportedFile
    for (const f of files) downloadBlob(f.blob, `${fileBase.value}${exportSuffix(f.file)}.png`)
    const copied = await copyText(last.res.caption)
    const what = files.map(f => (f.file === '4k' ? '4K' : 'HD')).join(' + ')
    toast.ok(copied ? `Beres: PNG ${what} terunduh & tersimpan di output/, caption sudah tersalin. Tinggal upload.` : `PNG ${what} terunduh & tersimpan di output/.`, {
      label: 'Buka folder',
      run: () => openOutput(last.res.relative),
    })
    refreshStatus()
  } catch (err) {
    toast.err(apiError(err))
  } finally {
    busy.export = false
  }
}

async function copyCaption() {
  if (!post.value) return
  if (await copyText(fullCaption(post.value))) toast.ok('Caption + hashtag tersalin.')
  else toast.err('Browser menolak menyalin. Blok teks caption lalu Ctrl+C.')
}

async function copyPicture() {
  if (!post.value || !brand.value || busy.image) return
  busy.image = true
  try {
    // the sharpest size the export makes
    const file = exportFiles(exportSize.value).includes('4k') ? '4k' : 'hd'
    const ok = await copyImage(renderPostBlob(post.value, brand.value, assets.value, exportWidth(file, getTemplate(post.value.templateId).size)))
    if (ok) toast.ok('Gambar tersalin. Tempel (Ctrl+V) di kotak postingan Facebook.')
    else toast.err('Browser ini tidak bisa menyalin gambar; pakai Ekspor.')
  } finally {
    busy.image = false
  }
}

async function openOutput(file?: string) {
  try {
    await $fetch('/api/open-output', { method: 'POST', body: { file } })
  } catch (err) {
    toast.err(apiError(err))
  }
}

const nextDraft = computed(() => {
  const list = drafts.value
  const i = list.findIndex(p => p.id === post.value?.id)
  const rest = list.filter(p => p.id !== post.value?.id)
  return (i >= 0 ? list[i + 1] : undefined) ?? rest[0] ?? null
})

async function removePost() {
  if (!post.value || busy.remove) return
  if (!await confirm('Hapus post ini? Foto yang diimpor ikut dihapus dari data/. File di output/ tetap ada.', { confirmText: 'Hapus post', destructive: true })) return
  busy.remove = true
  pending = null
  clearTimeout(timer)
  try {
    await $fetch(`/api/posts/${post.value.id}`, { method: 'DELETE' })
    toast.info('Post dihapus.')
    refreshStatus()
    await navigateTo(nextDraft.value ? `/post/${nextDraft.value.id}` : '/')
  } catch (err) {
    toast.err(apiError(err))
  } finally {
    busy.remove = false
  }
}

// ---------- keys ----------

function onKey(e: KeyboardEvent) {
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
    e.preventDefault()
    exportPost()
    return
  }
  // free editing has keys of its own (DesignOverlay)
  if (design.active.value) return
  if (e.ctrlKey || e.metaKey || e.altKey) return
  const t = e.target as HTMLElement | null
  if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return
  if (e.key === 'e' || e.key === 'E') {
    e.preventDefault()
    design.start()
  } else if (e.key === 'r' || e.key === 'R') {
    e.preventDefault()
    variant('next')
  } else if (e.key === 'v' || e.key === 'V') {
    e.preventDefault()
    variant('knobs')
  }
}

onMounted(() => {
  window.addEventListener('keydown', onKey)
  window.addEventListener('beforeunload', onUnload)
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey)
  window.removeEventListener('beforeunload', onUnload)
  flushSave()
})

const corner = (c: Corner) => (c === 'tl' ? 'Kiri' : 'Kanan')
const sideName = (s: Side) => (s === 'left' ? 'Kiri' : 'Kanan')
const toneName = (t: Tone) => (t === 'light' ? 'Terang' : 'Gelap')
</script>

<template>
  <div v-if="post && brand" class="ed">
    <!-- ======== artboard column ======== -->
    <section class="col">
      <header class="ed-head">
        <div class="grow ed-title">
          <p class="slug">
            {{ post.source.kind === 'link' ? 'Dari link' : post.source.kind === 'paste' ? 'Ditempel' : 'Upload' }}<template v-if="origin"> · {{ origin }}</template> · {{ timeAgo(post.createdAt) }}
            <span v-if="post.copyMode === 'ai'" class="chip ai">AI</span>
            <span v-if="post.translatedFrom" class="chip" :title="`Judul dan caption adalah terjemahan dari teks sumber berbahasa ${post.translatedFrom}`">terjemahan · {{ post.translatedFrom }}</span>
          </p>
          <h1>{{ plainHeadline(post) || 'Post tanpa judul' }}</h1>
        </div>
        <span class="save mono" :class="saveState"><span class="pip" />{{ SAVE_TEXT[saveState] }}</span>
        <NuxtLink v-if="nextDraft" :to="`/post/${nextDraft.id}`" class="btn sm" title="Draf berikutnya di antrean">
          Berikutnya <UiIcon name="arrow" :size="15" />
        </NuxtLink>
      </header>

      <PostCanvas
        ref="canvasRef"
        class="ed-canvas"
        :post="post"
        :brand="brand"
        :assets="assets"
        :ready="ready"
        :editing="design.active.value"
        @photo="onPhoto"
        @recenter="detect('focus')"
        @blank="design.selected.value = null; design.cropping.value = null"
      >
        <template #top>
          <DesignToolbar v-if="design.active.value" />
          <button v-else type="button" class="btn sm edit-btn" :disabled="!ready" title="Edit bebas seperti di Canva: geser, ubah ukuran, putar, warnai, tambah teks/bentuk/gambar" @click="design.start()">
            <UiIcon name="pen" :size="15" /> Edit<template v-if="post.design"> lagi</template> <kbd>E</kbd>
          </button>
        </template>
        <template #overlay="{ scale }">
          <DesignOverlay v-if="design.active.value" :scale="scale" />
        </template>
      </PostCanvas>

      <footer class="strip">
        <div class="thumbs" role="listbox" aria-label="Template">
          <button
            v-for="s in strip"
            :key="s.t.id"
            class="th"
            :class="{ on: s.t.id === post.templateId, off: !s.on, wait: busy.variant === s.t.id }"
            role="option"
            :aria-selected="s.t.id === post.templateId"
            :title="`${s.t.name}: ${s.t.blurb}${s.on ? '' : ' (tidak ikut rotasi)'}`"
            @click="variant('template', s.t.id)"
          >
            <MiniRender :doc="s.doc" :brand="brand" :width="64" />
            <span class="mono">{{ s.t.name }}</span>
          </button>
        </div>
        <div class="strip-actions">
          <button class="btn sm" :disabled="!!busy.variant" title="Template berikutnya menurut rotasi" @click="variant('next')">
            <UiIcon name="shuffle" :size="15" :class="{ spin: busy.variant === 'next' }" /> Template lain <kbd>R</kbd>
          </button>
          <button class="btn sm" :disabled="!!busy.variant" title="Warna, posisi logo, ukuran panel lain" @click="variant('knobs')">
            <UiIcon name="dice" :size="15" :class="{ spin: busy.variant === 'knobs' }" /> Variasi <kbd>V</kbd>
          </button>
        </div>
      </footer>
    </section>

    <!-- ======== inspector ======== -->
    <aside class="insp">
      <div class="insp-scroll">
        <InspectorSection v-if="design.active.value" n="00" title="Edit bebas">
          <DesignPanel />
        </InspectorSection>

        <InspectorSection n="01" title="Judul di gambar">
          <template #aside>
            <div class="seg lang" role="group" aria-label="Bahasa judul dan caption">
              <button
                v-for="l in LANGS"
                :key="l.id"
                type="button"
                :class="{ on: postLang(post) === l.id, wait: busy.copy === `lang-${l.id}` }"
                :disabled="!!busy.copy || (postLang(post) !== l.id && post.alt?.lang !== l.id && !aiReady)"
                :title="langTitle(l.id)"
                :aria-pressed="postLang(post) === l.id"
                @click="setLang(l.id)"
              >
                {{ l.short }}
              </button>
            </div>
          </template>
          <ul v-if="post.headlineOptions.length" class="opts">
            <li v-for="(h, i) in post.headlineOptions" :key="i">
              <button class="opt" :class="{ on: h === post.headline }" @click="headline = h">
                <span class="opt-n mono">{{ String(i + 1).padStart(2, '0') }}</span>
                <HeadlineText :text="h" />
              </button>
            </li>
          </ul>
          <label class="label" for="hl">Edit judul</label>
          <textarea id="hl" ref="headlineEl" v-model="headline" class="area headline-in" rows="3" spellcheck="false" />
          <div class="row wrap tools">
            <button class="btn sm" title="Blok kata di kotak judul, lalu klik" @click="markSelected"><UiIcon name="type" :size="15" /> Sorot</button>
            <button class="btn sm" :disabled="!!busy.copy" @click="recopy('offline', 'headlines')">
              <UiIcon name="refresh" :size="15" :class="{ spin: busy.copy === 'offline-headlines' }" /> Judul lain
            </button>
            <button
              class="btn sm ai-btn"
              :disabled="!!busy.copy || !aiReady"
              :title="aiReady ? `Tulis ulang judul & caption dengan ${studio?.ai.label} (${studio?.ai.model})` : 'AI belum aktif: lihat Pengaturan'"
              @click="recopy('ai', 'all')"
            >
              <UiIcon :name="busy.copy === 'ai-all' ? 'refresh' : 'pen'" :size="15" :class="{ spin: busy.copy === 'ai-all' }" /> Tulis AI
            </button>
          </div>
          <p class="hint">Apit kata dengan <code>*bintang*</code> untuk diwarnai. Enter = pindah baris di gambar.</p>
        </InspectorSection>

        <InspectorSection n="02" title="Huruf">
          <div class="fonts">
            <button
              v-for="f in FONT_FAMILIES"
              :key="f.family"
              class="font-tile"
              :class="{ on: post.text.font === f.family }"
              :style="{ fontFamily: `'${f.family}'`, fontWeight: nearestWeight(f.family, post.text.weight) }"
              :title="f.note || f.label"
              @click="setText({ font: f.family })"
            >
              Aa<span class="mono">{{ f.label }}</span>
            </button>
          </div>
          <label class="label">Ketebalan</label>
          <div class="seg weights">
            <button v-for="w in weights" :key="w" :class="{ on: post.text.weight === w }" :title="WEIGHT_NAMES[w]" @click="setText({ weight: w })">{{ w }}</button>
          </div>
          <p class="hint">{{ WEIGHT_NAMES[post.text.weight] }}. "Montserrat Bold" di Canva setebal Montserrat 900 di sini.</p>
          <div class="two">
            <div>
              <label class="label">Ukuran <span class="val">{{ Math.round(post.text.scale * 100) }}%</span></label>
              <input type="range" min="0.7" max="1.3" step="0.01" :value="post.text.scale" @input="setText({ scale: Number(($event.target as HTMLInputElement).value) })">
            </div>
            <div>
              <label class="label">Huruf besar</label>
              <div class="seg">
                <button :class="{ on: post.text.uppercase === null }" @click="setText({ uppercase: null })">Auto</button>
                <button :class="{ on: post.text.uppercase === true }" @click="setText({ uppercase: true })">AA</button>
                <button :class="{ on: post.text.uppercase === false }" @click="setText({ uppercase: false })">Aa</button>
              </div>
            </div>
          </div>
        </InspectorSection>

        <InspectorSection n="03" title="Gaya">
          <div v-if="post.design" class="free-note">
            <p>Gambar ini memakai <b>edit bebas</b>: warna, posisi, dan ukuran diatur langsung di kanvas. Pengaturan di bawah berlaku untuk template.</p>
            <div class="row wrap tools">
              <button v-if="!design.active.value" class="btn sm" @click="design.start()"><UiIcon name="pen" :size="14" /> Lanjut edit</button>
              <button class="btn sm ghost" @click="backToTemplate">Kembali ke template</button>
            </div>
          </div>
          <label class="label">Warna aksen</label>
          <div class="swatches">
            <button
              v-for="c in swatches"
              :key="c"
              class="sw"
              :class="{ on: c.toLowerCase() === post.knobs.accent.toLowerCase() }"
              :style="{ background: c }"
              :title="c"
              @click="setKnobs({ accent: c })"
            />
            <label class="sw custom" title="Warna lain">
              <UiIcon name="plus" :size="14" />
              <input type="color" :value="post.knobs.accent" @change="setKnobs({ accent: ($event.target as HTMLInputElement).value })">
            </label>
          </div>
          <label class="switch row-gap">
            <input type="checkbox" :checked="post.knobs.highlight" @change="setKnobs({ highlight: ($event.target as HTMLInputElement).checked })">
            Warnai kata yang ditandai *bintang*
          </label>
          <div v-if="has.panel">
            <label class="label">Ukuran panel <span class="val">{{ Math.round(post.knobs.panel * 100) }}</span></label>
            <input type="range" min="0" max="1" step="0.01" :value="post.knobs.panel" @input="setKnobs({ panel: Number(($event.target as HTMLInputElement).value) })">
          </div>
          <div class="two">
            <div v-if="has.tone">
              <label class="label">Panel</label>
              <div class="seg">
                <button v-for="t in ['light', 'dark'] as Tone[]" :key="t" :class="{ on: post.knobs.tone === t }" @click="setKnobs({ tone: t })">{{ toneName(t) }}</button>
              </div>
            </div>
            <div v-if="has.logo">
              <label class="label">Logo</label>
              <div class="seg">
                <button v-for="c in ['tl', 'tr'] as Corner[]" :key="c" :class="{ on: post.knobs.logo === c }" @click="setKnobs({ logo: c })">{{ corner(c) }}</button>
              </div>
            </div>
            <div v-if="has.side">
              <label class="label">Alamat halaman</label>
              <div class="seg">
                <button v-for="s in ['left', 'right'] as Side[]" :key="s" :class="{ on: post.knobs.side === s }" @click="setKnobs({ side: s })">{{ sideName(s) }}</button>
              </div>
            </div>
          </div>
          <label v-if="has.strip" class="switch row-gap">
            <input type="checkbox" :checked="post.knobs.strip" @change="setKnobs({ strip: ($event.target as HTMLInputElement).checked })">
            Garis foto tipis di bawah panel
          </label>
          <div v-if="has.label">
            <label class="label" for="lbl">Label kategori</label>
            <input id="lbl" class="field" :value="post.label" maxlength="18" @input="setField('label', ($event.target as HTMLInputElement).value)">
          </div>
          <div>
            <label class="label" for="crd">Kredit foto <span class="muted">(kosong = tidak tampil)</span></label>
            <input id="crd" class="field" :value="post.credit" placeholder="contoh: Foto: Nama Sumber" @input="setField('credit', ($event.target as HTMLInputElement).value)">
          </div>
        </InspectorSection>

        <InspectorSection n="04" title="Foto">
          <template v-if="post.photo">
            <label class="label">Zoom <span class="val">{{ (post.photo.zoom || 1).toFixed(2) }}×</span></label>
            <input type="range" min="1" max="4" step="0.01" :value="post.photo.zoom || 1" @input="canvasRef?.setZoom(Number(($event.target as HTMLInputElement).value))">
            <p class="hint">Seret foto di pratinjau untuk menggeser, scroll untuk zoom, klik dua kali untuk memusatkan.</p>
            <div class="row wrap tools">
              <button class="btn sm" :disabled="!!busy.detect" @click="detect('focus')"><UiIcon name="crosshair" :size="15" :class="{ spin: busy.detect === 'focus' }" /> Pusatkan</button>
              <button class="btn sm" :disabled="!!busy.detect" title="Cari lagi batas foto (memotong panel teks dan bingkai)" @click="detect('auto')">
                <UiIcon name="scan" :size="15" :class="{ spin: busy.detect === 'auto' }" /> Deteksi ulang
              </button>
              <button class="btn sm" :disabled="!!busy.detect" title="Pakai seluruh gambar tanpa potongan" @click="detect('full')">
                <UiIcon name="expand" :size="15" :class="{ spin: busy.detect === 'full' }" /> Gambar utuh
              </button>
            </div>
            <p class="hint mono small">{{ regionText }}</p>
          </template>
          <p v-else class="hint">Post ini tidak punya foto.</p>
        </InspectorSection>

        <InspectorSection n="05" title="Caption">
          <template #aside>
            <span class="mono lang-tag" title="Bahasa caption ikut pilihan ID/EN di bagian Judul">{{ postLang(post).toUpperCase() }}</span>
          </template>
          <textarea v-model="caption" class="area caption-in" rows="7" />
          <label class="label" for="tags">Hashtag</label>
          <input id="tags" v-model="tagDraft" class="field mono" spellcheck="false" @blur="commitTags" @keydown.enter.prevent="commitTags">
          <div class="row wrap tools">
            <button class="btn sm" :disabled="!!busy.copy" @click="recopy('offline', 'caption')">
              <UiIcon name="refresh" :size="15" :class="{ spin: busy.copy === 'offline-caption' }" /> Caption lain
            </button>
            <button
              class="btn sm ai-btn"
              :disabled="!!busy.copy || !aiReady"
              :title="aiReady ? `Tulis ulang caption dengan ${studio?.ai.label} (${studio?.ai.model})` : 'AI belum aktif: lihat Pengaturan'"
              @click="recopy('ai', 'caption')"
            >
              <UiIcon :name="busy.copy === 'ai-caption' ? 'refresh' : 'pen'" :size="15" :class="{ spin: busy.copy === 'ai-caption' }" /> Tulis AI
            </button>
            <button class="btn sm" @click="copyCaption"><UiIcon name="copy" :size="15" /> Salin</button>
          </div>
        </InspectorSection>

        <InspectorSection n="06" title="Terjemahkan">
          <template #aside>
            <span class="mono lang-tag" title="Diterjemahkan oleh AI">AI</span>
          </template>
          <p class="hint tr-lead">Tempel judul dan deskripsi dari halaman lain, bahasa apa saja. AI menerjemahkannya jadi judul dan caption yang enak dibaca; isinya tetap sama.</p>
          <label class="label" for="tr-title">Judul asli</label>
          <textarea
            id="tr-title"
            v-model="tr.title"
            class="area small-area"
            rows="2"
            maxlength="600"
            spellcheck="false"
            placeholder="contoh: Couple in China holds wedding party with 200 rescue dogs"
            @keydown.ctrl.enter.stop.prevent="translate"
            @keydown.meta.enter.stop.prevent="translate"
          />
          <label class="label" for="tr-desc">Deskripsi asli</label>
          <textarea
            id="tr-desc"
            v-model="tr.description"
            class="area small-area"
            rows="5"
            maxlength="6000"
            spellcheck="false"
            placeholder="Tempel deskripsi atau caption aslinya di sini"
            @keydown.ctrl.enter.stop.prevent="translate"
            @keydown.meta.enter.stop.prevent="translate"
          />
          <label class="label">Terjemahkan ke</label>
          <div class="seg tr-langs" role="radiogroup" aria-label="Bahasa tujuan">
            <button v-for="l in LANGS" :key="l.id" type="button" role="radio" :aria-checked="tr.lang === l.id" :class="{ on: tr.lang === l.id }" @click="tr.lang = l.id">{{ l.label }}</button>
          </div>
          <div class="row wrap tools">
            <button
              class="btn sm ai-btn"
              :disabled="!!busy.copy || !aiReady || !trFilled"
              :title="aiReady ? `Terjemahkan dengan ${studio?.ai.label} (${studio?.ai.model}) · Ctrl+Enter` : 'AI belum aktif: lihat Pengaturan'"
              @click="translate"
            >
              <UiIcon name="translate" :size="15" :class="{ pulse: busy.copy === 'translate' }" /> {{ busy.copy === 'translate' ? 'Menerjemahkan…' : 'Terjemahkan' }}
            </button>
            <button v-if="sourceText && !trFilled" class="btn sm" title="Isi deskripsi dengan teks sumber post ini" @click="tr.description = sourceText">
              <UiIcon name="copy" :size="15" /> Ambil dari sumber
            </button>
            <button v-if="trFilled" class="btn sm ghost" :disabled="busy.copy === 'translate'" @click="tr.title = ''; tr.description = ''">Kosongkan</button>
          </div>
          <p v-if="tr.info" class="hint mono small">{{ tr.info }}</p>
          <p class="hint">Hasilnya mengganti judul dan caption di atas, sekalian dalam bahasa Indonesia dan Inggris, jadi tombol ID/EN tinggal pindah.</p>
        </InspectorSection>

        <InspectorSection n="07" title="Sumber" :open="false">
          <p v-if="post.source.url" class="src-link">
            <a :href="post.source.url" target="_blank" rel="noopener noreferrer">{{ hostOf(post.source.url) }} <UiIcon name="external" :size="13" /></a>
            <span v-if="post.source.author" class="muted"> · {{ post.source.author }}</span>
          </p>
          <label class="label" for="ocr">Teks terbaca di gambar (OCR)</label>
          <textarea id="ocr" class="area small-area" rows="3" :value="post.source.ocr ?? ''" placeholder="(tidak ada panel teks)" @input="setSource('ocr', ($event.target as HTMLTextAreaElement).value)" />
          <label class="label" for="srct">Teks postingan</label>
          <textarea id="srct" class="area small-area" rows="3" :value="post.source.text ?? ''" placeholder="Tempel teks postingan aslinya di sini kalau kosong" @input="setSource('text', ($event.target as HTMLTextAreaElement).value)" />
          <p class="hint">Perbaiki teks di atas kalau salah baca, lalu klik "Judul lain" atau "Caption lain".</p>
          <ul v-if="post.notes.length" class="notes">
            <li v-for="(n, i) in post.notes" :key="i" class="mono">{{ n }}</li>
          </ul>
        </InspectorSection>
      </div>

      <div class="insp-actions">
        <div class="seg status-seg" role="radiogroup" aria-label="Status">
          <button v-for="s in STATUSES" :key="s" :class="{ on: post.status === s }" role="radio" :aria-checked="post.status === s" @click="setStatus(s)">{{ STATUS_LABEL[s] }}</button>
        </div>
        <div class="seg size-seg" role="radiogroup" aria-label="Ukuran ekspor">
          <button v-for="s in EXPORT_SIZES" :key="s.id" v-tip="s.hint" type="button" role="radio" :aria-checked="exportSize === s.id" :class="{ on: exportSize === s.id }" @click="setExportSize(s.id)">{{ s.label }}</button>
        </div>
        <button v-tip="exportNote" class="btn primary lg block" :disabled="busy.export || !ready" @click="exportPost">
          <UiIcon :name="busy.export ? 'refresh' : 'download'" :size="18" :class="{ spin: busy.export }" />
          Ekspor PNG + salin caption
          <kbd class="kbd-dark">Ctrl ↵</kbd>
        </button>
        <div class="row">
          <button class="btn sm grow" @click="copyCaption"><UiIcon name="copy" :size="15" /> Caption</button>
          <button class="btn sm grow" :disabled="busy.image" @click="copyPicture"><UiIcon name="image" :size="15" /> Salin gambar</button>
          <button class="btn sm icon danger" title="Hapus post" :disabled="busy.remove" @click="removePost"><UiIcon name="trash" :size="15" /></button>
        </div>
        <p v-if="post.exportedFile" class="exported mono" :title="`output/${post.exportedFile}`">
          <UiIcon name="check" :size="13" />
          <span class="path">output/{{ post.exportedFile }}</span>
          <button class="linkish" @click="openOutput(post.exportedFile)">tampilkan</button>
        </p>
      </div>
    </aside>
  </div>

  <div v-else-if="failed" class="page">
    <p class="slug">Editor</p>
    <h1 class="display page-title">Post tidak bisa dibuka</h1>
    <p class="page-sub">{{ failed }}</p>
    <NuxtLink to="/" class="btn primary" style="margin-top: 24px"><UiIcon name="back" :size="16" /> Kembali ke Studio</NuxtLink>
  </div>

  <div v-else class="ed-wait lighttable"><span class="busy-line" /></div>
</template>

<style scoped>
.ed {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr) 420px;
}
/* the messages sit at the board's lower right, above its zoom bar: in the window's corner they would cover the
   export buttons at the foot of the inspector right after an export */
:global(.shell:has(.ed .insp)) {
  --toast-right: 444px;
  --toast-bottom: 200px;
}
.col {
  display: grid;
  /* the one column track must not grow to the long headline's width (nowrap), or the stage spills over the inspector */
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: auto minmax(0, 1fr) auto;
  min-width: 0;
  border-right: 1px solid var(--line);
}
.ed-head {
  display: flex;
  align-items: center;
  gap: 16px;
  min-width: 0;
  padding: 14px 24px 12px;
  border-bottom: 1px solid var(--line);
}
.ed-title {
  min-width: 0;
}
.ed-title .slug {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
}
.ed-title h1 {
  margin: 4px 0 0;
  font-size: 20px;
  font-weight: 500;
  letter-spacing: -0.01em;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.save {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: var(--muted);
  white-space: nowrap;
}
.save .pip {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--green);
}
.save.pending .pip,
.save.saving .pip {
  background: var(--hl);
  animation: blink 0.8s steps(2) infinite;
}
.save.error {
  color: var(--red);
}
.save.error .pip {
  background: var(--red);
}
.ed-canvas {
  min-height: 0;
}
.strip {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 12px 20px;
  border-top: 1px solid var(--line);
  background: var(--bg);
}
.thumbs {
  display: flex;
  gap: 12px;
  overflow-x: auto;
  flex: 1;
  min-width: 0;
  padding: 4px 2px 2px;
}
.th {
  flex: none;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 0;
  border: 0;
  background: transparent;
  cursor: pointer;
  color: var(--muted);
}
.th :deep(canvas) {
  outline: 1px solid var(--line-2);
  outline-offset: 2px;
  transition: outline-color 0.15s, transform 0.2s var(--ease);
}
.th:hover :deep(canvas) {
  outline-color: var(--paper-2);
  transform: translateY(-2px);
}
.th.on :deep(canvas) {
  outline: 2px solid var(--hl);
}
.th.on {
  color: var(--paper);
}
.th.off {
  opacity: 0.45;
}
.th.wait :deep(canvas) {
  animation: blink 0.7s steps(2) infinite;
}
.th .mono {
  font-size: 11px;
  max-width: 72px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.strip-actions {
  display: flex;
  flex-direction: column;
  gap: 8px;
  flex: none;
}
.strip-actions kbd {
  margin-left: 2px;
}

/* inspector */
.insp {
  display: flex;
  flex-direction: column;
  min-height: 0;
  background: var(--panel);
}
.insp-scroll {
  flex: 1;
  overflow-y: auto;
  min-height: 0;
}
.insp-scroll :deep(.body) > * + * {
  margin-top: 12px;
}
.opts {
  list-style: none;
  margin: 0 0 4px;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.opt {
  display: flex;
  gap: 12px;
  width: 100%;
  text-align: left;
  padding: 8px 12px;
  border: 1px solid var(--line);
  border-radius: 3px;
  background: var(--bg-deep);
  color: var(--paper-2);
  font-size: 14px;
  line-height: 20px;
  cursor: pointer;
  transition: border-color 0.15s var(--ease), color 0.15s var(--ease);
}
.opt:hover {
  border-color: var(--line-2);
  color: var(--paper);
}
.opt.on {
  border-color: var(--hl);
  color: var(--paper);
  background: #1d1b12;
}
.opt-n {
  font-size: 11px;
  color: var(--muted);
  padding-top: 2px;
}
.opt.on .opt-n {
  color: var(--paper-2);
}
.headline-in {
  font-weight: 500;
  font-size: 15px;
  min-height: 92px;
}
.caption-in {
  font-size: 14px;
  min-height: 150px;
}
.small-area {
  font-size: 13px;
  min-height: 64px;
}
.tools {
  gap: 8px;
}
.hint code {
  font-family: var(--mono);
  color: var(--paper-2);
}
.hint.small {
  font-size: 11px;
}
.seg.lang > button {
  height: 24px;
  padding: 0 8px;
  font: 500 11px/1 var(--mono);
  letter-spacing: 0;
}
.seg.lang > button.wait {
  animation: blink 0.7s steps(2) infinite;
}
.lang-tag {
  font-size: 11px;
  color: var(--muted);
}
.tr-lead {
  margin: 0 0 4px;
}
/* floating over the canvas: the off-white of the ramp, a soft neutral shadow */
.edit-btn {
  background: var(--paper);
  border-color: var(--paper);
  color: var(--bg);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.4);
}
.edit-btn:hover:not(:disabled) {
  background: #fff;
  border-color: #fff;
}
.edit-btn kbd {
  background: rgba(17, 17, 15, 0.08);
  color: var(--bg);
  border-color: rgba(17, 17, 15, 0.2);
}
.free-note {
  margin: 0 0 12px;
  padding: 12px;
  border: 1px solid var(--line-2);
  border-radius: 4px;
  background: var(--panel-2);
  font-size: 13px;
  color: var(--paper-2);
}
.free-note p {
  margin: 0 0 8px;
}
.free-note b {
  color: var(--paper);
}
.tr-langs {
  display: flex;
  width: 100%;
}
.tr-langs > button {
  flex: 1;
}
.pulse {
  animation: blink 1s ease-in-out infinite;
}
.fonts {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 6px;
}
.font-tile {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
  padding: 8px;
  border: 1px solid var(--line);
  border-radius: 3px;
  background: var(--bg-deep);
  color: var(--paper);
  font-size: 22px;
  line-height: 1;
  cursor: pointer;
}
.font-tile .mono {
  font-size: 11px;
  font-weight: 400;
  color: var(--muted);
}
.font-tile.on {
  border-color: var(--hl);
  background: #1d1b12;
}
.weights {
  display: flex;
  width: 100%;
}
.weights > button {
  flex: 1;
  padding: 0 4px;
  font-family: var(--mono);
  font-size: 12px;
}
.two {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
}
.val {
  float: right;
  color: var(--paper-2);
}
.swatches {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.sw {
  position: relative;
  width: 32px;
  height: 32px;
  border-radius: 3px;
  border: 0;
  cursor: pointer;
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.14);
}
.sw.on {
  box-shadow: 0 0 0 2px var(--bg), 0 0 0 4px var(--paper);
}
.sw.custom {
  display: grid;
  place-items: center;
  background: var(--bg-deep);
  color: var(--paper-2);
  box-shadow: inset 0 0 0 1px var(--line-2);
}
.sw.custom input {
  position: absolute;
  inset: 0;
  opacity: 0;
  cursor: pointer;
}
.row-gap {
  margin-top: 4px;
}
.src-link {
  margin: 0;
  font-size: 13px;
}
.src-link a {
  color: var(--paper);
}
.notes {
  margin: 4px 0 0;
  padding: 12px 12px 12px 24px;
  background: var(--bg-deep);
  border-radius: 3px;
  color: var(--paper-2);
}
.notes li {
  font-size: 12px;
  line-height: 1.5;
}
.notes li + li {
  margin-top: 4px;
}
.insp-actions {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 16px 20px;
  border-top: 1px solid var(--line);
  background: var(--panel-2);
}
.status-seg {
  display: flex;
}
.status-seg > button {
  flex: 1;
  font-size: 12px;
}
.size-seg {
  display: flex;
}
.size-seg > button {
  flex: 1;
  font-size: 12px;
}
.kbd-dark {
  margin-left: 4px;
  background: rgba(0, 0, 0, 0.1);
  border-color: rgba(0, 0, 0, 0.25);
  color: var(--hl-ink);
}
.exported {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  font-size: 12px;
  color: var(--green);
  white-space: nowrap;
}
.exported .path {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}
.exported svg,
.exported .linkish {
  flex: none;
}
.linkish {
  border: 0;
  background: none;
  color: var(--paper-2);
  text-decoration: underline;
  cursor: pointer;
  font: inherit;
  padding: 0;
}
.ed-wait {
  flex: 1;
  display: flex;
  align-items: flex-start;
}
.ed-wait .busy-line {
  width: 100%;
}
@media (max-width: 1100px) {
  .ed {
    grid-template-columns: minmax(0, 1fr) 360px;
  }
  :global(.shell:has(.ed .insp)) {
    --toast-right: 384px;
  }
  .strip-actions kbd {
    display: none;
  }
}
</style>
