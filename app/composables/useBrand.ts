import type { Brand } from '~~/shared/types'

let inflight: Promise<Brand> | null = null

/** The brand settings (one copy for the whole app). */
export function useBrand() {
  const brand = useState<Brand | null>('brand', () => null)
  async function load(force = false): Promise<Brand> {
    if (brand.value && !force) return brand.value
    inflight ??= $fetch<Brand>('/api/brand').finally(() => {
      inflight = null
    })
    brand.value = await inflight
    return brand.value
  }
  async function save(next: Brand): Promise<Brand> {
    brand.value = await $fetch<Brand>('/api/brand', { method: 'PUT', body: next })
    return brand.value
  }
  return { brand, load, save }
}
