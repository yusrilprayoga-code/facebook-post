<script setup lang="ts">
// The yellow "Kirim ke Studio" button. Dragged to the browser's bookmark bar it becomes the bookmark
// (shared/bookmarklet.ts); clicked here it only explains itself.
import { bookmarkletHref } from '~~/shared/bookmarklet'

const props = withDefaults(defineProps<{ big?: boolean }>(), { big: false })
const toast = useToasts()
const href = ref('')

onMounted(() => {
  href.value = bookmarkletHref(location.origin, kirimKey())
})

function explain() {
  toast.info('Seret tombol ini ke bookmark bar browser (munculkan dengan Ctrl+Shift+B). Kliknya nanti di halaman Facebook, bukan di sini.')
}
</script>

<template>
  <!-- no title attribute: the browser would use it as the bookmark's name -->
  <a :href="href || undefined" class="kb" :class="{ big: props.big }" draggable="true" @click.prevent="explain">
    <svg class="rib" :width="props.big ? 16 : 12" :height="props.big ? 18 : 14" viewBox="0 0 12 14" aria-hidden="true">
      <path d="M1.5 1h9v12L6 9.8 1.5 13z" fill="currentColor" />
    </svg>Kirim ke Studio</a>
</template>

<style scoped>
.kb {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 26px;
  padding: 0 10px 0 8px;
  background: var(--hl);
  color: var(--hl-ink);
  font: 750 12.5px/1 var(--ui);
  letter-spacing: -0.005em;
  white-space: nowrap;
  text-decoration: none;
  vertical-align: middle;
  border-radius: 3px;
  box-shadow: 0 2px 0 #a88c00;
  cursor: grab;
  user-select: none;
  transition: transform 0.18s var(--ease), box-shadow 0.18s var(--ease);
}
.kb:hover {
  transform: translateY(-1px) rotate(-1.5deg);
  box-shadow: 0 3px 0 #a88c00, 0 10px 26px rgba(255, 212, 0, 0.2);
}
.kb:active {
  cursor: grabbing;
}
.kb.big {
  height: 46px;
  padding: 0 20px 0 15px;
  gap: 10px;
  font-size: 16px;
  box-shadow: 0 3px 0 #a88c00;
}
.kb.big:hover {
  box-shadow: 0 4px 0 #a88c00, 0 16px 40px rgba(255, 212, 0, 0.22);
}
.rib {
  flex: none;
  opacity: 0.85;
}
</style>
