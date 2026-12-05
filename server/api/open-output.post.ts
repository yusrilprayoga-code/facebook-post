// POST /api/open-output { file?: '2026-12-05/neotivee-....png' }: open the output folder (or show the file)
// in the file manager of this computer. The studio runs locally, so "this computer" is the user's.
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { dirname, resolve, sep } from 'node:path'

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
  if (process.platform === 'win32') {
    spawn('explorer.exe', [select ? `/select,"${target}"` : `"${target}"`], { detached: true, stdio: 'ignore', windowsVerbatimArguments: true }).unref()
  } else if (process.platform === 'darwin') {
    spawn('open', select ? ['-R', target] : [target], { detached: true, stdio: 'ignore' }).unref()
  } else {
    spawn('xdg-open', [select ? dirname(target) : target], { detached: true, stdio: 'ignore' }).unref()
  }
  return { opened: target }
})
