import type { StudioStatus } from '~~/shared/api'

export function useStudioStatus() {
  const status = useState<StudioStatus | null>('studio-status', () => null)
  async function refresh(): Promise<StudioStatus | null> {
    try {
      status.value = await $fetch<StudioStatus>('/api/status')
    } catch {
      // keep the last known status
    }
    return status.value
  }
  const aiReady = computed(() => !!status.value?.ai.credentials && !!status.value?.ai.enabled)
  return { status, refresh, aiReady }
}
