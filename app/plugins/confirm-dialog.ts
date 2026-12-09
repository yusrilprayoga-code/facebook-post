import { nextTick, readonly, shallowRef } from 'vue'

export interface ConfirmDialogOptions {
  confirmText?: string
  destructive?: boolean
}

export interface ConfirmDialogRequest {
  message: string
  confirmText: string
  destructive: boolean
}

interface PendingConfirmation {
  request: ConfirmDialogRequest
  resolve: (accepted: boolean) => void
}

export default defineNuxtPlugin(() => {
  const request = shallowRef<ConfirmDialogRequest | null>(null)
  const queue: PendingConfirmation[] = []
  let active: PendingConfirmation | null = null

  function showNext() {
    if (active || !queue.length) return
    active = queue.shift()!
    request.value = active.request
  }

  function confirm(message: string, options: ConfirmDialogOptions = {}): Promise<boolean> {
    return new Promise((resolve) => {
      queue.push({
        request: {
          message,
          confirmText: options.confirmText ?? 'Lanjutkan',
          destructive: options.destructive ?? false,
        },
        resolve,
      })
      showNext()
    })
  }

  function settle(accepted: boolean) {
    if (!active) return
    const finished = active
    active = null
    request.value = null
    finished.resolve(accepted)
    nextTick(showNext)
  }

  return {
    provide: {
      confirmDialog: confirm,
      confirmDialogRequest: readonly(request),
      settleConfirmDialog: settle,
    },
  }
})
