<script setup lang="ts">
// Afiliasi: a week of cart videos at a time. The shelf (products the creator has, so they can film them), a weekly
// plan made from the posts those products fit, one filming session with the teleprompter, then render, post with
// the product link, and mark as posted. Each video lives in its post's video plan, so the Video menu shows it too.
import { isoDay } from '~~/shared/affiliate/planner'
import { assignTakes, takeOrder } from '~~/shared/affiliate/session'
import type { AffiliateState, PlanItemView, PlanStatus, ShelfProduct } from '~~/shared/affiliate/types'
import { CLIP_EXTS, LIMITS } from '~~/shared/video/plan'
import { shootText } from '~~/shared/video/shoot'
import { SHOOT_FORMATS } from '~~/shared/video/types'
import type { Shot } from '~~/shared/video/types'

const { brand, load } = useBrand()
const toast = useToasts()
const confirm = useConfirmDialog()
const data = ref<AffiliateState | null>(null)
const tab = ref<'papan' | 'etalase' | 'rekam' | 'hasil'>('papan')
const busy = ref('') // '' | 'plan' | 'ai' | 'render' | an item id
const aiProgress = ref<{ done: number; total: number } | null>(null)
const count = ref(7)
const start = ref(isoDay(new Date()))
let poll: ReturnType<typeof setInterval> | undefined

async function refresh() {
  data.value = await $fetch<AffiliateState>('/api/afiliasi')
}

onMounted(async () => {
  try {
    await load()
    await refresh()
    if (!data.value?.shelf.length) tab.value = 'etalase'
  } catch (err) {
    toast.err(apiError(err))
  }
})
onBeforeUnmount(() => {
  clearInterval(poll)
  if (shelfDirty) saveShelf()
})

// renders run one after another on the server: follow them while any is waiting or running
const rendering = computed(() => (data.value?.plan ?? []).some(i => i.job && (i.job.state === 'antri' || i.job.state === 'render')))
watch(rendering, (on, was) => {
  clearInterval(poll)
  if (on) poll = setInterval(() => refresh().catch(() => undefined), 1500)
  else if (was) toast.ok('Antrian render selesai.')
})

async function run<T>(what: string, fn: () => Promise<T>, ok?: string): Promise<T | undefined> {
  busy.value = what
  try {
    const r = await fn()
    if (ok) toast.ok(ok)
    return r
  } catch (err) {
    toast.err(apiError(err))
    return undefined
  } finally {
    busy.value = ''
  }
}

// ---------- the board ----------

const COLUMNS: Array<{ id: PlanStatus; label: string; hint: string }> = [
  { id: 'naskah', label: 'Siap direkam', hint: 'Naskah sudah ada. Rekam di Sesi rekam, lalu upload di editornya.' },
  { id: 'rekaman', label: 'Ada rekaman', hint: 'Tinggal render.' },
  { id: 'siap', label: 'Siap posting', hint: 'Unggah, lalu Tambahkan tautan → Produk.' },
  { id: 'diposting', label: 'Diposting', hint: 'Sudah tayang.' },
]
const column = (id: PlanStatus) => (data.value?.plan ?? []).filter(i => i.status === id)
const postOf = (id: string) => data.value?.posts.find(p => p.id === id)
const formatLabel = (f: string) => SHOOT_FORMATS.find(x => x.id === f)?.label ?? f
const dayText = (d: string) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short' }) : 'belum dijadwalkan')
const scriptSeconds = (i: PlanItemView) => i.shoot.shots.reduce((a, s) => a + s.seconds, 0)

async function makePlan() {
  const r = await run('plan', () => $fetch<AffiliateState>('/api/afiliasi/rencana', { method: 'POST', body: { count: count.value, start: start.value } }))
  if (!r) return
  const added = r.plan.length - (data.value?.plan.length ?? 0)
  data.value = r
  toast.ok(added > 0 ? `${added} video direncanakan, naskahnya sudah ditulis.` : 'Tidak ada video baru.')
}

async function writeAllWithAi() {
  const items = column('naskah').filter(i => !i.missing && !i.stale && !i.clips)
  if (!items.length) return
  if (!await confirm(`Naskah rekam ${items.length} video ditulis ulang oleh AI, satu per satu. Lanjut?`)) return
  busy.value = 'ai'
  aiProgress.value = { done: 0, total: items.length }
  let failed = 0
  for (const i of items) {
    try {
      await $fetch(`/api/video/${i.postId}/shoot`, { method: 'POST', body: { mode: 'ai', format: i.format, keyword: i.keyword } })
    } catch (err) {
      failed++
      toast.err(`${i.title.slice(0, 40)}…: ${apiError(err)}`)
    }
    aiProgress.value = { done: aiProgress.value.done + 1, total: items.length }
  }
  await refresh().catch(() => undefined)
  busy.value = ''
  aiProgress.value = null
  if (failed < items.length) toast.ok(`${items.length - failed} naskah ditulis AI.`)
}

async function renderAll() {
  const r = await run('render', () => $fetch<AffiliateState>('/api/afiliasi/render', { method: 'POST', body: {} }), 'Video masuk antrian render.')
  if (r) data.value = r
}

async function renderOne(i: PlanItemView) {
  const r = await run(i.id, () => $fetch<AffiliateState>('/api/afiliasi/render', { method: 'POST', body: { ids: [i.id] } }))
  if (r) data.value = r
}

