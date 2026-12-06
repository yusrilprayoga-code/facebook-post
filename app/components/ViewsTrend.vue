<script setup lang="ts">
// The account's daily views, with the days cart videos went out and the average before the first one against
// the average since, on one axis. One series: no legend, the title names it. Hover (or the arrow keys) reads any
// day; the table view lists every day.
import type { Trend } from '~~/shared/affiliate/stats'

const props = defineProps<{ trend: Trend; titles: Record<string, string[]> }>()

const view = ref<'grafik' | 'tabel'>('grafik')
const box = ref<HTMLElement | null>(null)
const width = ref(720)
let ro: ResizeObserver | undefined
onMounted(() => {
  ro = new ResizeObserver(([e]) => {
    if (e) width.value = Math.max(300, Math.round(e.contentRect.width))
  })
  if (box.value) ro.observe(box.value)
})
onBeforeUnmount(() => ro?.disconnect())

const H = 220 // the plot
const M = { top: 30, right: 16, bottom: 30, left: 52 }
const days = computed(() => props.trend.days)
const n = computed(() => days.value.length)
const innerW = computed(() => Math.max(100, width.value - M.left - M.right))
const x = (i: number) => M.left + (n.value <= 1 ? innerW.value / 2 : (i / (n.value - 1)) * innerW.value)

function niceStep(raw: number): number {
  const mag = 10 ** Math.floor(Math.log10(Math.max(raw, 1e-9)))
  const r = raw / mag
  return (r <= 1 ? 1 : r <= 2 ? 2 : r <= 2.5 ? 2.5 : r <= 5 ? 5 : 10) * mag
}
const maxV = computed(() => Math.max(1, ...days.value.map(d => d.views ?? 0), props.trend.before ?? 0, props.trend.after ?? 0))
const ticks = computed(() => {
  const step = niceStep(maxV.value / 4)
  return Array.from({ length: Math.ceil(maxV.value / step) + 1 }, (_, k) => k * step)
})
const topV = computed(() => ticks.value[ticks.value.length - 1] || 1)
const y = (v: number) => M.top + H - (v / topV.value) * H

const line = computed(() => {
  let d = ''
  let open = false
  days.value.forEach((p, i) => {
    if (p.views === null) {
      open = false
      return
    }
    d += `${open ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.views).toFixed(1)}`
    open = true
  })
  return d
})

const marks = computed(() => days.value.flatMap((p, i) => (p.posts > 0 && p.views !== null ? [{ date: p.date, i, v: p.views }] : [])))

// the first cart video, and the averages before and since, when the first one is in view
const firstIdx = computed(() => {
  const f = props.trend.first
  if (!f || !n.value || f < (days.value[0]?.date ?? '') || f > (days.value[n.value - 1]?.date ?? '')) return -1
  return days.value.findIndex(d => d.date >= f)
})
const beforeFrom = computed(() => {
  if (firstIdx.value < 0) return -1
  const back = new Date(Date.parse(`${props.trend.first}T00:00:00Z`) - 28 * 86400e3).toISOString().slice(0, 10)
  return Math.max(0, days.value.findIndex(d => d.date >= back))
})

const xLabels = computed(() => {
  if (!n.value) return []
  const count = Math.max(2, Math.min(8, Math.floor(innerW.value / 92), n.value))
  const idx = [...new Set(Array.from({ length: count }, (_, k) => Math.round((k * (n.value - 1)) / Math.max(1, count - 1))))]
  return idx.map((i, k) => ({ i, text: fmtDay(days.value[i]?.date ?? ''), anchor: k === 0 && idx.length > 1 ? 'start' : k === idx.length - 1 && idx.length > 1 ? 'end' : 'middle' }))
})

// ---------- reading a day ----------

const active = ref(-1)
const activeDay = computed(() => (active.value >= 0 ? days.value[active.value] : undefined))

function pick(e: PointerEvent) {
  const svg = e.currentTarget as SVGElement
  const r = svg.getBoundingClientRect()
  const px = ((e.clientX - r.left) / r.width) * width.value
  active.value = n.value <= 1 ? 0 : Math.max(0, Math.min(n.value - 1, Math.round(((px - M.left) / innerW.value) * (n.value - 1))))
}

function onKey(e: KeyboardEvent) {
  if (!n.value) return
  const moves: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, PageUp: -7, PageDown: 7 }
  if (e.key in moves) active.value = Math.max(0, Math.min(n.value - 1, (active.value < 0 ? n.value - 1 : active.value) + (moves[e.key] as number)))
  else if (e.key === 'Home') active.value = 0
  else if (e.key === 'End') active.value = n.value - 1
  else if (e.key === 'Escape') active.value = -1
  else return
  e.preventDefault()
}

