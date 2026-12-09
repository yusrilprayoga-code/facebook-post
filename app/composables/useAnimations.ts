// The animated videos of one post (the Video animasi tab): the studio's list, read again on demand (the tab polls it
// while one waits or is being made) and shared with the page head, which shows the count; and the creator's own
// voice-over waiting in the form.
import type { AnimList, AnimOptions, AnimView, AnimVo } from '~~/shared/animasi'

export function useAnimations(postId: Ref<string>) {
  const all = useState<Record<string, AnimList>>('animasi', () => ({}))
  const list = computed<AnimList | null>(() => all.value[postId.value] ?? null)
  const post = () => encodeURIComponent(postId.value)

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

  /** Upload the voice-over (replacing the one waiting), with progress from 0 to 1. */
  async function uploadVo(file: File, onProgress: (p: number) => void): Promise<AnimVo> {
    const vo = await putFile<AnimVo>(`/api/animasi/vo?post=${post()}&name=${encodeURIComponent(file.name)}`, file, onProgress)
    await refresh()
    return vo
  }

  async function removeVo(): Promise<void> {
    await $fetch(`/api/animasi/vo?post=${post()}`, { method: 'DELETE' })
    await refresh()
  }

  /** What the waiting voice-over says, written by Gemini, as "[0:03.2] …" lines. */
  async function transcribeVo(): Promise<string> {
    const r = await $fetch<{ transcript: string }>(`/api/animasi/vo/transcript?post=${post()}`, { method: 'POST' })
    return r.transcript
  }

  const draftVoUrl = computed(() => (list.value?.vo ? `/api/animasi/vo/audio?post=${post()}&v=${encodeURIComponent(list.value.vo.uploadedAt)}` : ''))

  return { list, refresh, send, cancel, openFolder, uploadVo, removeVo, transcribeVo, draftVoUrl }
}