async function patch(i: PlanItemView, body: { day?: string; posted?: boolean }) {
  const r = await run(i.id, () => $fetch<AffiliateState>(`/api/afiliasi/rencana/${i.id}`, { method: 'PATCH', body }))
  if (r) data.value = r
}

async function removeItem(i: PlanItemView) {
  if (!await confirm('Keluarkan video ini dari rencana? Naskah dan rekamannya tetap ada di menu Video.', { confirmText: 'Keluarkan video', destructive: true })) return
  const r = await run(i.id, () => $fetch<AffiliateState>(`/api/afiliasi/rencana/${i.id}`, { method: 'DELETE' }))
  if (r) data.value = r
}

/** "12,3 rb view · 41 klik · 2 pesanan" for a posted video's card */
function resultLine(i: PlanItemView): string {
  const r = i.results
  if (!r) return ''
  const parts = [r.views !== null ? `${fmtCompact(r.views)} view` : '', r.clicks !== null ? `${fmtNum(r.clicks)} klik` : '', r.orders !== null ? `${fmtNum(r.orders)} pesanan` : '']
  return parts.filter(Boolean).join(' · ') || 'angka sebagian'
}

async function copy(text: string, what: string) {
  if (await copyText(text)) toast.ok(`${what} disalin.`)
}

// ---------- the teleprompter: one video, or a product's whole session ----------

const prompter = ref<{ shots: Shot[]; title: string; product: string } | null>(null)

function openPrompter(items: PlanItemView[]) {
  const shots: Shot[] = []
  items.forEach((i, n) => i.shoot.shots.forEach((s, k) => shots.push({ ...s, title: k === 0 && items.length > 1 ? `Video ${n + 1} · ${s.title}` : s.title })))
  if (!shots.length) return
  prompter.value = { shots, title: items.length > 1 ? `${items.length} video` : (items[0]?.title ?? ''), product: items[0]?.product ?? '' }
}

interface SessionGroup { id: string; product: string; items: PlanItemView[] }

const session = computed(() => {
  const groups = new Map<string, SessionGroup>()
  for (const i of column('naskah')) {
    if (i.missing || !i.shoot.shots.length) continue
    const g = groups.get(i.productId) ?? { id: i.productId, product: i.product || 'Produk', items: [] }
    g.items.push(i)
    groups.set(i.productId, g)
  }
  return [...groups.values()]
})

const sessionText = (items: PlanItemView[]) => items.map(i => shootText(i.shoot, i.title)).join('\n\n────────\n\n')

// ---------- the session's footage, all at once ----------
// Every file of the session is dropped together, put back in filming order and shared out over the product's
// videos. Nothing uploads before the creator has seen (and could change) where each file goes.

interface Take { key: string; file: File; to: string; progress: number; error: string; done: boolean }
const takes = ref<{ group: string; rows: Take[]; running: boolean } | null>(null)
const dropOver = ref('')

function pickTakes(g: SessionGroup, files: Iterable<File> | ArrayLike<File> | null | undefined) {
  dropOver.value = ''
  if (takes.value?.running) return
  const all = Array.from(files ?? [])
  const list = takeOrder(all.filter(f => CLIP_EXTS.includes(f.name.split('.').pop()?.toLowerCase() ?? '')))
  if (all.length > list.length) toast.err(`${all.length - list.length} file dilewati: bukan video MP4, MOV, M4V, WEBM, atau MKV.`)
  if (!list.length) return
  const to = assignTakes(list.length, g.items.map(i => i.shoot.shots.length), LIMITS.clips, g.items.map(i => i.clips))
  takes.value = {
    group: g.id,
    running: false,
    rows: list.map((file, k) => ({ key: `${k}:${file.name}`, file, to: g.items[to[k] ?? -1]?.id ?? '', progress: 0, error: '', done: false })),
  }
}

function onTakeInput(g: SessionGroup, e: Event) {
  const input = e.target as HTMLInputElement
  pickTakes(g, input.files)
  input.value = ''
}

/** How many files each video of the group gets; more than a video can hold blocks the upload. */
function takeCounts(g: SessionGroup) {
  const rows = takes.value?.rows ?? []
  return g.items.map(i => ({ item: i, files: rows.filter(r => r.to === i.id).length }))
}
const takesTooMany = (g: SessionGroup) => takeCounts(g).some(c => c.item.clips + c.files > LIMITS.clips)
const takesToSend = computed(() => (takes.value?.rows ?? []).filter(r => r.to && !r.done))

async function uploadTakes(g: SessionGroup) {
  const t = takes.value
  if (!t || t.running || takesTooMany(g)) return
  const rows = t.rows.filter(r => r.to && !r.done)
  if (!rows.length) return
  t.running = true
  for (const r of rows) {
    const item = g.items.find(i => i.id === r.to)
    if (!item) continue
    r.error = ''
    try {
      await uploadClipFile(item.postId, r.file, (p) => {
        r.progress = Math.max(0.01, p)
      })
      r.done = true
    } catch (err) {
      r.error = apiError(err)
      r.progress = 0
    }
  }
  t.running = false
  const failed = t.rows.filter(r => r.to && !r.done).length
  if (failed) {
    toast.err(`${failed} rekaman gagal diupload. Alasannya ada di daftar; coba lagi atau lewati.`)
    return
  }
  const videos = new Set(t.rows.filter(r => r.done).map(r => r.to)).size
  takes.value = null
  toast.ok(`${rows.length} rekaman masuk ke ${videos} video. Lanjut render di Papan minggu ini.`)
  await refresh().catch(() => undefined)
}

