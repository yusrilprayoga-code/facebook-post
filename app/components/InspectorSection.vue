<script setup lang="ts">
withDefaults(defineProps<{ n: string; title: string; open?: boolean }>(), { open: true })
</script>

<template>
  <details class="isec" :open="open">
    <summary>
      <span class="num mono">{{ n }}</span>
      <span class="t">{{ title }}</span>
      <span class="rule" />
      <span class="aside" @click.stop><slot name="aside" /></span>
      <UiIcon name="chevron" :size="14" class="chev" />
    </summary>
    <div class="body"><slot /></div>
  </details>
</template>

<style scoped>
.isec {
  border-bottom: 1px solid var(--line);
}
summary {
  list-style: none;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 16px 20px;
  cursor: pointer;
  user-select: none;
}
summary::-webkit-details-marker {
  display: none;
}
/* the step number stays quiet; the yellow is for the primary action and the selection */
.num {
  font-size: 12px;
  color: var(--muted);
}
.t {
  font: 500 14px/20px var(--ui);
  letter-spacing: 0;
  color: var(--paper);
}
.rule {
  flex: 1;
  height: 1px;
  background: var(--line);
}
.aside:empty {
  display: none;
}
.chev {
  color: var(--muted);
  transition: transform 0.2s var(--ease);
  transform: rotate(-90deg);
}
.isec[open] .chev {
  transform: none;
}
.body {
  padding: 2px 18px 18px;
}
</style>
