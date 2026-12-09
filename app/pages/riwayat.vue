<script setup lang="ts">
import { TEMPLATES } from '~~/shared/templates'
import type { PostDoc, PostStatus } from '~~/shared/types'

const { brand, load } = useBrand()
const { refresh: refreshStatus } = useStudioStatus()
const toast = useToasts()
const confirm = useConfirmDialog()
const posts = ref<PostDoc[] | null>(null)
const filter = ref<'semua' | PostStatus>('semua')
const q = ref('')
const tplFilter = ref('')
const selectionMode = ref(false)
const selectedIds = ref<string[]>([])
const deletingSelected = ref(false)

onMounted(async () => {
  try {
    await load()
    posts.value = await $fetch<PostDoc[]>('/api/posts')
  } catch (err) {
    posts.value = []
    toast.err(apiError(err))
  }
})

const FILTERS: Array<'semua' | PostStatus> = ['semua', 'draft', 'siap', 'diekspor', 'diunggah']
const countOf = (f: 'semua' | PostStatus) => (posts.value ?? []).filter(p => f === 'semua' || p.status === f).length

function matches(p: PostDoc, query: string): boolean {
  const hay = `${plainHeadline(p)} ${p.caption} ${p.hashtags.join(' ')} ${p.source.url ?? ''} ${p.source.author ?? ''}`.toLowerCase()
  return query.toLowerCase().split(/\s+/).filter(Boolean).every(w => hay.includes(w))
}

const shown = computed(() =>
  (posts.value ?? []).filter(p => (filter.value === 'semua' || p.status === filter.value) && (!tplFilter.value || p.templateId === tplFilter.value) && (!q.value.trim() || matches(p, q.value))),
)
const allShownSelected = computed(() => shown.value.length > 0 && shown.value.every(p => selectedIds.value.includes(p.id)))

function toggleSelectionMode() {
  selectionMode.value = !selectionMode.value
  selectedIds.value = []
}

function toggleSelected(id: string) {
  selectedIds.value = selectedIds.value.includes(id)
    ? selectedIds.value.filter(selected => selected !== id)
    : [...selectedIds.value, id]
}

function toggleShownSelection() {
  const visibleIds = shown.value.map(p => p.id)
  selectedIds.value = allShownSelected.value
    ? selectedIds.value.filter(id => !visibleIds.includes(id))
    : [...new Set([...selectedIds.value, ...visibleIds])]
}

async function toggleUploaded(p: PostDoc) {
  const status: PostStatus = p.status === 'diunggah' ? (p.exportedFile ? 'diekspor' : 'draft') : 'diunggah'
  try {
    const saved = await $fetch<PostDoc>(`/api/posts/${p.id}`, { method: 'PUT', body: { status } })
    Object.assign(p, saved)
    refreshStatus()
  } catch (err) {
    toast.err(apiError(err))
  }
}

async function remove(p: PostDoc) {
  if (!await confirm(`Hapus "${plainHeadline(p).slice(0, 60) || 'post ini'}"? Foto impornya ikut dihapus; file di output/ tetap ada.`, { confirmText: 'Hapus post', destructive: true })) return
  try {
    await $fetch(`/api/posts/${p.id}`, { method: 'DELETE' })
    posts.value = (posts.value ?? []).filter(x => x.id !== p.id)
    selectedIds.value = selectedIds.value.filter(id => id !== p.id)
    refreshStatus()
  } catch (err) {
    toast.err(apiError(err))
  }
}

async function removeSelected() {
  if (!selectedIds.value.length || deletingSelected.value) return
  const count = selectedIds.value.length
  if (!await confirm(
    `Hapus ${count} post yang dipilih? Foto impor ikut dihapus jika tidak dipakai post lain; file di output/ tetap ada.`,
    { confirmText: `Hapus ${count} post`, destructive: true },
  )) return

  const chosen = (posts.value ?? []).filter(p => selectedIds.value.includes(p.id))
  if (!chosen.length) return
  deletingSelected.value = true
  const deleted = new Set<string>()
  const failures: string[] = []
  try {
    for (const p of chosen) {
      try {
        await $fetch(`/api/posts/${p.id}`, { method: 'DELETE' })
        deleted.add(p.id)
      } catch (err) {
        failures.push(`${plainHeadline(p).slice(0, 40) || p.id}: ${apiError(err)}`)
      }
    }

    posts.value = (posts.value ?? []).filter(p => !deleted.has(p.id))
    selectedIds.value = selectedIds.value.filter(id => !deleted.has(id))
    if (deleted.size) refreshStatus()
    if (failures.length) {
      toast.err(`${deleted.size} post dihapus; ${failures.length} gagal. ${failures.join(' · ')}`)
    } else {
      toast.ok(`${deleted.size} post dihapus.`)
      toggleSelectionMode()
    }
  } finally {
    deletingSelected.value = false
  }
}

