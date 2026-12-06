<script setup lang="ts">
// Afiliasi → Hasil: what the posted cart videos did. Numbers come from TikTok Studio's and TikTok Shop's downloads
// (dropped here) or are typed in per video. Shows the totals, the account's daily views around the first cart
// video, what sells best by product, way of filming and keyword, and what the next plan will do with it.
import { isoDay } from '~~/shared/affiliate/planner'
import { advice, leaderboard, productBonus, totals, trend } from '~~/shared/affiliate/stats'
import type { BoardBy, ResultItem } from '~~/shared/affiliate/stats'
import { RESULT_FIELDS } from '~~/shared/affiliate/types'
import type { AffiliateState, ImportReport, PlanItemView, ResultField } from '~~/shared/affiliate/types'
import { SHOOT_FORMATS } from '~~/shared/video/types'

const props = defineProps<{ data: AffiliateState }>()
const emit = defineEmits<{ update: [state: AffiliateState] }>()
const toast = useToasts()

const localDay = (iso: string) => (iso ? isoDay(new Date(iso)) : '')
const items = computed<ResultItem[]>(() => props.data.plan.map(i => ({
  id: i.id, productId: i.productId, product: i.product, format: i.format, keyword: i.keyword, title: i.title, day: i.day, postedAt: localDay(i.postedAt), results: i.results,
})))
const posted = computed(() => props.data.plan.filter(i => i.postedAt).sort((a, b) => b.postedAt.localeCompare(a.postedAt)))
const sum = computed(() => totals(items.value))
const bonus = computed(() => productBonus(props.data.plan))
const productName = (id: string) => props.data.shelf.find(p => p.id === id)?.name ?? props.data.plan.find(i => i.productId === id)?.product ?? ''
const formatLabel = (f: string) => SHOOT_FORMATS.find(x => x.id === f)?.label ?? f
const tr = computed(() => trend(props.data.account, items.value.filter(i => i.postedAt).map(i => i.postedAt)))
const tips = computed(() => advice(items.value, tr.value, props.data.baseline, bonus.value, productName))
const postTitles = computed(() => {
  const m: Record<string, string[]> = {}
  for (const i of items.value) if (i.postedAt) (m[i.postedAt] ??= []).push(i.title)
  return m
})

const by = ref<BoardBy>('product')
const BY: Array<{ id: BoardBy; label: string }> = [{ id: 'product', label: 'Produk' }, { id: 'format', label: 'Cara rekam' }, { id: 'keyword', label: 'Kata kunci' }]
const board = computed(() => leaderboard(items.value, by.value, k => (by.value === 'product' ? productName(k) : by.value === 'format' ? formatLabel(k) : k)))

// ---------- importing a download ----------

const reports = ref<ImportReport[]>([])
const importing = ref(false)
const over = ref(false)

async function importFiles(list: FileList | File[] | null | undefined) {
  over.value = false
  const files = Array.from(list ?? []).filter(f => /\.(csv|xlsx|tsv|txt)$/i.test(f.name))
  if (!files.length) {
    toast.err('Pilih file CSV atau XLSX dari TikTok Studio atau TikTok Shop.')
    return
  }
  importing.value = true
  const got: ImportReport[] = []
  for (const f of files) {
    try {
      const r = await $fetch<{ state: AffiliateState; reports: ImportReport[] }>(`/api/afiliasi/impor?name=${encodeURIComponent(f.name)}`, { method: 'POST', body: f })
      emit('update', r.state)
      got.push(...r.reports)
    } catch (err) {
      toast.err(`${f.name}: ${apiError(err)}`)
    }
  }
  importing.value = false
  if (got.length) {
    reports.value = got
    toast.ok('Data hasil dibaca.')
  }
}

function onPick(e: Event) {
  const input = e.target as HTMLInputElement
  importFiles(input.files)
  input.value = ''
}

const range = (r: NonNullable<ImportReport['days']>) => (r.from ? `${fmtDay(r.from)} – ${fmtDay(r.to, true)}` : '')

// ---------- typing numbers in ----------

const FIELD_LABEL: Record<ResultField, string> = { views: 'View', likes: 'Suka', comments: 'Komentar', shares: 'Dibagikan', clicks: 'Klik produk', orders: 'Pesanan', commission: 'Komisi (Rp)' }
const saving = ref('')

async function patchItem(i: PlanItemView, body: Record<string, unknown>) {
  saving.value = i.id
  try {
    emit('update', await $fetch<AffiliateState>(`/api/afiliasi/rencana/${i.id}`, { method: 'PATCH', body }))
  } catch (err) {
    toast.err(apiError(err))
  } finally {
    saving.value = ''
  }
}

