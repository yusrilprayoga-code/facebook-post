// Import a link or a picture and open the new post in the editor.
import { isFacebookUrl, type KirimPayload } from '~~/shared/bookmarklet'
import type { PostDoc } from '~~/shared/types'

type ImportBody =
  | FormData
  | { url?: string; text?: string; imageUrl?: string; alt?: string; author?: string; site?: string }

/** Where a picture came from, when it is known apart from the picture itself. */
export interface SourceHint {
  url?: string
  text?: string
  author?: string
  site?: string
}

export function useImporter() {
  const busy = useState<boolean>('import-busy', () => false)
  const phase = useState<string>('import-phase', () => '')
  const lastError = useState<string>('import-error', () => '')
  // pictures dropped on the window several at a time go to the batch page
  const batchFiles = useState<File[]>('batch-files', () => [])
  // set by /kirim when the bookmark's photo could not be downloaded: a picture pasted or dropped next
  // keeps the post link and text the bookmark sent
  const sourceHint = useState<SourceHint | null>('import-source-hint', () => null)
  const toast = useToasts()

  async function run(body: ImportBody, label: string, opts: { replace?: boolean; quiet?: boolean; facebook?: boolean } = {}): Promise<PostDoc | null> {
    if (busy.value) {
      toast.info('Impor sebelumnya masih berjalan…')
      return null
    }
    busy.value = true
    phase.value = label
    lastError.value = ''
    try {
      const post = await $fetch<PostDoc>('/api/import', { method: 'POST', body })
      sourceHint.value = null
      const dup = post.notes.find(n => n.includes('sudah pernah diimpor'))
      if (dup) toast.info(dup)
      await navigateTo(`/post/${post.id}`, { replace: opts.replace })
      return post
    } catch (err) {
      lastError.value = apiError(err)
      if (!opts.quiet) {
        // Facebook posts that need a login come in through the bookmark instead
        toast.err(lastError.value, opts.facebook ? { label: 'Pakai tombol Kirim', run: () => navigateTo('/kirim') } : undefined)
      }
      return null
    } finally {
      busy.value = false
      phase.value = ''
    }
  }

  function importLink(url: string, text?: string) {
    return run({ url: url.trim(), text: text?.trim() || undefined }, 'Mengambil gambar dari link', { facebook: isFacebookUrl(url) })
  }

  function importFile(file: File | Blob, opts: { kind?: 'upload' | 'paste' } & SourceHint = {}) {
    const fd = new FormData()
    fd.append('file', file, (file as File).name || 'tempel.png')
    fd.append('kind', opts.kind ?? 'upload')
    for (const k of ['url', 'text', 'author', 'site'] as const) {
      const v = opts[k]?.trim()
      if (v) fd.append(k, v)
    }
    return run(fd, opts.kind === 'paste' ? 'Memproses gambar yang ditempel' : 'Mengunggah gambar')
  }

  /** A photo the "Kirim ke Studio" bookmark sent from the user's browser (see /kirim). */
  function importFromPage(p: KirimPayload) {
    const { imageUrl, url, text, alt, author, site } = p
    return run({ imageUrl, url, text, alt, author, site }, 'Mengambil foto dari halaman', { replace: true, quiet: true })
  }

  async function sendToBatch(files: File[]) {
    batchFiles.value = [...batchFiles.value, ...files]
    await navigateTo('/batch')
  }

  return { busy, phase, lastError, batchFiles, sourceHint, importLink, importFile, importFromPage, sendToBatch }
}
