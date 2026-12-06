// The sizes a post is exported in: HD, the post's own size (1080×1350, what Facebook's feed shows), and 4K, the
// same post drawn again with 3840 pixels on its long side (3072×3840): letters, shapes and the photo are drawn at
// that size, not enlarged afterwards, so the photo shows all the detail its original has.
export type ExportSize = 'hd' | '4k' | 'both'
export type ExportFile = 'hd' | '4k'

export const EXPORT_SIZES: Array<{ id: ExportSize; label: string; hint: string }> = [
  { id: 'hd', label: 'HD', hint: '1080×1350, ukuran feed Facebook' },
  { id: '4k', label: '4K', hint: '3072×3840, paling tajam' },
  { id: 'both', label: 'HD + 4K', hint: 'dua file sekaligus' },
]

export const isExportSize = (v: unknown): v is ExportSize => v === 'hd' || v === '4k' || v === 'both'

/** The files an export makes, 4K first (so the HD one, the feed's size, is the post's file in the end). */
export const exportFiles = (size: ExportSize): ExportFile[] => (size === 'both' ? ['4k', 'hd'] : [size])

/** The width of a file: HD is the post's own width; 4K puts 3840 pixels on the long side. */
export function exportWidth(file: ExportFile, size: { w: number; h: number }): number {
  return file === '4k' ? Math.round((3840 * size.w) / Math.max(size.w, size.h)) : size.w
}

/** What goes after the file name: nothing for HD, "-4k" for 4K. */
export const exportSuffix = (file: ExportFile) => (file === '4k' ? '-4k' : '')

/** "1080×1350" / "3072×3840" */
export function exportDims(file: ExportFile, size: { w: number; h: number }): string {
  const w = exportWidth(file, size)
  return `${w}×${Math.round((w * size.h) / size.w)}`
}
