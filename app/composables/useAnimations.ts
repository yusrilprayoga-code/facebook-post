// The animated videos of one post (the Video animasi tab): the studio's list, read again on demand (the tab polls it
// while one waits or is being made) and shared with the page head, which shows the count.
import type { AnimList, AnimOptions, AnimView } from '~~/shared/animasi'

export function useAnimations(postId: Ref<string>) {
  const all = useState<Record<string, AnimList>>('animasi', () => ({}))
  const list = computed<AnimList | null>(() => all.value[postId.value] ?? null)

  async function refresh(): Promise<AnimList> {
    const id = postId.value
    const res = await $fetch<AnimList>('/api/animasi', { query: { post: id } })
    all.value = { ...all.value, [id]: res }
    return res
  }

  async function send(options: AnimOptions): Promise<AnimView> {
    const v = await $fetch<AnimView>('/api/animasi', { method: 'POST', body: { postId: postId.value, options } })
    await refresh()
    return v
  }

  async function cancel(id: string): Promise<void> {
    await $fetch(`/api/animasi/${id}`, { method: 'DELETE' })
    await refresh()
  }

  async function openFolder(id: string): Promise<void> {
    await $fetch(`/api/animasi/${id}/open`, { method: 'POST' })
  }

  return { list, refresh, send, cancel, openFolder }
}
