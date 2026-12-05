export interface Toast {
  id: number
  kind: 'ok' | 'err' | 'info'
  text: string
  action?: { label: string; run: () => void }
}

let seq = 0

export function useToasts() {
  const list = useState<Toast[]>('toasts', () => [])
  function dismiss(id: number) {
    list.value = list.value.filter(t => t.id !== id)
  }
  function push(kind: Toast['kind'], text: string, ms: number, action?: Toast['action']) {
    const id = ++seq
    list.value = [...list.value.slice(-3), { id, kind, text, action }]
    if (ms > 0) setTimeout(() => dismiss(id), ms)
    return id
  }
  return {
    list,
    dismiss,
    ok: (text: string, action?: Toast['action']) => push('ok', text, action ? 7000 : 4000, action),
    info: (text: string, action?: Toast['action']) => push('info', text, action ? 7000 : 4500, action),
    err: (text: string, action?: Toast['action']) => push('err', text, action ? 12000 : 8000, action),
  }
}
