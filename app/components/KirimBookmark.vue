<script setup lang="ts">
// The "Kirim ke Studio" bookmark button (a tag with a yellow ribbon). Dragged to the browser's bookmark bar it becomes the bookmark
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
/* a bookmark to drag: a raised tag with a yellow ribbon, no glow; the yellow fill is for the page's primary action */
.kb {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 28px;
  padding: 0 12px 0 8px;
  background: var(--raise);
  border: 1px solid var(--line-2);
  color: var(--paper);
  font: 500 13px/1 var(--ui);
  letter-spacing: 0;
  white-space: nowrap;
  text-decoration: none;
  vertical-align: middle;
  border-radius: 3px;
  cursor: grab;
  user-select: none;
  transition: background-color 0.15s var(--ease), border-color 0.15s var(--ease);
}
.kb:hover {
  background: #2f2e27;
  border-color: #4a473f;
}
.kb:active {
  cursor: grabbing;
}
.kb.big {
  height: 44px;
  padding: 0 20px 0 16px;
  gap: 12px;
  font-size: 15px;
}
.rib {
  flex: none;
  color: var(--hl);
}
</style>
