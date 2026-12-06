<script setup lang="ts">
// Many links or pictures at once: each becomes a draft (two at a time, the rotation stays in order).
// Then download everything as a ZIP (PNG + caption .txt per post) or save it all to output/.
import { strToU8, zipSync } from 'fflate'
import type { Zippable } from 'fflate'
import type { ExportResult } from '~~/shared/api'
import { fullCaption } from '~~/shared/copy'
import { exportBaseName, localDay, slugify } from '~~/shared/files'
import { exportFiles, exportSuffix, exportWidth } from '~~/shared/render/export'
import { getTemplate } from '~~/shared/templates'
import type { PostDoc } from '~~/shared/types'

interface Job {
  key: number
  kind: 'link' | 'file'
  label: string
  url?: string
  file?: File
  state: 'antri' | 'proses' | 'selesai' | 'gagal'
  post?: PostDoc
  error?: string
}

const { brand, load } = useBrand()
const { batchFiles } = useImporter()
const { refresh: refreshStatus } = useStudioStatus()
const toast = useToasts()

const jobs = ref<Job[]>([])
const linksText = ref('')
const running = ref(false)
const exporting = ref<'' | 'zip' | 'folder'>('')
const progress = reactive({ done: 0, total: 0 })
const fileInput = ref<HTMLInputElement | null>(null)
let seq = 0

onMounted(() => {
  load().catch(err => toast.err(apiError(err)))
  takeFiles()
})
watch(() => batchFiles.value.length, takeFiles)

function takeFiles() {
  if (!batchFiles.value.length) return
  const files = batchFiles.value
  batchFiles.value = []
  addFiles(files)
}

function addLinks() {
  const urls = [...new Set(linksText.value.split(/\s+/).map(s => s.trim()).filter(s => /^https?:\/\/\S+$/i.test(s)))]
  if (!urls.length) {
    toast.err('Tidak ada link yang valid. Satu link per baris, diawali https://')
    return
  }
  const known = new Set(jobs.value.map(j => j.url))
  for (const u of urls) if (!known.has(u)) jobs.value.push({ key: ++seq, kind: 'link', label: u, url: u, state: 'antri' })
  linksText.value = ''
  run()
}

function addFiles(files: File[]) {
  const imgs = files.filter(f => f.type.startsWith('image/'))
  for (const f of imgs) jobs.value.push({ key: ++seq, kind: 'file', label: f.name || 'gambar', file: f, state: 'antri' })
  if (imgs.length) run()
}

function onPick(e: Event) {
  const input = e.target as HTMLInputElement
  addFiles([...(input.files ?? [])])
  input.value = ''
}

async function processJob(j: Job) {
  j.state = 'proses'
  j.error = undefined
  try {
    if (j.kind === 'link') {
      j.post = await $fetch<PostDoc>('/api/import', { method: 'POST', body: { url: j.url } })
    } else {
      const fd = new FormData()
      fd.append('file', j.file as File, j.file?.name || 'gambar.png')
      fd.append('kind', 'upload')
      j.post = await $fetch<PostDoc>('/api/import', { method: 'POST', body: fd })
    }
    j.state = 'selesai'
  } catch (err) {
    j.state = 'gagal'
    j.error = apiError(err)
  }
}

async function run() {
  if (running.value) return
  running.value = true
  const worker = async () => {
    for (;;) {
      const j = jobs.value.find(x => x.state === 'antri')
      if (!j) return
      await processJob(j)
    }
  }
  try {
    await Promise.all([worker(), worker()])
  } finally {
    running.value = false
    refreshStatus()
  }
}

function retry(j: Job) {
  j.state = 'antri'
  run()
}

function drop(j: Job) {
  jobs.value = jobs.value.filter(x => x.key !== j.key)
}

const finished = computed(() => jobs.value.filter(j => j.state === 'selesai' && j.post))
const counts = computed(() => ({
  antri: jobs.value.filter(j => j.state === 'antri').length,
  proses: jobs.value.filter(j => j.state === 'proses').length,
  selesai: finished.value.length,
  gagal: jobs.value.filter(j => j.state === 'gagal').length,
}))

/** The latest version of each finished post (edits made in the editor meanwhile count). */
async function latestPosts(): Promise<PostDoc[]> {
  return Promise.all(finished.value.map(j => $fetch<PostDoc>(`/api/posts/${j.post?.id}`)))
}