function setValue(i: PlanItemView, f: ResultField, e: Event) {
  const v = (e.target as HTMLInputElement).value.trim()
  if (v === fieldText(i, f)) return
  patchItem(i, { results: { [f]: v } })
}

function setLink(i: PlanItemView, e: Event) {
  const v = (e.target as HTMLInputElement).value.trim()
  if (v !== i.link) patchItem(i, { link: v })
}

const fieldText = (i: PlanItemView, f: ResultField) => {
  const v = i.results?.[f]
  return v === null || v === undefined ? '' : fmtNum(v)
}
</script>

<template>
  <div class="hasil">
    <!-- the download goes in here -->
    <div class="drop panel" :class="{ over }" @dragover.prevent="over = true" @dragleave="over = false" @drop.prevent="importFiles($event.dataTransfer?.files)">
      <div class="grow">
        <h2>Tarik data dari TikTok</h2>
        <ol class="how">
          <li><b>View per video:</b> TikTok Studio di komputer → Analitik → Konten → <b>Unduh data</b>.</li>
          <li><b>View harian akun:</b> Analitik → Ikhtisar → <b>Unduh data</b> (pilih 60 hari supaya ada masa sebelum video keranjang).</li>
          <li><b>Klik, pesanan, komisi:</b> TikTok Shop → Pusat Afiliasi/Kreator → Data video → <b>Ekspor</b>.</li>
        </ol>
        <p class="hint">CSV atau XLSX, apa adanya. Kolomnya dikenali dari judulnya (Indonesia atau Inggris). Video dicocokkan lewat tautan, kalau tidak ada lewat caption; video lain di file jadi pembanding.</p>
      </div>
      <label class="btn primary" :aria-disabled="importing">
        <UiIcon :name="importing ? 'refresh' : 'upload'" :size="16" :class="{ spin: importing }" /> {{ importing ? 'Membaca…' : 'Pilih file' }}
        <input type="file" accept=".csv,.tsv,.txt,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" multiple class="sr-only" :disabled="importing" @change="onPick">
      </label>
    </div>

    <div v-if="reports.length" class="reports">
      <div v-for="(r, k) in reports" :key="k" class="report">
        <p class="mono head">
          {{ r.file }}{{ r.sheet ? ` · lembar "${r.sheet}"` : '' }} · {{ r.kind === 'akun' ? 'data harian akun' : 'data per video' }}
          <button v-if="k === 0" class="btn icon sm ghost close" title="Tutup" @click="reports = []"><UiIcon name="x" :size="13" /></button>
        </p>
        <p v-if="r.kind === 'akun' && r.days">{{ r.days.count }} hari ({{ range(r.days) }}), {{ r.days.added }} hari baru tersimpan.</p>
        <template v-else>
          <p>
            {{ r.rows }} video dibaca. <b>{{ r.matched.length }} cocok</b> dengan video keranjangmu<template v-if="r.matched.length"> ({{ r.matched.filter(m => m.how === 'tautan').length }} lewat tautan, {{ r.matched.filter(m => m.how === 'caption').length }} lewat caption)</template>.
            <template v-if="r.matched.some(m => m.marked)"> {{ r.matched.filter(m => m.marked).length }} ditandai sudah diposting.</template>
            <template v-if="r.others"> {{ r.others }} video lain dipakai sebagai pembanding.</template>
          </p>
          <ul v-if="r.matched.length" class="mlist">
            <li v-for="m in r.matched" :key="m.itemId"><span class="mono">{{ fmtNum(m.views) }} view</span> {{ m.title }}</li>
          </ul>
          <p v-if="!r.matched.length" class="hint">Tidak ada yang cocok. Isi tautan videonya di tabel bawah, lalu impor lagi.</p>
        </template>
        <p class="mono fields">Kolom terbaca: {{ r.fields.join(', ') }}</p>
      </div>
    </div>

    <!-- what it adds up to -->
    <div class="tiles">
      <div class="tile">
        <span class="label">Video keranjang tayang</span>
        <b>{{ fmtNum(sum.posted) }}</b>
        <span class="sub">{{ sum.withResults }} sudah ada angkanya</span>
      </div>
      <div class="tile">
        <span class="label">View</span>
        <b>{{ sum.known.views ? fmtCompact(sum.views) : '–' }}</b>
        <span class="sub">{{ data.baseline ? `video lain: median ${fmtCompact(data.baseline.medianViews)}` : 'semua video keranjang' }}</span>
      </div>
      <div class="tile">
        <span class="label">Klik produk</span>
        <b>{{ sum.known.clicks ? fmtNum(sum.clicks) : '–' }}</b>
        <span class="sub">{{ sum.known.clicks && sum.views ? `${(Math.round((sum.clicks / sum.views) * 1000) / 10).toString().replace('.', ',')}% dari view` : 'dari data TikTok Shop' }}</span>
      </div>
      <div class="tile">
        <span class="label">Pesanan</span>
        <b>{{ sum.known.orders ? fmtNum(sum.orders) : '–' }}</b>
        <span class="sub">{{ sum.known.orders ? '' : 'dari data TikTok Shop' }}</span>
      </div>
      <div class="tile">
        <span class="label">Komisi</span>
        <b>{{ sum.known.commission ? fmtRupiah(sum.commission) : '–' }}</b>
        <span class="sub">perkiraan</span>
      </div>
    </div>

    <section v-if="tips.length" class="tips panel">
      <h2 class="slug">Yang bisa dipelajari</h2>
      <ul>
        <li v-for="t in tips" :key="t">{{ t }}</li>
      </ul>
    </section>

    <ViewsTrend v-if="tr" :trend="tr" :titles="postTitles" />
    <p v-else class="empty panel">
      Grafik view harian muncul setelah data harian akun diimpor: TikTok Studio → Analitik → Ikhtisar → Unduh data.
    </p>

    <!-- what sells -->
    <section class="panel boardp">
      <header class="row wrap">
        <h2 class="grow">Yang paling laku</h2>
        <div class="seg" role="tablist" aria-label="Kelompokkan menurut">
          <button v-for="b in BY" :key="b.id" role="tab" :aria-selected="by === b.id" :class="{ on: by === b.id }" @click="by = b.id">{{ b.label }}</button>
        </div>
      </header>
      <p v-if="!board.length" class="hint">Belum ada video tayang yang punya angka.</p>
      <table v-else class="nums">
        <thead>
          <tr><th>{{ BY.find(b => b.id === by)?.label }}</th><th class="num">Video</th><th class="num">Median view</th><th class="num">Klik</th><th class="num">Pesanan</th><th class="num">Komisi</th><th v-if="by === 'product'">Rencana berikutnya</th></tr>
        </thead>
        <tbody>
          <tr v-for="r in board" :key="r.key">
            <td class="name">{{ r.label }}</td>
            <td class="num">{{ r.videos }}</td>
            <td class="num">{{ fmtNum(r.medianViews) }}</td>
            <td class="num">{{ fmtNum(r.clicks) }}</td>
            <td class="num">{{ fmtNum(r.orders) }}</td>
            <td class="num">{{ fmtRupiah(r.commission) }}</td>
            <td v-if="by === 'product'" class="plan-eff">
              <span v-if="bonus[r.key]?.score" :class="bonus[r.key]!.score > 0 ? 'up' : 'down'">{{ bonus[r.key]!.score > 0 ? '▲ didahulukan' : '▼ dikurangi' }}</span>
              <span v-else class="muted">biasa</span>
            </td>
          </tr>
        </tbody>
      </table>
    </section>

    <!-- per video, typed in or imported -->
    <section class="panel per">
      <h2>Per video</h2>
      <p class="hint">Isi sendiri kalau tidak mengimpor: angka dari TikTok (boleh "12,3rb"). Tersimpan begitu kolomnya ditinggalkan. Tautan video membuat impor berikutnya cocok pasti.</p>
      <p v-if="!posted.length" class="hint">Belum ada video yang ditandai diposting.</p>
      <div v-else class="scroll">
        <table class="nums entry">
          <thead>
            <tr>
              <th>Video</th>
              <th>Tautan TikTok</th>
              <th v-for="f in RESULT_FIELDS" :key="f" class="num">{{ FIELD_LABEL[f] }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="i in posted" :key="i.id" :class="{ busy: saving === i.id }">
              <td class="vid">
                <b :title="i.title">{{ i.title }}</b>
                <span class="mono">{{ i.product || 'produk dihapus' }} · {{ fmtDay(localDay(i.postedAt)) }}{{ i.results ? ` · ${i.results.source === 'impor' ? 'impor' : 'manual'}` : '' }}</span>
              </td>
              <td><input class="field link" :value="i.link" placeholder="https://www.tiktok.com/@…/video/…" :aria-label="`Tautan ${i.title}`" @change="setLink(i, $event)"></td>
              <td v-for="f in RESULT_FIELDS" :key="f" class="num">
                <input class="field n" inputmode="decimal" :value="fieldText(i, f)" :aria-label="`${FIELD_LABEL[f]} ${i.title}`" @change="setValue(i, f, $event)">
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </div>
</template>

<style scoped>
.hasil {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.drop {
  display: flex;
  gap: 18px;
  align-items: center;
  padding: 18px 20px;
  border: 1.5px dashed var(--line-2);
  transition: border-color 0.15s, background 0.15s;
}
.drop.over {
  border-color: var(--hl);
  background: rgba(255, 212, 0, 0.05);
}
.drop h2,
.boardp h2,
.per h2 {
  margin: 0;
  font: 600 18px/1.2 var(--ui);
}
.how {
  margin: 8px 0 6px;
  padding-left: 18px;
  font-size: 13px;
  color: var(--paper-2);
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.how b {
  color: var(--paper);
  font-weight: 600;
}
.drop .hint {
  margin: 0;
  max-width: 80ch;
}
.drop label:focus-within {
  outline: 2px solid var(--hl);
  outline-offset: 2px;
}
.reports {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(360px, 1fr));
  gap: 12px;
}
.report {
  background: var(--bg-deep);
  border: 1px solid var(--line-2);
  border-left: 3px solid var(--green);
  border-radius: 4px;
  padding: 10px 12px;
  font-size: 13px;
}
.report p {
  margin: 0 0 6px;
}
.report .head {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 11px;
  color: var(--muted);
}
.report .close {
  margin-left: auto;
}
.report .fields {
  font-size: 11px;
  color: var(--muted);
  margin: 6px 0 0;
}
.mlist {
  margin: 0;
  padding-left: 16px;
  font-size: 12px;
  color: var(--paper-2);
}
.mlist .mono {
  color: var(--paper);
  margin-right: 6px;
}
.tiles {
  display: grid;
  grid-template-columns: repeat(5, minmax(150px, 1fr));
  gap: 12px;
}
.tile {
  background: var(--panel);
  border: 1px solid var(--line);
  border-radius: 6px;
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}
.tile .label {
  margin: 0;
}
/* the number is the chart: same sans, proportional figures */
.tile b {
  font: 600 28px/1.1 var(--ui);
  color: var(--paper);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.tile .sub {
  font-size: 12px;
  color: var(--muted);
}
.tips h2 {
  margin: 0 0 8px;
}
.tips {
  padding: 14px 18px;
}
.tips ul {
  margin: 0;
  padding-left: 18px;
  display: flex;
  flex-direction: column;
  gap: 5px;
  font-size: 14px;
  color: var(--paper);
  max-width: 100ch;
}
.empty {
  padding: 16px 18px;
  color: var(--paper-2);
  margin: 0;
}
.boardp,
.per {
  padding: 16px 18px;
}
.boardp header {
  gap: 12px;
  align-items: center;
  margin-bottom: 10px;
}
.per .hint {
  margin: 4px 0 10px;
}
table.nums {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;
}
.nums th {
  text-align: left;
  font: 600 11px var(--mono);
  color: var(--muted);
  padding: 0 8px 8px;
  border-bottom: 1px solid var(--line);
  white-space: nowrap;
}
.nums td {
  padding: 7px 8px;
  border-bottom: 1px solid var(--line);
  vertical-align: middle;
}
.nums .num {
  text-align: right;
  font-variant-numeric: tabular-nums;
}
.nums .name {
  font-weight: 600;
}
.plan-eff .up {
  color: var(--green);
  font: 600 12px var(--mono);
}
.plan-eff .down {
  color: #ffc9bd;
  font: 600 12px var(--mono);
}
.plan-eff .muted {
  font: 12px var(--mono);
}
.scroll {
  overflow-x: auto;
}
.entry {
  min-width: 1100px;
}
.entry .vid {
  max-width: 260px;
}
.entry .vid b {
  display: block;
  font-weight: 600;
  font-size: 13px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.entry .vid span {
  font-size: 11px;
  color: var(--muted);
}
.entry .link {
  width: 210px;
  height: 30px;
  font-size: 12px;
}
.entry .n {
  width: 86px;
  height: 30px;
  text-align: right;
  font: 13px var(--mono);
  padding: 0 8px;
}
.entry tr.busy {
  opacity: 0.6;
}
@media (max-width: 1100px) {
  .tiles {
    grid-template-columns: repeat(2, minmax(150px, 1fr));
  }
}
</style>
