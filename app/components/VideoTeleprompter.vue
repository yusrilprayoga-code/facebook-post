<script setup lang="ts">
// A teleprompter for the filming script: what to say, big, scrolling by itself. Space starts and stops,
// ↑ ↓ change the speed, + − the size, Esc closes.
import { plain } from '~~/shared/video/plan'
import type { Shot } from '~~/shared/video/types'

const props = defineProps<{ shots: Shot[]; title: string; product: string }>()
const emit = defineEmits<{ close: [] }>()

const box = ref<HTMLElement | null>(null)
const playing = ref(false)
const speed = ref(40) // px per second
const size = ref(46)
let raf = 0
let last = 0

function tick(now: number) {
  const el = box.value
  if (!el || !playing.value) return
  const dt = last ? (now - last) / 1000 : 0
  last = now
  el.scrollTop += speed.value * dt
  if (el.scrollTop + el.clientHeight >= el.scrollHeight - 1) playing.value = false
  else raf = requestAnimationFrame(tick)
}

watch(playing, (on) => {
  cancelAnimationFrame(raf)
  last = 0
  if (on) raf = requestAnimationFrame(tick)
})

function restart() {
  playing.value = false
  box.value?.scrollTo({ top: 0 })
}

function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') emit('close')
  else if (e.key === ' ') {
    e.preventDefault()
    playing.value = !playing.value
  } else if (e.key === 'ArrowUp') speed.value = Math.min(160, speed.value + 8)
  else if (e.key === 'ArrowDown') speed.value = Math.max(8, speed.value - 8)
  else if (e.key === '+' || e.key === '=') size.value = Math.min(80, size.value + 4)
  else if (e.key === '-') size.value = Math.max(26, size.value - 4)
  else if (e.key === 'Home') restart()
}

onMounted(() => {
  window.addEventListener('keydown', onKey)
  document.body.style.overflow = 'hidden'
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey)
  cancelAnimationFrame(raf)
  document.body.style.overflow = ''
})

// "(isi sendiri: …)" is a note for the creator, not a line: shown apart
const parts = (say: string) => say.split(/(\(isi sendiri[^)]*\))/i).filter(Boolean)
</script>

<template>
  <Teleport to="body">
    <div class="tp" role="dialog" aria-modal="true" aria-label="Teleprompter">
      <header class="bar">
        <div class="grow">
          <p class="mono kicker">Teleprompter · {{ product }}</p>
          <p class="name">{{ title }}</p>
        </div>
        <button class="btn sm" @click="playing = !playing">
          <UiIcon :name="playing ? 'minus' : 'play'" :size="15" /> {{ playing ? 'Berhenti' : 'Mulai' }}
        </button>
        <button class="btn sm ghost" title="Ke awal (Home)" @click="restart"><UiIcon name="refresh" :size="15" /></button>
        <label class="ctl mono">kecepatan
          <input v-model.number="speed" type="range" min="8" max="160" step="4" aria-label="Kecepatan gulir">
        </label>
        <label class="ctl mono">ukuran
          <input v-model.number="size" type="range" min="26" max="80" step="2" aria-label="Ukuran huruf">
        </label>
        <button class="btn sm ghost" title="Tutup (Esc)" @click="emit('close')"><UiIcon name="x" :size="16" /></button>
      </header>
      <div ref="box" class="scroll" :style="{ '--fs': `${size}px` }">
        <div class="pad" />
        <section v-for="(s, i) in props.shots" :key="i" class="shot">
          <p class="mono meta">{{ i + 1 }} · {{ s.title }} · ±{{ s.seconds }} dtk</p>
          <p v-if="s.see" class="see">Rekam: {{ s.see }}</p>
          <p class="say">
            <template v-for="(p, k) in parts(s.say)" :key="k">
              <span v-if="/^\(isi sendiri/i.test(p)" class="own">{{ p }}</span>
              <template v-else>{{ p }}</template>
            </template>
          </p>
          <p v-if="s.text" class="card">{{ plain(s.text) }}</p>
        </section>
        <div class="pad end"><span class="mono">Selesai. Tekan Home untuk ke awal.</span></div>
      </div>
      <p class="keys mono">Spasi mulai/berhenti · ↑ ↓ kecepatan · + − ukuran · Esc tutup</p>
    </div>
  </Teleport>
</template>

<style scoped>
.tp {
  position: fixed;
  inset: 0;
  z-index: 100;
  background: #0b0b0a;
  color: #f4efe2;
  display: flex;
  flex-direction: column;
}
.bar {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 20px;
  border-bottom: 1px solid var(--line);
  flex-wrap: wrap;
}
.kicker {
  margin: 0;
  font-size: 11px;
  color: var(--hl);
}
.name {
  margin: 2px 0 0;
  font: 600 15px/1.3 var(--ui);
}
.ctl {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 11px;
  color: var(--muted);
}
.ctl input {
  width: 110px;
  accent-color: var(--hl);
}
.scroll {
  flex: 1;
  overflow-y: auto;
  padding: 0 max(24px, calc((100vw - 980px) / 2));
  scroll-behavior: auto;
}
.pad {
  height: 38vh;
}
.pad.end {
  display: grid;
  place-items: center;
  color: var(--muted);
}
.shot {
  margin: 0 0 1.4em;
  font-size: var(--fs);
}
.meta {
  margin: 0 0 6px;
  font-size: 13px;
  color: var(--paper-2);
}
.see {
  margin: 0 0 10px;
  font: 400 15px/1.45 var(--ui);
  color: #a9a291;
}
.say {
  margin: 0;
  font: 600 1em/1.32 var(--ui);
  letter-spacing: -0.01em;
}
.own {
  color: #ffb4a3;
  font-weight: 500;
  font-size: 0.7em;
}
.card {
  display: inline-block;
  margin: 12px 0 0;
  padding: 4px 10px;
  background: var(--hl);
  color: var(--hl-ink);
  font: 600 16px/1.3 var(--ui);
  border-radius: 2px;
}
.keys {
  margin: 0;
  padding: 8px 20px;
  font-size: 11px;
  color: var(--muted);
  border-top: 1px solid var(--line);
}
</style>
