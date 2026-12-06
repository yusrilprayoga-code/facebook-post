// The filming session's footage: the creator films every video of one product in a row, then drops all the files at
// once. Files go back in filming order (phones number them: IMG_0007 before IMG_0012) and are shared out over the
// session's videos. The page shows the result so the creator can fix any file before the upload starts.

/** Files in filming order: by name, numbers compared as numbers, then by time. */
export function takeOrder<F extends { name: string; lastModified?: number }>(files: F[]): F[] {
  return [...files].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }) || (a.lastModified ?? 0) - (b.lastModified ?? 0))
}

/**
 * Which video each file belongs to (index into the session's videos, -1 = not uploaded), files in filming order:
 * - no more files than videos: one file per video;
 * - exactly as many files as shots: one file per shot, so each video gets as many files as its script has shots;
 * - otherwise the files shared out in order, in even runs.
 * A video never gets more than `max` files in all (`have` = files it already has).
 */
export function assignTakes(files: number, shots: number[], max = Infinity, have: number[] = []): number[] {
  const videos = shots.length
  let to: number[]
  if (!videos) to = Array<number>(files).fill(-1)
  else if (files <= videos) to = Array.from({ length: files }, (_, k) => k)
  else if (files === shots.reduce((a, b) => a + b, 0)) to = shots.flatMap((s, i) => Array<number>(s).fill(i))
  else to = Array.from({ length: files }, (_, k) => Math.floor((k * videos) / files))
  const count = shots.map((_, i) => have[i] ?? 0)
  return to.map((i) => {
    if (i < 0 || (count[i] ?? 0) >= max) return -1
    count[i] = (count[i] ?? 0) + 1
    return i
  })
}
