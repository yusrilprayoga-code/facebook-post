// The side navigation open (icons and names, 240 px) or closed (icons only, 64 px, names as tooltips). Kept in
// this browser between visits; Ctrl+\ switches it anywhere.
const KEY = 'studio.rail'

export const RAIL_OPEN = 240
export const RAIL_CLOSED = 64

export function useRail() {
  const open = useState('rail-open', () => true)
  const loaded = useState('rail-loaded', () => false)
  if (import.meta.client && !loaded.value) {
    loaded.value = true
    try {
      open.value = localStorage.getItem(KEY) !== 'closed'
    } catch {}
    watch(open, (v) => {
      try {
        localStorage.setItem(KEY, v ? 'open' : 'closed')
      } catch {}
    })
  }
  const width = computed(() => `${open.value ? RAIL_OPEN : RAIL_CLOSED}px`)
  return { open, width, toggle: () => (open.value = !open.value) }
}
