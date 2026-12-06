// A size the creator dragged (the timeline's height), kept in this browser between visits.
export function useStoredSize(key: string, fallback: number) {
  const size = ref(fallback)
  onMounted(() => {
    try {
      const n = Number(localStorage.getItem(`studio.size.${key}`))
      if (Number.isFinite(n) && n > 0) size.value = n
    } catch {}
  })
  watch(size, (v) => {
    try {
      localStorage.setItem(`studio.size.${key}`, String(Math.round(v)))
    } catch {}
  })
  return size
}