async function closeTakes() {
  const sent = takes.value?.rows.some(r => r.done)
  takes.value = null
  if (sent) await refresh().catch(() => undefined)
}

const takeState = (r: Take) => (r.done ? 'masuk' : r.error ? 'gagal' : r.progress >= 1 ? 'dibaca ffmpeg…' : r.progress > 0 ? `${Math.round(r.progress * 100)}%` : '')

// ---------- the shelf ----------

const shelf = ref<ShelfProduct[]>([])
let shelfDirty = false
let shelfTimer: ReturnType<typeof setTimeout> | undefined
watch(() => data.value?.shelf, (s) => {
  if (s && !shelfDirty) shelf.value = structuredClone(toRaw(s))
}, { immediate: true })

const randomId = () => Array.from(crypto.getRandomValues(new Uint8Array(5)), b => b.toString(16).padStart(2, '0')).join('')

function shelfChanged() {
  shelfDirty = true
  clearTimeout(shelfTimer)
  shelfTimer = setTimeout(saveShelf, 700)
}

async function saveShelf() {
  clearTimeout(shelfTimer)
  shelfDirty = false
  try {
    data.value = await $fetch<AffiliateState>('/api/afiliasi/etalase', { method: 'PUT', body: { shelf: shelf.value } })
  } catch (err) {
    toast.err(`Etalase gagal disimpan: ${apiError(err)}`)
  }
}

function emptyProduct(): ShelfProduct {
  return { id: randomId(), name: '', search: '', keywords: [], topics: [], format: '', why: '', bridge: '', caution: '', createdAt: new Date().toISOString() }
}

function addProduct(p?: ShelfProduct) {
  shelf.value.unshift(p ? { ...structuredClone(toRaw(p)), id: randomId(), createdAt: new Date().toISOString() } : emptyProduct())
  saveShelf()
}

async function removeProduct(i: number) {
  const p = shelf.value[i]
  if (!p || (p.name && !await confirm(`Hapus "${p.name}" dari etalase?`, { confirmText: 'Hapus produk', destructive: true }))) return
  shelf.value.splice(i, 1)
  saveShelf()
}

function toggleTopic(p: ShelfProduct, id: string) {
  p.topics = p.topics.includes(id) ? p.topics.filter(t => t !== id) : [...p.topics, id]
  shelfChanged()
}

function setKeywords(p: ShelfProduct, v: string) {
  p.keywords = v.split(',').map(k => k.trim()).filter(Boolean).slice(0, 4)
  shelfChanged()
}

const stats = computed(() => {
  const plan = data.value?.plan ?? []
  return {
    shelf: data.value?.shelf.length ?? 0,
    plan: plan.filter(i => i.status !== 'diposting').length,
    ready: plan.filter(i => i.status === 'siap').length,
    posted: plan.filter(i => i.status === 'diposting').length,
  }
})
</script>

