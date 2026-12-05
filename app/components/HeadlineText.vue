<script setup lang="ts">
// A headline with its *marked* words shown as highlighter strokes.
import { parseMarks } from '~~/shared/render/text'

const props = defineProps<{ text: string }>()
const segs = computed(() => parseMarks(props.text.replace(/\n/g, ' ')))
</script>

<template>
  <span class="hlt"><template v-for="(s, i) in segs" :key="i"><mark v-if="s.hl">{{ s.text }}</mark><template v-else>{{ s.text }}</template></template></span>
</template>
