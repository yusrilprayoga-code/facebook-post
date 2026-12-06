// Show a folder (or a file inside its folder) in the file manager of this computer. The studio runs locally, so
// "this computer" is the user's.
import { spawn } from 'node:child_process'
import { dirname } from 'node:path'

export function openPath(target: string, select = false): void {
  if (process.platform === 'win32') {
    spawn('explorer.exe', [select ? `/select,"${target}"` : `"${target}"`], { detached: true, stdio: 'ignore', windowsVerbatimArguments: true }).unref()
  } else if (process.platform === 'darwin') {
    spawn('open', select ? ['-R', target] : [target], { detached: true, stdio: 'ignore' }).unref()
  } else {
    spawn('xdg-open', [select ? dirname(target) : target], { detached: true, stdio: 'ignore' }).unref()
  }
}