async function openOutput() {
  await $fetch('/api/open-output', { method: 'POST', body: {} }).catch(err => toast.err(apiError(err)))
}
</script>

<template>
  <div class="page">
    <header class="page-head">
      <div>
        <p class="slug">Riwayat</p>
        <h1 class="display page-title">Semua post</h1>
        <p class="page-sub">Draf, yang sudah diekspor, dan yang sudah diunggah. Tandai "diunggah" setelah posting supaya antrean tetap rapi.</p>
      </div>
      <div class="head-actions">
        <button class="btn" :aria-pressed="selectionMode" :disabled="deletingSelected" @click="toggleSelectionMode">
          <UiIcon :name="selectionMode ? 'x' : 'check'" :size="16" /> {{ selectionMode ? 'Batal pilih' : 'Pilih post' }}
        </button>
        <button class="btn" @click="openOutput"><UiIcon name="folder" :size="16" /> Buka folder output</button>
      </div>
    </header>

    <div class="filters">
      <div class="seg">
        <button v-for="f in FILTERS" :key="f" :class="{ on: filter === f }" @click="filter = f">
          {{ f === 'semua' ? 'Semua' : STATUS_LABEL[f] }} <span class="n mono">{{ countOf(f) }}</span>
        </button>
      </div>
      <select v-model="tplFilter" class="select tsel" aria-label="Template">
        <option value="">Semua template</option>
        <option v-for="t in TEMPLATES" :key="t.id" :value="t.id">{{ t.name }}</option>
      </select>
      <input v-model="q" class="field search" type="search" placeholder="Cari judul, caption, link">
    </div>

    <div v-if="selectionMode" class="selection-bar" role="group" aria-label="Aksi post terpilih">
      <label class="select-all">
        <input type="checkbox" :checked="allShownSelected" :disabled="!shown.length || deletingSelected" @change="toggleShownSelection">
        Pilih semua yang tampil
      </label>
      <span class="selection-count" aria-live="polite">{{ selectedIds.length }} dipilih</span>
      <button class="btn danger" :disabled="!selectedIds.length || deletingSelected" @click="removeSelected">
        <UiIcon :name="deletingSelected ? 'refresh' : 'trash'" :size="16" :class="{ spin: deletingSelected }" />
        {{ deletingSelected ? 'Menghapus…' : 'Hapus dipilih' }}
      </button>
    </div>

    <p v-if="posts && !shown.length" class="empty">{{ posts.length ? 'Tidak ada post yang cocok.' : 'Belum ada post. Mulai dari Studio.' }}</p>

    <div v-if="brand" class="grid">
      <PostCard v-for="p in shown" :key="p.id" :post="p" :brand="brand">
        <template #actions>
          <label v-if="selectionMode" class="select-post">
            <input type="checkbox" :checked="selectedIds.includes(p.id)" :disabled="deletingSelected" :aria-label="`Pilih ${plainHeadline(p) || 'post'}`" @change="toggleSelected(p.id)">
            Pilih
          </label>
          <template v-else>
            <button class="ic" :class="{ on: p.status === 'diunggah' }" :title="p.status === 'diunggah' ? 'Batalkan tanda diunggah' : 'Tandai sudah diunggah'" @click="toggleUploaded(p)">
              <UiIcon name="check" :size="14" />
            </button>
            <button class="ic del" title="Hapus" @click="remove(p)"><UiIcon name="trash" :size="14" /></button>
          </template>
        </template>
      </PostCard>
    </div>
  </div>
</template>

<style scoped>
.filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  margin-bottom: 34px;
}
.head-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.selection-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  margin: -16px 0 28px;
  padding: 12px 14px;
  border: 1px solid var(--line);
  border-radius: 4px;
  background: var(--panel);
}
.select-all,
.select-post {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
  font-size: 13px;
}
.select-all input,
.select-post input {
  accent-color: var(--hl);
}
.selection-count {
  flex: 1;
  color: var(--paper-2);
  font: 12px var(--mono);
}
.selection-bar .btn:disabled {
  opacity: 0.42;
  cursor: not-allowed;
}
.seg .n {
  margin-left: 5px;
  font-size: 10px;
  opacity: 0.6;
}
.tsel {
  width: auto;
  min-width: 170px;
  padding-top: 6px;
  padding-bottom: 6px;
}
.search {
  width: 280px;
  padding-top: 6px;
  padding-bottom: 6px;
}
.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
  gap: 36px 26px;
}
.empty {
  color: var(--muted);
  padding: 50px 0;
}
.ic {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  border: 1px solid var(--line-2);
  border-radius: 3px;
  background: transparent;
  color: var(--muted);
  cursor: pointer;
}
.ic:hover {
  color: var(--paper);
  border-color: var(--paper-2);
}
.ic.on {
  background: var(--paper);
  color: var(--bg);
  border-color: var(--paper);
}
.ic.del:hover {
  color: var(--red);
  border-color: var(--red);
}
</style>
