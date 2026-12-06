// GET /api/animasi?post=<id>: a post's animated videos, newest first (all of them without ?post), where
// hasil-render is, and whether the Ruang Produksi website runs.
import { existsSync } from 'node:fs'
import type { AnimList } from '../../../shared/animasi'

export default defineEventHandler(async (event): Promise<AnimList> => {
  const post = String(getQuery(event).post ?? '')
  const [items, ruang] = await Promise.all([animViews(post || undefined), ruangProduksi()])
  const dir = animHasilDir()
  return { items, hasil: { dir, ok: existsSync(dir) }, ruang }
})
