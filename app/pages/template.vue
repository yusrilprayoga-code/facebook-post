<script setup lang="ts">
// The template family: which ones take part in the rotation, how often, and what comes next.
import type { RotationInfo } from '~~/shared/api'
import { defaultTextStyle } from '~~/shared/brand'
import { mulberry32 } from '~~/shared/random'
import type { RenderDoc } from '~~/shared/render/draw'
import { makeKnobs } from '~~/shared/rotation'
import { TEMPLATES } from '~~/shared/templates'
import type { PostDoc, TemplateSetting } from '~~/shared/types'

const { brand, load, save } = useBrand()
const toast = useToasts()
const rotation = ref<RotationInfo | null>(null)
const sample = ref<PostDoc | null>(null)
const seeds = reactive<Record<string, number>>({})

onMounted(async () => {
  try {
    await load()
    const [posts, rot] = await Promise.all([$fetch<PostDoc[]>('/api/posts'), $fetch<RotationInfo>('/api/rotation')])
    sample.value = posts.find(p => p.photo) ?? null
    rotation.value = rot
  } catch (err) {
    toast.err(apiError(err))
  }
})

function docFor(id: string): RenderDoc | null {
  const b = brand.value
  if (!b) return null
  const seed = seeds[id] ?? 1
  return {
    templateId: id,
    knobs: makeKnobs(id, [], b, mulberry32(seed * 7919 + id.charCodeAt(0))),
    headline: sample.value?.headline || 'Contoh Judul Panjang untuk Melihat *Template* Ini di Beranda',
    label: sample.value?.label || 'INFO',
    credit: '',
    text: sample.value?.text ?? defaultTextStyle(b),
    photo: sample.value?.photo ?? null,
  }
}

const setting = (id: string): TemplateSetting => brand.value?.templates[id] ?? { enabled: true, weight: 1 }

let timer: ReturnType<typeof setTimeout> | undefined
function setTpl(id: string, patch: Partial<TemplateSetting>) {
  const b = brand.value
  if (!b) return
  const next = { ...setting(id), ...patch }
  if (!next.enabled || next.weight <= 0) {
    const others = TEMPLATES.filter(t => t.id !== id && setting(t.id).enabled && setting(t.id).weight > 0)
    if (!others.length) {
      toast.err('Minimal satu template harus ikut rotasi.')
      return
    }
  }
  b.templates = { ...b.templates, [id]: next }
  clearTimeout(timer)
  timer = setTimeout(async () => {
    try {
      await save(b)
      rotation.value = await $fetch<RotationInfo>('/api/rotation')
    } catch (err) {
      toast.err(apiError(err))
    }
  }, 350)
}

const WEIGHT_TEXT = ['Tidak pernah', 'Jarang', 'Kadang', 'Sering', 'Sering sekali', 'Paling sering']
const enabledCount = computed(() => TEMPLATES.filter(t => setting(t.id).enabled && setting(t.id).weight > 0).length)
</script>