<template>
  <div class="page afl">
    <header class="page-head">
      <div>
        <p class="slug">Afiliasi TikTok</p>
        <h1 class="display page-title">Rekam sekali seminggu, <span class="mark">jualan</span> tiap hari</h1>
        <p class="page-sub">
          Isi etalase dengan produk yang kamu punya. Studio memasangkannya dengan post-mu, menulis naskah yang dibuka kata
          kunci pencarian, lalu menyusun dan merender videonya. Bagianmu cuma merekam produknya dan memasang link produk saat posting.
        </p>
      </div>
    </header>

    <div class="row wrap top-bar">
      <div class="seg big-seg" role="tablist" aria-label="Bagian">
        <button role="tab" :aria-selected="tab === 'papan'" :class="{ on: tab === 'papan' }" @click="tab = 'papan'">Papan minggu ini</button>
        <button role="tab" :aria-selected="tab === 'rekam'" :class="{ on: tab === 'rekam' }" @click="tab = 'rekam'">Sesi rekam <i v-if="session.length">{{ session.reduce((a, g) => a + g.items.length, 0) }}</i></button>
        <button role="tab" :aria-selected="tab === 'hasil'" :class="{ on: tab === 'hasil' }" @click="tab = 'hasil'">Hasil <i v-if="stats.posted">{{ stats.posted }}</i></button>
        <button role="tab" :aria-selected="tab === 'etalase'" :class="{ on: tab === 'etalase' }" @click="tab = 'etalase'">Etalase <i>{{ stats.shelf }}</i></button>
      </div>
      <span class="grow" />
      <p class="mono counts">{{ stats.plan }} direncanakan · {{ stats.ready }} siap posting · {{ stats.posted }} diposting</p>
    </div>

    <p v-if="!data" class="muted mono">Memuat…</p>

    <!-- the board -->
    <template v-else-if="tab === 'papan'">
      <section class="planner panel">
        <div class="grow">
          <h2>Rencana minggu ini</h2>
          <p class="hint">
            Post dipasangkan dengan produk di etalase yang cocok topiknya. Satu video per hari, satu produk maksimal dua kali
            seminggu. Post yang sudah punya rekaman atau video keranjang dilewati. Produk yang sudah menghasilkan pesanan
            atau banyak diklik (lihat Hasil) didahulukan.
          </p>
        </div>
        <label class="field-col">
          <span class="label">Jumlah video</span>
          <select v-model.number="count" class="select">
            <option :value="3">3 video</option>
            <option :value="5">5 video</option>
            <option :value="7">7 video</option>
            <option :value="14">14 video (2 per hari)</option>
          </select>
        </label>
        <label class="field-col">
          <span class="label">Mulai posting</span>
          <input v-model="start" type="date" class="field">
        </label>
        <button class="btn primary lg" :disabled="!!busy || !data.shelf.length" :title="data.shelf.length ? '' : 'Isi etalase dulu'" @click="makePlan">
          <UiIcon :name="busy === 'plan' ? 'refresh' : 'clock'" :size="17" :class="{ spin: busy === 'plan' }" /> Buat rencana
        </button>
      </section>

      <div v-if="data.plan.length" class="row wrap batch">
        <button class="btn sm" :disabled="!!busy || !data.tools.ai || !column('naskah').length" :title="data.tools.ai ? `Tulis dengan ${data.tools.aiLabel}` : 'AI belum terhubung'" @click="writeAllWithAi">
          <UiIcon :name="busy === 'ai' ? 'refresh' : 'pen'" :size="15" :class="{ spin: busy === 'ai' }" />
          {{ aiProgress ? `AI menulis ${aiProgress.done}/${aiProgress.total}…` : 'Tulis semua naskah dengan AI' }}
        </button>
        <button class="btn sm" :disabled="!!busy || !column('rekaman').length || !data.tools.ffmpeg" @click="renderAll">
          <UiIcon :name="rendering ? 'refresh' : 'play'" :size="15" :class="{ spin: rendering }" /> Render semua yang ada rekamannya
        </button>
        <span class="hint">Naskah offline sudah langsung ditulis saat rencana dibuat.</span>
      </div>

      <p v-if="!data.plan.length" class="empty panel">
        Belum ada rencana. {{ data.shelf.length ? 'Tekan Buat rencana.' : 'Isi etalase dulu dengan produk yang kamu punya, lalu buat rencana.' }}
      </p>

      <div v-else class="board">
        <section v-for="col in COLUMNS" :key="col.id" class="col">
          <header class="col-head">
            <h3>{{ col.label }} <i class="mono">{{ column(col.id).length }}</i></h3>
            <p class="hint">{{ col.hint }}</p>
          </header>
          <article v-for="i in column(col.id)" :key="i.id" class="item" :class="{ dim: i.missing }">
            <div class="row item-top">
              <NuxtLink :to="`/video/${i.postId}?tab=keranjang`" class="thumb" :title="'Buka di editor video'">
                <img v-if="i.moment" :src="`/api/video/${i.postId}/frame?scene=0&w=120`" alt="">
                <MiniRender v-else-if="brand && postOf(i.postId)" :doc="postOf(i.postId)!" :brand="brand" :width="64" lazy />
              </NuxtLink>
              <div class="grow item-body">
                <p class="item-title">{{ i.title }}</p>
                <div class="row wrap chips">
                  <span class="chip ai" :title="'Produk dari etalase'"><UiIcon name="cart" :size="11" /> {{ i.product || 'produk dihapus' }}</span>
                  <span class="chip">{{ formatLabel(i.format) }}</span>
                </div>
                <p class="mono kw" :title="'Kata kunci pencarian'">“{{ i.keyword }}”</p>
              </div>
              <button class="btn icon sm ghost" title="Keluarkan dari rencana" :disabled="busy === i.id" @click="removeItem(i)"><UiIcon name="x" :size="14" /></button>
            </div>
            <p v-if="i.stale && !i.missing" class="warn mono">Produk di editor video sudah diganti.</p>
            <div class="row meta mono">
              <label class="day" :title="'Hari posting'">
                <UiIcon name="clock" :size="12" />
                <input type="date" :value="i.day" @change="patch(i, { day: ($event.target as HTMLInputElement).value })">
              </label>
              <span v-if="i.status === 'naskah'">{{ i.shoot.shots.length }} shot · ±{{ Math.round(scriptSeconds(i)) }} dtk</span>
              <span v-else-if="i.status === 'rekaman'">{{ i.clips }} rekaman · {{ fmtSec(i.footage) }} dtk</span>
              <span v-else-if="i.render">{{ fmtSec(i.render.seconds) }} dtk · {{ fmtMb(i.render.bytes) }}</span>
            </div>
            <div v-if="i.job && (i.job.state === 'antri' || i.job.state === 'render')" class="prog">
              <span :style="{ width: `${Math.round(i.job.progress * 100)}%` }" />
              <em class="mono">{{ i.job.state === 'antri' ? 'antri…' : `${Math.round(i.job.progress * 100)}%` }}</em>
            </div>
            <div class="row wrap acts">
              <template v-if="i.status === 'naskah'">
                <button class="btn sm" :disabled="!i.shoot.shots.length" @click="openPrompter([i])"><UiIcon name="eye" :size="14" /> Teleprompter</button>
                <NuxtLink class="btn sm ghost" :to="`/video/${i.postId}?tab=keranjang`"><UiIcon name="upload" :size="14" /> Upload rekaman</NuxtLink>
              </template>
              <template v-else-if="i.status === 'rekaman'">
                <button class="btn sm primary" :disabled="!!i.job || busy === i.id || !data.tools.ffmpeg" @click="renderOne(i)"><UiIcon name="play" :size="14" /> Render</button>
                <NuxtLink class="btn sm ghost" :to="`/video/${i.postId}?tab=keranjang`">Atur kartu</NuxtLink>
              </template>
              <template v-else-if="i.status === 'siap'">
                <a v-if="i.render" class="btn sm primary" :href="fileUrl(i.render.file, true)"><UiIcon name="download" :size="14" /> MP4</a>
                <button class="btn sm" @click="copy(i.caption, 'Caption')"><UiIcon name="copy" :size="14" /> Caption</button>
                <button class="btn sm ghost" :disabled="busy === i.id" @click="patch(i, { posted: true })"><UiIcon name="check" :size="14" /> Sudah diposting</button>
              </template>
              <template v-else>
                <span class="hint">{{ i.postedAt ? `Diposting ${timeAgo(i.postedAt)}` : '' }}</span>
                <button class="btn sm ghost" :disabled="busy === i.id" @click="patch(i, { posted: false })">Batal</button>
              </template>
            </div>
            <p v-if="i.status === 'diposting'" class="mono res" role="button" tabindex="0" title="Lihat atau isi hasilnya" @click="tab = 'hasil'" @keydown.enter="tab = 'hasil'">
              {{ i.results ? resultLine(i) : 'belum ada angka · isi di Hasil' }}
            </p>
            <div v-if="i.status === 'siap' && i.keywords.length" class="row wrap shopkw">
              <span class="slug">Link produk:</span>
              <span v-for="k in i.keywords" :key="k" class="chip" role="button" tabindex="0" title="Salin" @click="copy(k, 'Kata kunci')" @keydown.enter="copy(k, 'Kata kunci')">{{ k }} <UiIcon name="copy" :size="10" /></span>
            </div>
          </article>
        </section>
      </div>
    </template>

    <!-- the filming session -->
    <template v-else-if="tab === 'rekam'">
      <p class="hint lead">
        Rekam semua video untuk satu produk sekaligus. Ikuti naskahnya lewat teleprompter, dengan suaramu sendiri dan produk
        asli di tangan. Setelah selesai, seret semua rekamannya ke kotak upload produk itu: studio membaginya ke tiap video
        sesuai urutan rekam. Bagian "(isi sendiri: …)" diisi dengan pengalamanmu.
      </p>
      <p v-if="!session.length" class="empty panel">Tidak ada video yang menunggu direkam. Buat rencana dulu di Papan minggu ini.</p>
      <section v-for="g in session" :key="g.id" class="group panel">
        <header class="row wrap">
          <div class="grow">
            <p class="slug">Produk</p>
            <h2>{{ g.product }}</h2>
          </div>
          <button class="btn" @click="openPrompter(g.items)"><UiIcon name="eye" :size="16" /> Teleprompter {{ g.items.length }} video</button>
          <button class="btn ghost" @click="copy(sessionText(g.items), 'Naskah')"><UiIcon name="copy" :size="16" /> Salin semua naskah</button>
        </header>

        <!-- all of the session's footage at once -->
        <div v-if="takes?.group !== g.id" class="drop" :class="{ over: dropOver === g.id }" @dragover.prevent="dropOver = g.id" @dragleave="dropOver = ''" @drop.prevent="pickTakes(g, $event.dataTransfer?.files)">
          <UiIcon name="upload" :size="20" />
          <span>Selesai merekam? Seret <b>semua</b> rekaman sesi ini ke sini sekaligus, atau</span>
          <label class="btn sm" :aria-disabled="!data.tools.ffmpeg || !!takes?.running">
            <UiIcon name="plus" :size="15" /> Pilih rekaman
            <input type="file" accept="video/*,.mp4,.mov,.m4v,.webm,.mkv" multiple class="sr-only" :disabled="!data.tools.ffmpeg || !!takes?.running" @change="onTakeInput(g, $event)">
          </label>
          <span class="hint">
            {{ data.tools.ffmpeg ? 'Diurutkan menurut nama file dari HP (IMG_0007 sebelum IMG_0012), yaitu urutan rekam. Satu file per video, atau satu file per shot. Tujuan tiap file bisa diubah sebelum upload.' : 'Upload butuh ffmpeg: pasang dengan "winget install ffmpeg", lalu jalankan ulang studio.' }}
          </span>
        </div>
        <div v-else-if="takes" class="takemap">
          <table>
            <thead>
              <tr><th class="mono">#</th><th>File (urutan rekam)</th><th>Masuk ke video</th><th class="st">Status</th></tr>
            </thead>
            <tbody>
              <tr v-for="(r, k) in takes.rows" :key="r.key" :class="{ skip: !r.to, done: r.done, bad: !!r.error }">
                <td class="mono num">{{ k + 1 }}</td>
                <td class="fname">
                  <b :title="r.file.name">{{ r.file.name }}</b>
                  <span class="mono">{{ fmtMb(r.file.size) }}</span>
                </td>
                <td>
                  <select v-model="r.to" class="select" :disabled="takes.running || r.done" :aria-label="`Tujuan ${r.file.name}`">
                    <option v-for="(i, n) in g.items" :key="i.id" :value="i.id">Video {{ n + 1 }} · {{ i.title.length > 48 ? `${i.title.slice(0, 47)}…` : i.title }}</option>
                    <option value="">Lewati, jangan upload</option>
                  </select>
                </td>
                <td class="st">
                  <div v-if="r.progress > 0 && !r.done" class="prog"><span :style="{ width: `${Math.round(r.progress * 100)}%` }" /><em class="mono">{{ takeState(r) }}</em></div>
                  <span v-else-if="r.done" class="mono ok">{{ takeState(r) }}</span>
                  <span v-else-if="r.error" class="mono err" :title="r.error">{{ r.error }}</span>
                </td>
              </tr>
            </tbody>
          </table>
          <p class="mono split">
            <span v-for="(c, n) in takeCounts(g)" :key="c.item.id" :class="{ none: !c.files, over: c.item.clips + c.files > LIMITS.clips }">
              Video {{ n + 1 }}: {{ c.files ? `${c.files} file` : 'belum ada' }}
            </span>
          </p>
          <p v-if="takesTooMany(g)" class="warn mono">Satu video paling banyak {{ LIMITS.clips }} rekaman. Pindahkan sebagian file ke video lain atau lewati.</p>
          <div class="row wrap take-acts">
            <span v-if="takes.running" class="hint">Mengupload satu per satu. Biarkan halaman ini terbuka sampai selesai.</span>
            <span class="grow" />
            <button class="btn ghost" :disabled="takes.running" @click="closeTakes">{{ takes.rows.some(r => r.done) ? 'Selesai' : 'Batal' }}</button>
            <button class="btn primary" :disabled="takes.running || !takesToSend.length || takesTooMany(g)" @click="uploadTakes(g)">
              <UiIcon :name="takes.running ? 'refresh' : 'upload'" :size="16" :class="{ spin: takes.running }" />
              {{ takes.rows.some(r => r.error) && !takes.running ? `Coba lagi ${takesToSend.length} rekaman` : `Upload ${takesToSend.length} rekaman` }}
            </button>
          </div>
        </div>
        <ol class="takes">
          <li v-for="(i, n) in g.items" :key="i.id" class="take">
            <div class="row">
              <span class="num mono">{{ n + 1 }}</span>
              <div class="grow">
                <p class="item-title">{{ i.title }}</p>
                <p class="mono kw">{{ formatLabel(i.format) }} · “{{ i.keyword }}” · posting {{ dayText(i.day) }}</p>
              </div>
              <button class="btn sm" @click="openPrompter([i])"><UiIcon name="eye" :size="14" /> Teleprompter</button>
              <NuxtLink class="btn sm ghost" :to="`/video/${i.postId}?tab=keranjang`"><UiIcon name="upload" :size="14" /> Upload</NuxtLink>
            </div>
            <ul class="shotlist">
              <li v-for="(s, k) in i.shoot.shots" :key="k"><b>{{ s.title }}</b> · ±{{ s.seconds }} dtk · {{ s.see }}</li>
            </ul>
          </li>
        </ol>
      </section>
    </template>

    <!-- what the posted videos did -->
    <AfiliasiHasil v-else-if="tab === 'hasil'" :data="data" @update="data = $event" />

    <!-- the shelf -->
    <template v-else>
      <div class="row wrap shelf-bar">
        <p class="hint grow">
          Isi dengan produk yang benar-benar kamu punya atau sampelnya, karena video keranjang harus menunjukkan produk asli.
          <b>Topik</b> menentukan post mana yang dipasangkan, dan <b>kata kunci pencarian</b> adalah yang diketik pembeli di TikTok.
        </p>
        <button class="btn primary" @click="addProduct()"><UiIcon name="plus" :size="16" /> Tambah produk</button>
      </div>

      <section v-if="data.suggestions.length" class="suggest">
        <h2 class="slug slug-rule">Saran dari kontenmu · tambah kalau kamu punya produknya</h2>
        <div class="sugg-list">
          <button v-for="s in data.suggestions" :key="s.name" class="sugg" @click="addProduct(s)">
            <b>{{ s.name }}</b>
            <span>{{ data.topics.find(t => t.id === s.topics[0])?.label }} · “{{ s.search }}”</span>
            <i><UiIcon name="plus" :size="13" /> Tambah</i>
          </button>
        </div>
      </section>

      <p v-if="!shelf.length" class="empty panel">Etalase masih kosong.</p>
      <div class="shelf">
        <article v-for="(p, n) in shelf" :key="p.id" class="prod panel">
          <div class="row">
            <input v-model="p.name" class="field pname" maxlength="60" placeholder="Nama produk persis seperti di keranjang" @input="shelfChanged">
            <button class="btn icon sm ghost" title="Hapus dari etalase" @click="removeProduct(n)"><UiIcon name="trash" :size="15" /></button>
          </div>
          <div class="two">
            <label>
              <span class="label">Kata kunci pencarian TikTok</span>
              <input v-model="p.search" class="field" maxlength="60" placeholder="mainan kucing interaktif" @input="shelfChanged">
            </label>
            <label>
              <span class="label">Cara merekam</span>
              <select v-model="p.format" class="select" @change="shelfChanged">
                <option value="">Otomatis dari nama produk</option>
                <option v-for="f in SHOOT_FORMATS" :key="f.id" :value="f.id">{{ f.label }}</option>
              </select>
            </label>
          </div>
          <label>
            <span class="label">Kata kunci di TikTok Shop (pisahkan dengan koma)</span>
            <input :value="p.keywords.join(', ')" class="field" placeholder="mainan kucing tongkat bulu, cat toy" @change="setKeywords(p, ($event.target as HTMLInputElement).value)">
          </label>
          <span class="label">Cocok untuk topik</span>
          <div class="row wrap topics">
            <button v-for="t in data.topics" :key="t.id" class="chip tbtn" :class="{ on: p.topics.includes(t.id) }" @click="toggleTopic(p, t.id)">{{ t.label }}</button>
          </div>
          <details class="more">
            <summary class="mono">Kenapa nyambung, kalimat jembatan, hati-hati</summary>
            <label>
              <span class="label">Kenapa nyambung dengan kontenmu</span>
              <input v-model="p.why" class="field" maxlength="240" @input="shelfChanged">
            </label>
            <label>
              <span class="label">Kalimat jembatan dari fakta ke produk</span>
              <input v-model="p.bridge" class="field" maxlength="180" @input="shelfChanged">
            </label>
            <label>
              <span class="label">Hati-hati (klaim yang tidak boleh diucapkan)</span>
              <input v-model="p.caution" class="field" maxlength="240" @input="shelfChanged">
            </label>
          </details>
        </article>
      </div>
    </template>

    <VideoTeleprompter v-if="prompter" :shots="prompter.shots" :title="prompter.title" :product="prompter.product" @close="prompter = null" />
  </div>