const tipLeft = computed(() => {
  const ax = x(active.value)
  return ax + 196 > width.value ? Math.max(0, ax - 196) : ax + 14
})

const summary = computed(() => {
  const a = days.value[0]
  const b = days.value[n.value - 1]
  const parts = [`View harian akun, ${fmtDay(a?.date ?? '')} sampai ${fmtDay(b?.date ?? '', true)}.`]
  if (props.trend.before !== null && props.trend.after !== null) parts.push(`Rata-rata sebelum video keranjang pertama ${fmtNum(props.trend.before)} per hari, sesudahnya ${fmtNum(props.trend.after)}.`)
  return parts.join(' ')
})
</script>

<template>
  <div class="vt">
    <header class="vt-head">
      <div>
        <h3>View harian akun</h3>
        <p class="hint">Titik = hari video keranjang tayang. Garis datar = rata-rata view per hari sebelum video keranjang pertama dan sesudahnya.</p>
      </div>
      <div class="seg" role="tablist" aria-label="Tampilan">
        <button role="tab" :aria-selected="view === 'grafik'" :class="{ on: view === 'grafik' }" @click="view = 'grafik'">Grafik</button>
        <button role="tab" :aria-selected="view === 'tabel'" :class="{ on: view === 'tabel' }" @click="view = 'tabel'">Tabel</button>
      </div>
    </header>

    <div v-show="view === 'grafik'" ref="box" class="plot" tabindex="0" :aria-label="`${summary} Panah kiri dan kanan membaca tiap hari.`" @keydown="onKey" @blur="active = -1">
      <svg :width="width" :height="M.top + H + M.bottom" role="img" :aria-label="summary" @pointermove="pick" @pointerleave="active = -1">
        <!-- grid and the value axis -->
        <g class="grid">
          <line v-for="t in ticks" :key="t" :x1="M.left" :x2="M.left + innerW" :y1="y(t)" :y2="y(t)" />
        </g>
        <g class="ylab">
          <text v-for="t in ticks" :key="t" :x="M.left - 8" :y="y(t)" dy="0.32em" text-anchor="end">{{ fmtCompact(t) }}</text>
        </g>
        <g class="xlab">
          <text v-for="l in xLabels" :key="l.i" :x="x(l.i)" :y="M.top + H + 20" :text-anchor="l.anchor">{{ l.text }}</text>
        </g>

        <!-- the first cart video and the averages around it -->
        <g v-if="firstIdx >= 0" class="ref">
          <line class="first" :x1="x(firstIdx)" :x2="x(firstIdx)" :y1="M.top - 6" :y2="M.top + H" />
          <line v-if="trend.before !== null && beforeFrom < firstIdx" class="avg" :x1="x(beforeFrom)" :x2="x(firstIdx)" :y1="y(trend.before)" :y2="y(trend.before)" />
          <line v-if="trend.after !== null" class="avg" :x1="x(firstIdx)" :x2="x(n - 1)" :y1="y(trend.after)" :y2="y(trend.after)" />
        </g>

        <!-- the series -->
        <path class="series" :d="line" />
        <circle v-for="m in marks" :key="m.date" class="mark" :cx="x(m.i)" :cy="y(m.v)" r="4.5" />

        <!-- labels over the line, on a halo of the surface -->
        <g v-if="firstIdx >= 0" class="ref">
          <text class="lab" :x="x(firstIdx)" :y="M.top - 12" :text-anchor="x(firstIdx) > width - 140 ? 'end' : x(firstIdx) < 140 ? 'start' : 'middle'">video keranjang pertama</text>
          <text v-if="trend.before !== null && beforeFrom < firstIdx" class="lab" :x="x(beforeFrom) + 4" :y="y(trend.before) - 8">sebelum {{ fmtCompact(trend.before) }}/hari</text>
          <text v-if="trend.after !== null" class="lab" :x="x(n - 1) - 4" :y="y(trend.after) - 8" text-anchor="end">sesudah {{ fmtCompact(trend.after) }}/hari</text>
        </g>

        <!-- reading one day -->
        <g v-if="activeDay" class="cross">
          <line :x1="x(active)" :x2="x(active)" :y1="M.top" :y2="M.top + H" />
          <circle v-if="activeDay.views !== null" class="mark big" :cx="x(active)" :cy="y(activeDay.views)" r="6" />
        </g>
      </svg>
      <div v-if="activeDay" class="tip" :style="{ left: `${tipLeft}px`, top: `${M.top}px` }" aria-live="polite">
        <b>{{ fmtNum(activeDay.views) }} <span>view</span></b>
        <em>{{ fmtDay(activeDay.date, true) }}</em>
        <template v-if="activeDay.posts">
          <i class="key" aria-hidden="true" />
          <span class="posts">{{ activeDay.posts }} video keranjang tayang</span>
          <span v-for="t in titles[activeDay.date] ?? []" :key="t" class="ptitle">{{ t }}</span>
        </template>
      </div>
    </div>

    <div v-if="view === 'tabel'" class="tablewrap">
      <table>
        <thead><tr><th>Tanggal</th><th class="num">View</th><th>Video keranjang</th></tr></thead>
        <tbody>
          <tr v-for="d in [...days].reverse()" :key="d.date">
            <td>{{ fmtDay(d.date, true) }}</td>
            <td class="num">{{ fmtNum(d.views) }}</td>
            <td>{{ d.posts ? (titles[d.date] ?? []).join(' · ') || `${d.posts} video` : '' }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>

<style scoped>
.vt {
  /* the chart's roles; the series amber is checked against this panel (dataviz validate_palette, dark) */
  --series-1: #d28e05;
  --surface: var(--panel);
  --grid: var(--line);
  --text-1: var(--paper);
  --text-2: var(--paper-2);
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 6px;
  padding: 16px 18px 12px;
}
.vt-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 6px;
}
.vt-head h3 {
  margin: 0;
  font: 600 15px/1.3 var(--ui);
  color: var(--text-1);
}
.vt-head .hint {
  margin: 4px 0 0;
  font-size: 12px;
  max-width: 70ch;
}
.plot {
  position: relative;
  outline: none;
  border-radius: 4px;
}
.plot:focus-visible {
  box-shadow: 0 0 0 2px var(--hl);
}
svg {
  display: block;
  overflow: visible;
  touch-action: pan-y;
}
.grid line {
  stroke: var(--grid);
  stroke-width: 1;
  shape-rendering: crispEdges;
}
.ylab text,
.xlab text {
  fill: var(--text-2);
  font: 11px var(--mono);
  font-variant-numeric: tabular-nums;
}
.series {
  fill: none;
  stroke: var(--series-1);
  stroke-width: 2;
  stroke-linejoin: round;
  stroke-linecap: round;
}
.mark {
  fill: var(--series-1);
  stroke: var(--surface);
  stroke-width: 2;
}
.ref .first {
  stroke: var(--line-2);
  stroke-width: 1;
}
.ref .lab {
  fill: var(--text-2);
  font: 11px var(--mono);
  paint-order: stroke;
  stroke: var(--surface);
  stroke-width: 5px;
  stroke-linejoin: round;
}
.ref .avg {
  stroke: var(--text-2);
  stroke-width: 1;
  opacity: 0.75;
}
.cross line {
  stroke: var(--text-2);
  stroke-width: 1;
  shape-rendering: crispEdges;
}
.tip {
  position: absolute;
  width: 184px;
  pointer-events: none;
  background: var(--bg-deep);
  border: 1px solid var(--line-2);
  border-radius: 4px;
  padding: 8px 10px;
  display: flex;
  flex-direction: column;
  gap: 2px;
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.4);
}
.tip b {
  font: 600 16px/1.2 var(--ui);
  color: var(--text-1);
}
.tip b span {
  font-weight: 500;
  font-size: 12px;
  color: var(--text-2);
}
.tip em {
  font-style: normal;
  font-size: 12px;
  color: var(--text-2);
}
.tip .key {
  display: block;
  width: 14px;
  height: 2px;
  background: var(--series-1);
  margin-top: 6px;
}
.tip .posts {
  font-size: 12px;
  color: var(--text-1);
}
.tip .ptitle {
  font-size: 11px;
  color: var(--text-2);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.tablewrap {
  max-height: 360px;
  overflow: auto;
  margin-top: 6px;
}
.tablewrap table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;
}
.tablewrap th {
  position: sticky;
  top: 0;
  background: var(--surface);
  text-align: left;
  font: 600 11px var(--mono);
  color: var(--muted);
  padding: 6px 8px;
  border-bottom: 1px solid var(--line);
}
.tablewrap td {
  padding: 5px 8px;
  border-bottom: 1px solid var(--line);
  color: var(--text-1);
}
.tablewrap .num {
  text-align: right;
  font-variant-numeric: tabular-nums;
}
</style>