<template>
  <div class="page">
    <header class="page-head">
      <div>
        <p class="slug">Template</p>
        <h1 class="display page-title">{{ TEMPLATES.length }} template, bergiliran.</h1>
        <p class="page-sub">
          Setiap post baru memakai template yang berbeda dari dua post sebelumnya. Template yang lama tidak muncul
          lebih berpeluang dipilih, dan tiap pemakaian mendapat warna aksen, posisi logo, serta ukuran panel yang lain.
        </p>
      </div>
    </header>

    <section v-if="rotation" class="rot panel">
      <div class="rot-col">
        <p class="slug">Berikutnya</p>
        <ol class="chips">
          <li v-for="(n, i) in rotation.preview" :key="`n${i}`" :class="{ first: i === 0 }">
            <span class="dot" :style="{ background: n.accent }" />{{ templateName(n.templateId) }}
          </li>
        </ol>
      </div>
      <div class="rot-col">
        <p class="slug">Terakhir dipakai <span class="muted">(terbaru di kiri)</span></p>
        <ol v-if="rotation.recent.length" class="chips past">
          <li v-for="r in rotation.recent" :key="r.id"><span class="dot" :style="{ background: r.accent }" />{{ templateName(r.templateId) }}</li>
        </ol>
        <p v-else class="hint">Belum ada post.</p>
      </div>
    </section>

    <div v-if="brand" class="grid">
      <article v-for="t in TEMPLATES" :key="t.id" class="tc" :class="{ off: !setting(t.id).enabled || setting(t.id).weight <= 0 }">
        <div class="preview">
          <MiniRender v-if="docFor(t.id)" :doc="docFor(t.id)!" :brand="brand" :width="250" />
          <button class="btn sm reroll" title="Lihat variasi lain" @click="seeds[t.id] = (seeds[t.id] ?? 1) + 1"><UiIcon name="dice" :size="14" /> Variasi</button>
        </div>
        <div class="tc-body">
          <div class="row">
            <h3 class="grow">{{ t.name }}</h3>
            <span v-if="rotation" class="mono used" title="Dipakai di 30 post terakhir">{{ rotation.counts[t.id] ?? 0 }}×</span>
          </div>
          <p class="blurb">{{ t.blurb }}</p>
          <label class="switch">
            <input type="checkbox" :checked="setting(t.id).enabled" :disabled="setting(t.id).enabled && enabledCount <= 1" @change="setTpl(t.id, { enabled: ($event.target as HTMLInputElement).checked })">
            Ikut rotasi
          </label>
          <div class="w">
            <label class="label">Frekuensi <span class="val">{{ WEIGHT_TEXT[Math.min(5, setting(t.id).weight)] }}</span></label>
            <input type="range" min="1" max="5" step="1" :value="Math.max(1, setting(t.id).weight)" :disabled="!setting(t.id).enabled" @input="setTpl(t.id, { weight: Number(($event.target as HTMLInputElement).value) })">
          </div>
        </div>
      </article>
    </div>

    <p class="hint note">
      Menambah template sendiri: salin salah satu blok di <code>shared/templates.ts</code>, beri id baru, atur lapisannya, lalu daftarkan di <code>TEMPLATES</code>.
    </p>
  </div>
</template>

<style scoped>
.rot {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 1px;
  background: var(--line);
  margin-bottom: 44px;
  overflow: hidden;
}
.rot-col {
  background: var(--panel);
  padding: 16px 18px 18px;
}
.rot-col .slug {
  margin: 0 0 12px;
}
.chips {
  list-style: none;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 0;
  padding: 0;
}
.chips li {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 5px 9px 5px 7px;
  border: 1px solid var(--line-2);
  border-radius: 2px;
  font-size: 12.5px;
  font-weight: 560;
  background: var(--bg-deep);
}
.chips li.first {
  border-color: var(--hl);
  color: var(--hl);
}
.chips.past li {
  color: var(--paper-2);
  font-weight: 450;
}
.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 40px 28px;
}
.tc {
  display: flex;
  flex-direction: column;
  gap: 14px;
  transition: opacity 0.2s;
}
.tc.off .preview {
  opacity: 0.35;
  filter: grayscale(1);
}
.preview {
  position: relative;
  transition: opacity 0.2s, filter 0.2s;
}
.preview :deep(canvas) {
  width: 100% !important;
  box-shadow: 0 16px 40px rgba(0, 0, 0, 0.5);
}
.reroll {
  position: absolute;
  right: 10px;
  bottom: 10px;
  background: rgba(11, 11, 10, 0.85);
  backdrop-filter: blur(4px);
}
.tc-body {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.tc h3 {
  margin: 0;
  font-size: 19px;
  font-weight: 740;
  letter-spacing: -0.015em;
}
.used {
  font-size: 11px;
  color: var(--paper-2);
}
.blurb {
  margin: 0;
  color: var(--paper-2);
  font-size: 13.5px;
}
.val {
  float: right;
  color: var(--paper-2);
  text-transform: none;
  letter-spacing: 0;
}
.note {
  margin-top: 54px;
}
.note code {
  font-family: var(--mono);
  color: var(--paper-2);
}
@media (max-width: 900px) {
  .rot {
    grid-template-columns: 1fr;
  }
}
</style>