</template>

<style scoped>
.afl {
  max-width: none;
}
.page-title .mark {
  padding: 0 0.08em;
}
.top-bar {
  gap: 14px;
  margin-bottom: 18px;
}
.big-seg button {
  height: 36px;
  padding: 0 16px;
  font-size: 14px;
}
.big-seg i {
  font: 600 11px var(--mono);
  font-style: normal;
  margin-left: 6px;
  opacity: 0.7;
}
.counts {
  margin: 0;
  font-size: 12px;
  color: var(--muted);
}
.planner {
  display: flex;
  align-items: flex-end;
  gap: 16px;
  padding: 18px 20px;
  flex-wrap: wrap;
}
.planner h2,
.group h2 {
  margin: 0;
  font: 600 20px/1.2 var(--ui);
}
.planner .hint {
  margin: 6px 0 0;
  max-width: 62ch;
}
.field-col {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.field-col .label {
  margin: 0;
}
.batch {
  gap: 10px;
  margin: 16px 0 6px;
}
.empty {
  padding: 18px 20px;
  color: var(--paper-2);
  margin-top: 16px;
}
.board {
  display: grid;
  grid-template-columns: repeat(4, minmax(240px, 1fr));
  gap: 14px;
  margin-top: 14px;
  align-items: start;
}
.col {
  background: var(--bg-deep);
  border: 1px solid var(--line);
  border-radius: 6px;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-height: 120px;
}
.col-head h3 {
  margin: 0;
  font: 600 14px/1.2 var(--ui);
  display: flex;
  align-items: center;
  gap: 8px;
}
.col-head h3 i {
  font-style: normal;
  font-size: 12px;
  color: var(--muted);
}
.col-head .hint {
  margin: 4px 0 0;
  font-size: 12px;
}
.item {
  background: var(--panel);
  border: 1px solid var(--line-2);
  border-radius: 5px;
  padding: 10px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.item.dim {
  opacity: 0.55;
}
.item-top {
  gap: 10px;
  align-items: flex-start;
}
.thumb {
  flex: none;
  width: 54px;
  border-radius: 3px;
  overflow: hidden;
  display: block;
}
.thumb img,
.thumb :deep(canvas) {
  width: 54px !important;
  height: auto !important;
  display: block;
}
.item-body {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.item-title {
  margin: 0;
  font: 600 13px/1.3 var(--ui);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.chips {
  gap: 5px;
}
.chips .chip {
  text-transform: none;
  letter-spacing: 0.01em;
  font-size: 11px;
}
.kw {
  margin: 0;
  font-size: 12px;
  color: var(--paper-2);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.warn {
  margin: 0;
  font-size: 11px;
  color: #ffc9bd;
}
.meta {
  gap: 10px;
  font-size: 11px;
  color: var(--muted);
  flex-wrap: wrap;
}
.day {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.day input {
  background: transparent;
  border: 0;
  color: var(--paper-2);
  font: 11px var(--mono);
  color-scheme: dark;
  padding: 0;
}
.prog {
  position: relative;
  height: 18px;
  background: var(--bg-deep);
  border: 1px solid var(--line);
  border-radius: 2px;
  overflow: hidden;
}
.prog span {
  position: absolute;
  inset: 0 auto 0 0;
  background: var(--hl);
  transition: width 0.5s var(--ease);
}
.prog em {
  position: absolute;
  right: 6px;
  top: 2px;
  font-size: 11px;
  font-style: normal;
  color: var(--paper);
  mix-blend-mode: difference;
}
.acts {
  gap: 6px;
}
.shopkw {
  gap: 5px;
  align-items: center;
}
.res {
  margin: 0;
  font-size: 11px;
  color: var(--paper-2);
  cursor: pointer;
  border-top: 1px dashed var(--line-2);
  padding-top: 7px;
}
.res:hover {
  color: var(--paper);
}
.shopkw .chip {
  cursor: pointer;
  text-transform: none;
  font-size: 11px;
  color: var(--paper);
}
.lead {
  max-width: 80ch;
  margin: 0 0 16px;
}
.group {
  padding: 18px 20px;
  margin-bottom: 16px;
}
.group header {
  gap: 10px;
  align-items: flex-end;
}
.drop {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 8px 10px;
  margin-top: 14px;
  padding: 16px;
  border: 1.5px dashed var(--line-2);
  border-radius: 6px;
  text-align: center;
  color: var(--paper-2);
  font-size: 13px;
  transition: border-color 0.15s, background 0.15s;
}
.drop.over {
  border-color: var(--hl);
  background: rgba(255, 212, 0, 0.05);
}
.drop > svg {
  color: var(--muted);
}
.drop .hint {
  flex-basis: 100%;
  margin: 0;
  font-size: 12px;
}
.drop label:focus-within {
  outline: 2px solid var(--hl);
  outline-offset: 2px;
}
.takemap {
  margin-top: 14px;
  border: 1px solid var(--line-2);
  border-radius: 6px;
  background: var(--bg-deep);
  padding: 12px;
}
.takemap table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;
}
.takemap th {
  text-align: left;
  font: 600 11px var(--mono);
  color: var(--muted);
  padding: 0 8px 8px;
  border-bottom: 1px solid var(--line);
}
.takemap td {
  padding: 7px 8px;
  border-bottom: 1px solid var(--line);
  vertical-align: middle;
}
.takemap td.num {
  width: 28px;
  color: var(--muted);
  font-size: 11px;
}
.takemap .fname {
  max-width: 280px;
}
.takemap .fname b {
  display: block;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.takemap .fname span {
  font-size: 11px;
  color: var(--muted);
}
.takemap .select {
  min-width: 260px;
  height: 32px;
  font-size: 13px;
}
.takemap .st {
  width: 190px;
}
.takemap .st .prog {
  height: 20px;
}
.takemap tr.skip .fname b {
  color: var(--muted);
  text-decoration: line-through;
}
.takemap tr.done td {
  opacity: 0.7;
}
.takemap .ok {
  font-size: 12px;
  color: var(--green);
}
.takemap .err {
  display: block;
  font-size: 11px;
  color: #ffc9bd;
  max-width: 190px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.split {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 14px;
  margin: 10px 0 0;
  font-size: 12px;
  color: var(--paper-2);
}
.split .none {
  color: var(--muted);
}
.split .over {
  color: #ffc9bd;
}
.takemap .warn {
  margin-top: 8px;
}
.take-acts {
  gap: 10px;
  margin-top: 12px;
  align-items: center;
}
.take-acts .hint {
  margin: 0;
}
.takes {
  list-style: none;
  margin: 14px 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.take {
  border: 1px solid var(--line);
  border-radius: 4px;
  padding: 12px;
  background: var(--bg-deep);
}
.take .row {
  gap: 10px;
  align-items: flex-start;
}
.num {
  font-size: 12px;
  color: var(--muted);
  width: 20px;
  padding-top: 2px;
}
.shotlist {
  margin: 8px 0 0 28px;
  padding: 0;
  font-size: 13px;
  color: var(--paper-2);
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.shotlist b {
  color: var(--paper);
  font-weight: 600;
}
.shelf-bar {
  gap: 14px;
  align-items: flex-start;
  margin-bottom: 16px;
}
.shelf-bar .hint {
  margin: 0;
  max-width: 80ch;
}
.suggest {
  margin-bottom: 20px;
}
.sugg-list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 10px;
  margin-top: 12px;
}
.sugg {
  display: flex;
  flex-direction: column;
  gap: 4px;
  text-align: left;
  padding: 10px 12px;
  border: 1px dashed var(--line-2);
  border-radius: 4px;
  background: var(--bg-deep);
  color: var(--paper);
  cursor: pointer;
  transition: border-color 0.15s;
}
.sugg:hover {
  border-color: var(--hl);
}
.sugg b {
  font: 500 14px/1.25 var(--ui);
}
.sugg span {
  font-size: 12px;
  color: var(--paper-2);
}
.sugg i {
  font-style: normal;
  font: 500 11px var(--mono);
  color: var(--paper);
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.shelf {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(420px, 1fr));
  gap: 14px;
}
.prod {
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.prod .row {
  gap: 8px;
}
.pname {
  font: 500 15px var(--ui);
}
.prod .label {
  margin-top: 6px;
  display: block;
}
.two {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}
.topics {
  gap: 6px;
}
.tbtn {
  cursor: pointer;
  text-transform: none;
  letter-spacing: 0.01em;
  font-size: 11px;
  background: transparent;
  color: var(--paper-2);
}
.tbtn.on {
  border-color: var(--hl);
  color: var(--paper);
  background: rgba(255, 212, 0, 0.08);
}
.more summary {
  cursor: pointer;
  font-size: 11px;
  color: var(--muted);
  margin-top: 4px;
}
@media (max-width: 1200px) {
  .board {
    grid-template-columns: repeat(2, minmax(240px, 1fr));
  }
}
@media (max-width: 700px) {
  .board,
  .shelf {
    grid-template-columns: 1fr;
  }
}
</style>
