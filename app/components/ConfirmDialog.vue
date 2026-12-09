<script setup lang="ts">
import type { ConfirmDialogRequest } from '../plugins/confirm-dialog'

const { $confirmDialogRequest, $settleConfirmDialog } = useNuxtApp()
const activeRequest = computed(() => $confirmDialogRequest.value as ConfirmDialogRequest | null)
const cancelButton = ref<HTMLButtonElement | null>(null)
const confirmButton = ref<HTMLButtonElement | null>(null)
let previousFocus: HTMLElement | null = null
let previousOverflow = ''

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    event.preventDefault()
    $settleConfirmDialog(false)
    return
  }
  if (event.key !== 'Tab') return

  const first = cancelButton.value
  const last = confirmButton.value
  if (!first || !last) return
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    first.focus()
  }
}

watch($confirmDialogRequest, async (request) => {
  if (request) {
    previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    document.addEventListener('keydown', onKeydown)
    await nextTick()
    cancelButton.value?.focus()
  } else {
    document.removeEventListener('keydown', onKeydown)
    document.body.style.overflow = previousOverflow
    previousFocus?.focus()
    previousFocus = null
  }
})

onBeforeUnmount(() => {
  document.removeEventListener('keydown', onKeydown)
  document.body.style.overflow = previousOverflow
})
</script>

<template>
  <Teleport to="body">
    <Transition name="confirm">
      <div v-if="activeRequest" class="confirm-backdrop">
        <section
          class="confirm-dialog"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="confirm-title"
          aria-describedby="confirm-message"
        >
          <div class="confirm-mark" :class="{ danger: activeRequest.destructive }">
            <UiIcon :name="activeRequest.destructive ? 'alert' : 'text'" :size="20" />
          </div>
          <h2 id="confirm-title" class="display confirm-title">
            {{ activeRequest.destructive ? 'Yakin ingin melanjutkan?' : 'Konfirmasi' }}
          </h2>
          <p id="confirm-message" class="confirm-message">
            {{ activeRequest.message }}
          </p>
          <div class="confirm-actions">
            <button ref="cancelButton" type="button" class="btn" @click="$settleConfirmDialog(false)">
              Batal
            </button>
            <button
              ref="confirmButton"
              type="button"
              class="btn"
              :class="activeRequest.destructive ? 'danger' : 'primary'"
              @click="$settleConfirmDialog(true)"
            >
              {{ activeRequest.confirmText }}
            </button>
          </div>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.confirm-backdrop {
  position: fixed;
  inset: 0;
  z-index: 100;
  display: grid;
  place-items: center;
  padding: 24px;
  background: rgba(11, 11, 10, 0.78);
  backdrop-filter: blur(3px);
}
.confirm-dialog {
  width: min(440px, 100%);
  padding: 24px;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: var(--bg);
  color: var(--paper);
  box-shadow: 0 16px 48px rgba(0, 0, 0, 0.5);
}
.confirm-mark {
  display: grid;
  width: 40px;
  height: 40px;
  place-items: center;
  border-radius: 50%;
  background: var(--bg-deep);
  color: var(--paper-2);
}
.confirm-mark.danger {
  background: rgba(255, 59, 48, 0.14);
  color: var(--red);
}
.confirm-title {
  margin: 18px 0 0;
  font-size: 24px;
}
.confirm-message {
  margin: 10px 0 0;
  color: var(--paper-2);
  font-size: 14px;
  line-height: 1.6;
  white-space: pre-line;
}
.confirm-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 24px;
}
.confirm-enter-active,
.confirm-leave-active {
  transition: opacity 0.16s ease, transform 0.16s ease;
}
.confirm-enter-from,
.confirm-leave-to {
  opacity: 0;
}
.confirm-enter-from .confirm-dialog,
.confirm-leave-to .confirm-dialog {
  transform: translateY(8px) scale(0.98);
}
.confirm-dialog {
  transition: transform 0.16s ease;
}
</style>
