<script setup lang="ts">
// The list of the video editor's shortcuts (? opens it, Esc closes it).
const props = defineProps<{ keys: Array<{ keys: string; what: string; group: string }> }>()
const emit = defineEmits<{ close: [] }>()
const groups = computed(() => [...new Set(props.keys.map(k => k.group))].map(g => ({ g, rows: props.keys.filter(k => k.group === g) })))
const box = ref<HTMLDivElement | null>(null)
onMounted(() => box.value?.focus())
</script>

<template>
  <div class="sheet-back" @pointerdown.self="emit('close')">
    <div ref="box" class="sheet panel" role="dialog" aria-modal="true" aria-label="Pintasan keyboard" tabindex="-1" @keydown.esc="emit('close')">
      <header>
        <h2>Pintasan keyboard</h2>
        <button type="button" class="btn icon sm ghost" aria-label="Tutup" @click="emit('close')"><UiIcon name="x" :size="16" /></button>
      </header>
      <div class="cols">
        <section v-for="x in groups" :key="x.g">
          <h3 class="slug">{{ x.g }}</h3>
          <dl>
            <template v-for="r in x.rows" :key="r.keys">
              <dt><kbd v-for="(k, j) in r.keys.split(/\s{2,}|\+/)" :key="j">{{ k }}</kbd></dt>
              <dd>{{ r.what }}</dd>
            </template>
          </dl>
        </section>
      </div>
    </div>
  </div>
</template>

<style scoped>
.sheet-back {
  position: fixed;
  inset: 0;
  z-index: 80;
  display: grid;
  place-items: center;
  background: rgba(11, 11, 10, 0.6);
}
.sheet {
  width: min(880px, calc(100vw - 48px));
  max-height: calc(100vh - 96px);
  overflow-y: auto;
  padding: 20px 24px 24px;
  border-radius: 8px;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.5);
  outline: none;
}
header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 16px;
}
header h2 {
  margin: 0;
  font: 500 18px/24px var(--ui);
}
.cols {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 24px;
}
h3 {
  margin: 0 0 8px;
}
dl {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 8px 12px;
  margin: 0;
  align-items: baseline;
}
dt {
  display: flex;
  gap: 4px;
  white-space: nowrap;
}
dd {
  margin: 0;
  font-size: 13px;
  color: var(--paper-2);
}
</style>