async function zipAll() {
  const b = brand.value
  if (!b || !finished.value.length || exporting.value) return
  exporting.value = 'zip'
  try {
    const posts = await latestPosts()
    progress.done = 0
    progress.total = posts.length
    const files: Zippable = {}
    for (const p of posts) {
      const base = exportBaseName(b.pageName, p.headline, p.id)
      // the export sizes from the settings: HD, 4K or both (each drawn at its size)
      for (const file of exportFiles(b.exportSize)) {
        const blob = await renderPostBlob(p, b, undefined, exportWidth(file, getTemplate(p.templateId).size))
        files[`${base}${exportSuffix(file)}.png`] = [new Uint8Array(await blob.arrayBuffer()), { level: 0 }]
      }
      files[`${base}.txt`] = strToU8(`${fullCaption(p)}\n`)
      progress.done++
    }
    const zip = zipSync(files)
    downloadBlob(new Blob([new Uint8Array(zip)], { type: 'application/zip' }), `${slugify(b.pageName) || 'post'}-${localDay()}-${posts.length}-post.zip`)
    toast.ok(`${posts.length} post diunduh dalam satu ZIP (PNG + caption .txt).`)
  } catch (err) {
    toast.err(apiError(err))
  } finally {
    exporting.value = ''
  }
}

async function saveAll() {
  const b = brand.value
  if (!b || !finished.value.length || exporting.value) return
  exporting.value = 'folder'
  try {
    const posts = await latestPosts()
    progress.done = 0
    progress.total = posts.length
    for (const p of posts) {
      const done = await exportPostFiles<ExportResult>(p, b)
      const res = done[done.length - 1]?.res
      const j = finished.value.find(x => x.post?.id === p.id)
      if (j && res) j.post = res.post
      progress.done++
    }
    toast.ok(`${posts.length} post tersimpan di output/${localDay()}/ (PNG + caption).`, {
      label: 'Buka folder',
      run: () => $fetch('/api/open-output', { method: 'POST', body: {} }).catch(() => undefined),
    })
    refreshStatus()
  } catch (err) {
    toast.err(apiError(err))
  } finally {
    exporting.value = ''
  }
}

const STATE_TEXT: Record<Job['state'], string> = { antri: 'Antre', proses: 'Diproses', selesai: 'Siap', gagal: 'Gagal' }
</script>

<template>
  <div class="page">
    <header class="page-head">
      <div>
        <p class="slug">Batch</p>
        <h1 class="display page-title">Banyak link, sekali jalan</h1>
        <p class="page-sub">Satu link per baris (atau pilih banyak gambar). Semua dijadikan draf dengan template bergiliran, lalu unduh sekaligus.</p>
      </div>
    </header>

    <div class="layout">
      <section class="input panel">
        <label class="label" for="links">Link postingan</label>
        <textarea
          id="links"
          v-model="linksText"
          class="area mono links"
          rows="9"
          spellcheck="false"
          placeholder="https://www.facebook.com/…/posts/…&#10;https://www.facebook.com/photo/?fbid=…&#10;https://situs-berita.com/artikel…"
          @keydown.ctrl.enter.prevent="addLinks"
        />
        <div class="row wrap">
          <button class="btn primary" :disabled="!linksText.trim()" @click="addLinks"><UiIcon name="send" :size="16" /> Proses link</button>
          <button class="btn" @click="fileInput?.click()"><UiIcon name="upload" :size="16" /> Pilih gambar</button>
          <input ref="fileInput" type="file" accept="image/*" multiple hidden @change="onPick">
        </div>
        <p class="hint">Bisa juga seret banyak gambar ke jendela ini atau Ctrl+V satu per satu. Diproses dua sekaligus.</p>

        <div class="tally mono">
          <span>Antre <b>{{ counts.antri }}</b></span>
          <span>Proses <b>{{ counts.proses }}</b></span>
          <span>Siap <b>{{ counts.selesai }}</b></span>
          <span :class="{ bad: counts.gagal }">Gagal <b>{{ counts.gagal }}</b></span>
        </div>
        <div v-if="running" class="busy-line" />

        <div class="out">
          <button class="btn paper block" :disabled="!finished.length || !!exporting || running" @click="zipAll">
            <UiIcon :name="exporting === 'zip' ? 'refresh' : 'download'" :size="16" :class="{ spin: exporting === 'zip' }" />
            Unduh semua (ZIP)
          </button>
          <button class="btn block" :disabled="!finished.length || !!exporting || running" @click="saveAll">
            <UiIcon :name="exporting === 'folder' ? 'refresh' : 'folder'" :size="16" :class="{ spin: exporting === 'folder' }" />
            Simpan semua ke output/
          </button>
          <p v-if="exporting" class="hint mono">{{ progress.done }} / {{ progress.total }}</p>
          <p v-else class="hint">Saran: buka tiap draf dulu (judul, posisi foto), baru unduh.</p>
        </div>
      </section>

      <section class="results">
        <p v-if="!jobs.length" class="empty">Belum ada antrean. Tempel link di kiri.</p>
        <TransitionGroup name="job" tag="div" class="jobs">
          <article v-for="j in jobs" :key="j.key" class="job" :class="j.state">
            <div class="thumb">
              <NuxtLink v-if="j.post && brand" :to="`/post/${j.post.id}`">
                <MiniRender :doc="j.post" :brand="brand" :width="150" />
              </NuxtLink>
              <div v-else class="ph">
                <UiIcon :name="j.state === 'gagal' ? 'alert' : j.state === 'proses' ? 'refresh' : 'clock'" :size="22" :class="{ spin: j.state === 'proses' }" />
              </div>
            </div>
            <div class="info">
              <span class="chip" :class="{ siap: j.state === 'selesai', diekspor: j.post?.status === 'diekspor' }">{{ j.post?.status === 'diekspor' ? 'Disimpan' : STATE_TEXT[j.state] }}</span>
              <p class="ttl">{{ j.post ? plainHeadline(j.post) || '(tanpa judul)' : j.label }}</p>
              <p v-if="j.error" class="err">{{ j.error }}</p>
              <p v-else-if="j.post" class="slug">{{ templateName(j.post.templateId) }} · {{ sourceLabel(j.post) }}</p>
              <div class="row acts">
                <NuxtLink v-if="j.post" :to="`/post/${j.post.id}`" class="btn sm">Buka</NuxtLink>
                <button v-if="j.state === 'gagal'" class="btn sm" @click="retry(j)"><UiIcon name="refresh" :size="14" /> Ulangi</button>
                <button v-if="j.state !== 'proses'" class="btn sm ghost" title="Hapus dari antrean" @click="drop(j)"><UiIcon name="x" :size="14" /></button>
              </div>
            </div>
          </article>
        </TransitionGroup>
      </section>
    </div>
  </div>
