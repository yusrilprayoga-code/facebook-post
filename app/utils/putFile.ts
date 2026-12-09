// Uploads with progress: fetch reports none, so these go through XMLHttpRequest.

/** PUT a file as the request body; resolves with the JSON answer, rejects with the server's own message. */
export function putFile<T>(url: string, file: File, onProgress: (p: number) => void): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', url)
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded / e.total)
    }
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) return resolve(JSON.parse(xhr.responseText) as T)
      let msg = `Upload gagal (HTTP ${xhr.status}).`
      try {
        msg = (JSON.parse(xhr.responseText) as { message?: string }).message || msg
      } catch {}
      reject(new Error(msg))
    }
    xhr.onerror = () => reject(new Error('Upload gagal: koneksi ke studio terputus.'))
    xhr.send(file)
  })
}
