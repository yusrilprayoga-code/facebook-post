// The motion videos of one post (the Video motion tab): the studio's list, read again on demand (the tab polls it
// while one waits or is being made) and shared with the page head, which shows the count; the video and the song
// waiting in the form; and the creator's answer to a plan (approve, or ask for a change).
import type { MotionList, MotionMedia, MotionMediaKind, MotionOptions, MotionView } from '~~/shared/motion'

export function useMotion(postId: Ref<string>) {
  const all = useState<Record<string, MotionList>>('motion', () => ({}))
  const list = computed<MotionList | null>(() => all.value[postId.value] ?? null)
  const post = () => encodeURIComponent(postId.value)

  async function refresh(): Promise<MotionList> {
    const id = postId.value
    const res = await $fetch<MotionList>('/api/motion', { query: { post: id } })
    all.value = { ...all.value, [id]: res }
    return res
  }

  async function send(options: MotionOptions): Promise<MotionView> {
    const v = await $fetch<MotionView>('/api/motion', { method: 'POST', body: { postId: postId.value, options } })
    await refresh()
    return v
  }

  async function cancel(id: string): Promise<void> {
    await $fetch(`/api/motion/${id}`, { method: 'DELETE' })
    await refresh()
  }

  /** The plan is right (with an optional last change): the render pass goes into the queue. */
  async function approve(id: string, change = ''): Promise<void> {
    await $fetch(`/api/motion/${id}/setujui`, { method: 'POST', body: { change } })
    await refresh()
  }

  /** The plan needs a change: the plan pass goes into the queue again. */
  async function revise(id: string, change: string): Promise<void> {
    await $fetch(`/api/motion/${id}/ubah`, { method: 'POST', body: { change } })
    await refresh()
  }

  async function openFolder(id: string): Promise<void> {
    await $fetch(`/api/motion/${id}/open`, { method: 'POST' })
  }

  /** Upload the video or the song (replacing the one waiting), with progress from 0 to 1. */
  async function upload(kind: MotionMediaKind, file: File, onProgress: (p: number) => void): Promise<MotionMedia> {
    const m = await putFile<MotionMedia>(`/api/motion/media?post=${post()}&kind=${kind}&name=${encodeURIComponent(file.name)}`, file, onProgress)
    await refresh()
    return m
  }

  async function remove(kind: MotionMediaKind): Promise<void> {
    await $fetch(`/api/motion/media?post=${post()}&kind=${kind}`, { method: 'DELETE' })
    await refresh()
  }

  const draftUrl = (kind: MotionMediaKind) => {
    const m = list.value?.draft[kind]
    return m ? `/api/motion/media?post=${post()}&kind=${kind}&v=${encodeURIComponent(m.uploadedAt)}` : ''
  }

  return { list, refresh, send, cancel, approve, revise, openFolder, upload, remove, draftUrl }
}