</template>

<style scoped>
.layout {
  display: grid;
  grid-template-columns: 380px minmax(0, 1fr);
  gap: 32px;
  align-items: start;
}
.input {
  position: sticky;
  top: 86px;
  padding: 18px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.links {
  font-size: 12px;
  line-height: 1.6;
  min-height: 190px;
}
.tally {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 1px;
  background: var(--line);
  border: 1px solid var(--line);
  margin-top: 6px;
}
.tally span {
  background: var(--bg-deep);
  padding: 8px 8px 7px;
  font-size: 10px;
  color: var(--muted);
}
.tally b {
  display: block;
  margin-top: 4px;
  font-size: 18px;
  font-weight: 500;
  color: var(--paper);
  letter-spacing: 0;
}
.tally .bad b {
  color: var(--red);
}
.out {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 6px;
  padding-top: 16px;
  border-top: 1px solid var(--line);
}
.out .hint {
  margin: 2px 0 0;
}
.empty {
  color: var(--muted);
  padding: 60px 0;
  text-align: center;
  border: 1px dashed var(--line-2);
  border-radius: 4px;
}
.jobs {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(330px, 1fr));
  gap: 14px;
}
.job {
  display: flex;
  gap: 14px;
  padding: 12px;
  background: var(--panel);
  border: 1px solid var(--line);
  border-radius: 4px;
  min-width: 0;
}
.job.gagal {
  border-color: rgba(255, 77, 46, 0.4);
}
.thumb {
  flex: none;
  width: 150px;
}
.ph {
  display: grid;
  place-items: center;
  width: 150px;
  aspect-ratio: 4 / 5;
  background: var(--bg-deep);
  color: var(--muted);
  border-radius: 2px;
}
.job.gagal .ph {
  color: var(--red);
}
.info {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
  align-items: flex-start;
}
.ttl {
  margin: 0;
  font-weight: 500;
  font-size: 14px;
  line-height: 1.3;
  word-break: break-word;
  display: -webkit-box;
  -webkit-line-clamp: 4;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.job.antri .ttl,
.job.proses .ttl,
.job.gagal .ttl {
  font: 400 12px/1.45 var(--mono);
  color: var(--paper-2);
}
.err {
  margin: 0;
  font-size: 13px;
  color: #ffb4a3;
}
.info .slug {
  margin: 0;
}
.acts {
  margin-top: auto;
  gap: 6px;
}
.job-enter-active {
  transition: opacity 0.3s var(--ease), transform 0.3s var(--ease);
}
.job-enter-from {
  opacity: 0;
  transform: translateY(8px);
}
@media (max-width: 1000px) {
  .layout {
    grid-template-columns: 1fr;
  }
  .input {
    position: static;
  }
}
</style>
