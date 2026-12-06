// POST /api/open-output { file?: '2026-12-05/neotivee-....png' }: open the output folder (or show the file)
// in the file manager of this computer. The studio runs locally, so "this computer" is the user's.
import { existsSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { resolve, sep } from 'node:path'

export default defineEventHandler(async (event) => {
  const body = (await readBody<{ file?: string } | null>(event)) ?? {}
  const out = resolve(studioPaths().output)
  await mkdir(out, { recursive: true })
  let target = out
  let select = false
  if (body.file) {
    const f = resolve(out, body.file)
    if (f.startsWith(out + sep) && existsSync(f)) {
      target = f
      select = true
    }
  }
  openPath(target, select)
  return { opened: target }
})
