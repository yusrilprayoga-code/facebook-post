<script setup lang="ts">
const { list, dismiss } = useToasts()
// a one-sentence message reads like a caption: without its full stop; longer messages keep their punctuation
const shortText = (s: string) => (/[.!?]\s/.test(s.trim()) ? s : s.replace(/\.\s*$/, ''))
</script>

<template>
  <div class="toasts" role="status" aria-live="polite">
    <TransitionGroup name="toast">
      <div v-for="t in list" :key="t.id" class="toast" :class="t.kind">
        <UiIcon :name="t.kind === 'ok' ? 'check' : t.kind === 'err' ? 'alert' : 'text'" :size="16" class="ic" />
        <p>{{ shortText(t.text) }}</p>
        <button v-if="t.action" class="btn sm" @click="t.action.run(); dismiss(t.id)">{{ t.action.label }}</button>
        <button class="x" aria-label="Tutup" @click="dismiss(t.id)"><UiIcon name="x" :size="14" /></button>
      </div>
    </TransitionGroup>
  </div>
</template>

<style scoped>
/* a page can move the messages off its own buttons with --toast-right / --toast-bottom (the post editor does) */
.toasts {
  position: fixed;
  right: var(--toast-right, 24px);
  bottom: var(--toast-bottom, 24px);
  z-index: 90;
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: min(440px, calc(100vw - 48px));
}
.toast {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 12px 12px 12px 16px;
  background: var(--paper);
  color: var(--bg);
  border-radius: 4px;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.4);
  border-left: 4px solid var(--bg);
}
.toast.ok {
  border-left-color: var(--hl);
}
.toast.err {
  background: #2a0f0a;
  color: #ffd9d0;
  border-left-color: var(--red);
}
.toast.info {
  border-left-color: #8d8778;
}
.toast p {
  margin: 0;
  flex: 1;
  font-size: 14px;
  line-height: 20px;
  font-weight: 500;
}
.ic {
  margin-top: 1px;
  flex: none;
}
.toast .btn {
  color: inherit;
  border-color: currentColor;
  flex: none;
}
.x {
  border: 0;
  background: transparent;
  color: inherit;
  opacity: 0.55;
  cursor: pointer;
  padding: 2px;
  flex: none;
}
.x:hover {
  opacity: 1;
}
.toast-enter-active,
.toast-leave-active {
  transition: opacity 0.25s var(--ease), transform 0.25s var(--ease);
}
.toast-enter-from {
  opacity: 0;
  transform: translateY(8px);
}
.toast-leave-to {
  opacity: 0;
  transform: translateY(8px);
}
</style>
